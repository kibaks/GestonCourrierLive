/**
 * Prise en charge eSCL (AirScan / « Mopria Scan ») sans pilote ni dépendance externe.
 *
 * La quasi-totalité des multifonctions réseau récents (Canon imageRUNNER / i-SENSYS,
 * HP LaserJet, Epson, Brother, Xerox…) exposent eSCL : un protocole HTTP simple,
 * annoncé en Bonjour (mDNS) sous _uscan._tcp (HTTP) ou _uscans._tcp (HTTPS).
 *
 * - discoverESCLScanners() : découverte mDNS en Node pur (macOS, Windows, Linux)
 * - probeESCL(baseUrl)     : lecture des capacités d'un scanneur (IP saisie à la main)
 * - scanESCL(baseUrl, opts): numérisation vitre / chargeur, une image JPEG par page
 * - getESCLStatus(baseUrl) : état Idle / Processing / Stopped
 */
import dgram from 'dgram';
import dns from 'dns';
import http from 'http';
import https from 'https';
import os from 'os';

const MDNS_ADDR = '224.0.0.251';
const MDNS_PORT = 5353;
const SERVICES = ['_uscan._tcp.local', '_uscans._tcp.local'];
const TYPE = { A: 1, PTR: 12, TXT: 16, SRV: 33 };

// ---------------------------------------------------------------------------
// mDNS minimal (requête « legacy unicast » : les répondeurs nous répondent en direct)
// ---------------------------------------------------------------------------

function encodeName(name) {
  const parts = name.replace(/\.$/, '').split('.');
  const bufs = parts.map((p) => {
    const b = Buffer.from(p, 'utf8');
    return Buffer.concat([Buffer.from([b.length]), b]);
  });
  return Buffer.concat([...bufs, Buffer.from([0])]);
}

function buildQuery(names, type) {
  const header = Buffer.alloc(12);
  header.writeUInt16BE(names.length, 4); // QDCOUNT
  const qs = names.map((n) => {
    const tail = Buffer.alloc(4);
    tail.writeUInt16BE(type, 0);
    tail.writeUInt16BE(0x8001, 2); // classe IN + bit QU (réponse unicast)
    return Buffer.concat([encodeName(n), tail]);
  });
  return Buffer.concat([header, ...qs]);
}

function readName(buf, offset) {
  const labels = [];
  let jumped = false;
  let next = offset;
  let guard = 0;
  while (guard++ < 128) {
    const len = buf[offset];
    if (len === undefined) break;
    if (len === 0) {
      offset += 1;
      break;
    }
    if ((len & 0xc0) === 0xc0) {
      const ptr = ((len & 0x3f) << 8) | buf[offset + 1];
      if (!jumped) next = offset + 2;
      jumped = true;
      offset = ptr;
      continue;
    }
    labels.push(buf.toString('utf8', offset + 1, offset + 1 + len));
    offset += 1 + len;
  }
  return { name: labels.join('.'), end: jumped ? next : offset };
}

function parsePacket(buf) {
  const records = [];
  if (buf.length < 12) return records;
  const qd = buf.readUInt16BE(4);
  const total = buf.readUInt16BE(6) + buf.readUInt16BE(8) + buf.readUInt16BE(10);
  let off = 12;
  for (let i = 0; i < qd; i++) {
    off = readName(buf, off).end + 4;
  }
  for (let i = 0; i < total && off < buf.length; i++) {
    const { name, end } = readName(buf, off);
    off = end;
    if (off + 10 > buf.length) break;
    const type = buf.readUInt16BE(off);
    const rdlen = buf.readUInt16BE(off + 8);
    const rdata = off + 10;
    off = rdata + rdlen;
    const rec = { name: name.toLowerCase(), rawName: name, type };
    if (type === TYPE.PTR) {
      rec.target = readName(buf, rdata).name;
    } else if (type === TYPE.SRV) {
      rec.port = buf.readUInt16BE(rdata + 4);
      rec.target = readName(buf, rdata + 6).name;
    } else if (type === TYPE.A && rdlen === 4) {
      rec.address = `${buf[rdata]}.${buf[rdata + 1]}.${buf[rdata + 2]}.${buf[rdata + 3]}`;
    } else if (type === TYPE.TXT) {
      const txt = {};
      let p = rdata;
      while (p < rdata + rdlen) {
        const l = buf[p];
        const s = buf.toString('utf8', p + 1, p + 1 + l);
        const eq = s.indexOf('=');
        if (eq > 0) txt[s.slice(0, eq).toLowerCase()] = s.slice(eq + 1);
        p += 1 + l;
      }
      rec.txt = txt;
    } else {
      continue;
    }
    records.push(rec);
  }
  return records;
}

function localIPv4s() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a && a.family === 'IPv4' && !a.internal) out.push(a.address);
    }
  }
  return out;
}

/** Envoie des requêtes mDNS sur chaque interface et collecte les enregistrements. */
function mdnsCollect(names, type, timeoutMs) {
  return new Promise((resolve) => {
    const records = [];
    const sockets = [];
    const ifaces = localIPv4s();
    const query = buildQuery(names, type);
    for (const ip of ifaces.length ? ifaces : [undefined]) {
      const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      sockets.push(sock);
      sock.on('error', () => {});
      sock.on('message', (msg) => {
        try {
          records.push(...parsePacket(msg));
        } catch {
          // paquet illisible : ignoré
        }
      });
      sock.bind(0, ip, () => {
        try {
          if (ip) sock.setMulticastInterface(ip);
          sock.setMulticastTTL(255);
          sock.send(query, MDNS_PORT, MDNS_ADDR);
          setTimeout(() => sock.send(query, MDNS_PORT, MDNS_ADDR, () => {}), 700);
        } catch {
          // interface inutilisable : ignorée
        }
      });
    }
    // Certains appareils (ex. Canon i-SENSYS) ne répondent qu'en multicast :
    // on écoute aussi le groupe mDNS sur le port 5353 (partagé avec le système).
    const listener = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    sockets.push(listener);
    listener.on('error', () => {});
    listener.on('message', (msg) => {
      try {
        records.push(...parsePacket(msg));
      } catch {
        // paquet illisible : ignoré
      }
    });
    listener.bind(MDNS_PORT, () => {
      for (const ip of ifaces) {
        try {
          listener.addMembership(MDNS_ADDR, ip);
        } catch {
          // déjà membre ou interface inutilisable
        }
      }
      try {
        // Requête multicast classique (réponses envoyées au groupe)
        const mq = Buffer.from(query);
        for (let i = 12; i < mq.length; ) {
          const end = readName(mq, i).end;
          mq.writeUInt16BE(0x0001, end + 2); // sans bit QU
          i = end + 4;
        }
        listener.send(mq, MDNS_PORT, MDNS_ADDR, () => {});
      } catch {
        // envoi impossible : on garde les réponses unicast
      }
    });

    setTimeout(() => {
      sockets.forEach((s) => {
        try {
          s.close();
        } catch {
          // déjà fermée
        }
      });
      resolve(records);
    }, timeoutMs);
  });
}

function lookupIPv4(host) {
  return new Promise((resolve) => {
    dns.lookup(host, { family: 4 }, (err, address) => resolve(err ? null : address));
  });
}

/**
 * Découvre les scanneurs eSCL annoncés en Bonjour sur le réseau local.
 * Retourne [{ name, host, ip, port, secure, rs, uuid, txt }]
 */
export async function discoverESCLServices(timeoutMs = 2500) {
  const records = await mdnsCollect(SERVICES, TYPE.PTR, timeoutMs);
  const byName = (t, n) => records.find((r) => r.type === t && r.name === n);
  const instances = new Map();
  for (const r of records) {
    if (r.type !== TYPE.PTR || !SERVICES.includes(r.name)) continue;
    instances.set(r.target.toLowerCase(), { instance: r.target, secure: r.name.startsWith('_uscans') });
  }

  // Compléter SRV/TXT/A manquants par une 2e requête ciblée
  const missing = [...instances.keys()].filter((k) => !byName(TYPE.SRV, k));
  if (missing.length) {
    records.push(...(await mdnsCollect([...instances.values()].map((v) => v.instance), TYPE.SRV, 1500)));
  }

  const results = [];
  for (const [key, inst] of instances) {
    const srv = byName(TYPE.SRV, key);
    if (!srv) continue;
    const txt = (byName(TYPE.TXT, key) || {}).txt || {};
    const aRec = records.find((r) => r.type === TYPE.A && r.name === srv.target.toLowerCase());
    const ip = aRec ? aRec.address : await lookupIPv4(srv.target);
    if (!ip) continue;
    results.push({
      name: inst.instance.split('._uscan')[0],
      host: srv.target,
      ip,
      port: srv.port,
      secure: inst.secure,
      rs: (txt.rs || 'eSCL').replace(/^\/+|\/+$/g, ''),
      uuid: (txt.uuid || '').toLowerCase(),
      txt,
    });
  }

  // Un même appareil peut s'annoncer en HTTP et HTTPS : garder HTTP (pas de certificat à gérer)
  const unique = new Map();
  for (const r of results) {
    const k = r.uuid || r.ip;
    const prev = unique.get(k);
    if (!prev || (prev.secure && !r.secure)) unique.set(k, r);
  }
  return [...unique.values()];
}

// ---------------------------------------------------------------------------
// HTTP eSCL
// ---------------------------------------------------------------------------

async function request(url, opts = {}, redirects = 0) {
  const res = await rawRequest(url, opts);
  if ([301, 302, 303, 307, 308].includes(res.status) && res.headers.location && redirects < 3) {
    const next = new URL(res.headers.location, url).toString();
    const out = await request(next, opts, redirects + 1);
    out.finalUrl = out.finalUrl || next;
    return out;
  }
  return res;
}

function rawRequest(url, { method = 'GET', body, headers = {}, timeoutMs = 15000 } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const lib = u.protocol === 'https:' ? https : http;
    const req = lib.request(
      u,
      {
        method,
        headers: { ...headers, ...(body ? { 'Content-Length': Buffer.byteLength(body) } : {}) },
        // Les scanneurs du réseau local utilisent des certificats auto-signés.
        rejectUnauthorized: false,
        timeout: timeoutMs,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () =>
          resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) })
        );
      }
    );
    req.on('timeout', () => req.destroy(new Error(`Délai dépassé (${url})`)));
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

const tagValues = (xml, tag) =>
  [...xml.matchAll(new RegExp(`<(?:\\w+:)?${tag}>([^<]*)</(?:\\w+:)?${tag}>`, 'g'))].map((m) => m[1].trim());
const firstTag = (xml, tag) => tagValues(xml, tag)[0];
const block = (xml, tag) => {
  const m = xml.match(new RegExp(`<(?:\\w+:)?${tag}>([\\s\\S]*?)</(?:\\w+:)?${tag}>`));
  return m ? m[1] : '';
};

export function buildBaseUrl({ ip, port, secure, rs }) {
  const proto = secure ? 'https' : 'http';
  const defaultPort = secure ? 443 : 80;
  const p = port && port !== defaultPort ? `:${port}` : '';
  return `${proto}://${ip}${p}/${(rs || 'eSCL').replace(/^\/+|\/+$/g, '')}`;
}

function parseCapabilities(xml) {
  const platen = block(xml, 'Platen');
  const adf = block(xml, 'Adf');
  const sourceCaps = platen || adf || xml;
  const resolutions = [...new Set(tagValues(sourceCaps, 'XResolution').map(Number).filter(Boolean))].sort(
    (a, b) => a - b
  );
  const formats = [...new Set([...tagValues(xml, 'DocumentFormatExt'), ...tagValues(xml, 'DocumentFormat')])];
  const colorModes = [...new Set(tagValues(xml, 'ColorMode'))];
  return {
    makeAndModel: firstTag(xml, 'MakeAndModel') || '',
    serial: firstTag(xml, 'SerialNumber') || '',
    uuid: (firstTag(xml, 'UUID') || '').toLowerCase(),
    platen: Boolean(platen),
    adf: Boolean(adf),
    duplex: /AdfDuplexInputCaps/.test(xml),
    resolutions: resolutions.length ? resolutions : [150, 300],
    colorModes,
    formats,
    maxWidth: Number(firstTag(sourceCaps, 'MaxWidth')) || 2550,
    maxHeight: Number(firstTag(sourceCaps, 'MaxHeight')) || 3508,
  };
}

/** Lit les capacités eSCL ; lève une erreur si l'appareil ne parle pas eSCL. */
export async function probeESCL(baseUrl, timeoutMs = 5000) {
  const res = await request(`${baseUrl}/ScannerCapabilities`, { timeoutMs });
  const xml = res.body.toString('utf8');
  if (res.status !== 200 || !/ScannerCapabilities/.test(xml)) {
    throw new Error(`Pas de service eSCL sur ${baseUrl} (HTTP ${res.status})`);
  }
  return parseCapabilities(xml);
}

/** Essaie de trouver un service eSCL sur une IP (HTTP puis HTTPS). */
export async function probeESCLByIp(ip) {
  const candidates = [
    { ip, port: 80, secure: false, rs: 'eSCL' },
    { ip, port: 443, secure: true, rs: 'eSCL' },
  ];
  for (const c of candidates) {
    const baseUrl = buildBaseUrl(c);
    try {
      const caps = await probeESCL(baseUrl, 3000);
      return { baseUrl, caps };
    } catch {
      // essayer le suivant
    }
  }
  return null;
}

export async function getESCLStatus(baseUrl) {
  try {
    const res = await request(`${baseUrl}/ScannerStatus`, { timeoutMs: 4000 });
    const xml = res.body.toString('utf8');
    const state = firstTag(xml, 'State') || '';
    const adfState = firstTag(xml, 'AdfState') || '';
    if (res.status !== 200) return { status: 'offline', state, adfState };
    if (/Processing|Testing/i.test(state)) return { status: 'busy', state, adfState };
    if (/Stopped|Down/i.test(state)) return { status: 'offline', state, adfState };
    return { status: 'online', state, adfState };
  } catch {
    return { status: 'offline', state: '', adfState: '' };
  }
}

const PAGE_SIZES_INCH = {
  a4: [8.27, 11.69],
  a5: [5.83, 8.27],
  a3: [11.69, 16.54],
  letter: [8.5, 11],
  legal: [8.5, 14],
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Numérise via eSCL.
 * options: { source: 'vitre'|'bac', duplex, resolution, color, pageSize }
 * Retourne { pages: Buffer[] (JPEG), source: 'Platen'|'Feeder', warning? }
 */
export async function scanESCL(baseUrl, options = {}) {
  const caps = await probeESCL(baseUrl);
  const wantsFeeder = /bac|adf|feeder|chargeur/i.test(String(options.source || ''));
  let inputSource = wantsFeeder && caps.adf ? 'Feeder' : caps.platen ? 'Platen' : 'Feeder';
  let warning;
  if (wantsFeeder && !caps.adf) warning = "Ce scanneur n'a pas de chargeur : numérisation depuis la vitre.";

  const statusBefore = await getESCLStatus(baseUrl);
  if (inputSource === 'Feeder' && /Empty/i.test(statusBefore.adfState) && caps.platen) {
    throw new Error('Le chargeur du scanneur est vide : placez les feuilles dans le bac, ou choisissez la vitre.');
  }

  const wanted = Number(options.resolution) || 300;
  const resolution = caps.resolutions.reduce((best, r) =>
    Math.abs(r - wanted) < Math.abs(best - wanted) ? r : best
  );
  const colorMode =
    options.color === false
      ? caps.colorModes.find((m) => /Grayscale8/i.test(m)) || 'Grayscale8'
      : caps.colorModes.find((m) => /RGB24/i.test(m)) || 'RGB24';
  const [wIn, hIn] = PAGE_SIZES_INCH[String(options.pageSize || 'A4').toLowerCase()] || PAGE_SIZES_INCH.a4;
  const width = Math.min(Math.round(wIn * 300), caps.maxWidth);
  const height = Math.min(Math.round(hIn * 300), caps.maxHeight);
  const duplex = inputSource === 'Feeder' && caps.duplex && Boolean(options.duplex);

  const settings = `<?xml version="1.0" encoding="UTF-8"?>
<scan:ScanSettings xmlns:scan="http://schemas.hp.com/imaging/escl/2011/05/03" xmlns:pwg="http://www.pwg.org/schemas/2010/12/sm">
  <pwg:Version>2.0</pwg:Version>
  <scan:Intent>Document</scan:Intent>
  <pwg:ScanRegions>
    <pwg:ScanRegion>
      <pwg:ContentRegionUnits>escl:ThreeHundredthsOfInches</pwg:ContentRegionUnits>
      <pwg:XOffset>0</pwg:XOffset>
      <pwg:YOffset>0</pwg:YOffset>
      <pwg:Width>${width}</pwg:Width>
      <pwg:Height>${height}</pwg:Height>
    </pwg:ScanRegion>
  </pwg:ScanRegions>
  <pwg:InputSource>${inputSource}</pwg:InputSource>
  <scan:InputSource>${inputSource}</scan:InputSource>
  <pwg:DocumentFormat>image/jpeg</pwg:DocumentFormat>
  <scan:DocumentFormatExt>image/jpeg</scan:DocumentFormatExt>
  <scan:ColorMode>${colorMode}</scan:ColorMode>
  <scan:XResolution>${resolution}</scan:XResolution>
  <scan:YResolution>${resolution}</scan:YResolution>
  ${duplex ? '<scan:Duplex>true</scan:Duplex>' : ''}
</scan:ScanSettings>`;

  const job = await request(`${baseUrl}/ScanJobs`, {
    method: 'POST',
    body: settings,
    headers: { 'Content-Type': 'text/xml' },
  });
  if (job.status === 503) {
    throw new Error('Le scanneur est occupé (autre numérisation ou copie en cours). Réessayez dans un instant.');
  }
  if (job.status !== 201 || !job.headers.location) {
    const detail = job.body.toString('utf8').slice(0, 200);
    throw new Error(`Le scanneur a refusé la demande de scan (HTTP ${job.status}). ${detail}`.trim());
  }
  let jobUrl = job.headers.location;
  if (!/^https?:/i.test(jobUrl)) jobUrl = new URL(jobUrl, baseUrl).toString();
  jobUrl = jobUrl.replace(/\/+$/, '');

  const pages = [];
  const deadline = Date.now() + 5 * 60 * 1000;
  let busyRetries = 0;
  while (Date.now() < deadline) {
    const res = await request(`${jobUrl}/NextDocument`, { timeoutMs: 120000 });
    if (res.status === 200 && res.body.length > 0) {
      pages.push(res.body);
      busyRetries = 0;
      if (inputSource === 'Platen') break; // la vitre ne produit qu'une page
      continue;
    }
    if (res.status === 503 && busyRetries++ < 60) {
      await sleep(1000);
      continue;
    }
    break; // 404 = plus de page ; autre code = fin / erreur
  }

  if (!pages.length) {
    throw new Error(
      inputSource === 'Feeder'
        ? 'Aucune page reçue : vérifiez que les feuilles sont bien dans le chargeur.'
        : 'Aucune page reçue du scanneur.'
    );
  }
  return { pages, source: inputSource, resolution, warning };
}

/**
 * Découverte complète : services Bonjour + capacités de chaque scanneur,
 * au format attendu par l'application.
 */
export async function discoverESCLScanners() {
  const services = await discoverESCLServices();
  const scanners = await Promise.all(
    services.map(async (svc) => {
      const baseUrl = buildBaseUrl(svc);
      let caps = null;
      try {
        caps = await probeESCL(baseUrl, 4000);
      } catch {
        // appareil annoncé mais injoignable : on l'affiche hors ligne
      }
      return toAppScanner({ svc, baseUrl, caps });
    })
  );
  return scanners;
}

export function toAppScanner({ svc = {}, baseUrl, caps, ip }) {
  const name = svc.name || (caps && caps.makeAndModel) || `Scanner réseau ${ip || ''}`.trim();
  const tyModel = (svc.txt && svc.txt.ty) || (caps && caps.makeAndModel) || name;
  const manufacturer = (tyModel.match(/^(canon|hp|epson|brother|xerox|ricoh|kyocera|lexmark|sharp|konica|samsung|toshiba)/i) || [
    '',
    /^CN/i.test(tyModel) ? 'Canon' : 'Scanner réseau',
  ])[1];
  const uuid = (caps && caps.uuid) || svc.uuid || '';
  const host = ip || svc.ip || new URL(baseUrl).hostname;
  return {
    id: `escl-${(uuid || host).replace(/[^a-zA-Z0-9]/g, '-').toLowerCase()}`,
    name,
    manufacturer: manufacturer.charAt(0).toUpperCase() + manufacturer.slice(1),
    model: tyModel.replace(new RegExp(`^${manufacturer}\\s*`, 'i'), '') || tyModel,
    type: 'network',
    protocol: 'escl',
    esclUrl: baseUrl,
    ipAddress: host,
    status: caps ? 'online' : 'offline',
    capabilities: {
      color: caps ? caps.colorModes.some((m) => /RGB/i.test(m)) : true,
      duplex: caps ? caps.duplex : false,
      resolution: caps ? caps.resolutions : [150, 300],
      formats: ['PDF', 'JPEG'],
      sources: caps ? [caps.platen && 'vitre', caps.adf && 'bac'].filter(Boolean) : ['vitre'],
    },
  };
}
