// eSCL (AirScan) : capacités et numérisation sans pilote fabricant.
import http from 'node:http';
import https from 'node:https';
import { PDFDocument, degrees } from 'pdf-lib';

const values = (xml, name) => [...xml.matchAll(new RegExp(`<(?:[\\w-]+:)?${name}>([^<]*)</(?:[\\w-]+:)?${name}>`, 'gi'))].map(m => m[1].trim());
const first = (xml, name) => values(xml, name)[0] ?? '';
const has = (xml, name) => new RegExp(`<(?:[\\w-]+:)?${name}[\\s>/]`, 'i').test(xml);

/** Lecture des capacités eSCL (ScannerCapabilities). */
export function parseCapabilities(xml) {
  if (!/ScannerCapabilities/i.test(xml)) return null;
  const makeAndModel = first(xml, 'MakeAndModel');
  const colorModes = [...new Set(values(xml, 'ColorMode'))];
  const resolutions = [...new Set(values(xml, 'XResolution').map(Number).filter(n => Number.isFinite(n) && n > 0))].sort((a, b) => a - b);
  const formats = [...new Set([...values(xml, 'DocumentFormatExt'), ...values(xml, 'DocumentFormat')])];
  return {
    makeAndModel,
    manufacturer: makeAndModel.split(/\s+/)[0] || '',
    serial: first(xml, 'SerialNumber'),
    uuid: first(xml, 'UUID'),
    platen: has(xml, 'Platen'),
    adf: has(xml, 'Adf'),
    duplex: has(xml, 'AdfDuplexInputCaps'),
    color: colorModes.some(mode => /RGB/i.test(mode)),
    colorModes,
    resolutions: resolutions.length ? resolutions : [300],
    formats,
  };
}

// Requête HTTP(S) vers un scanner du réseau local.
// - Certificat auto-signé accepté : c'est la norme sur les copieurs (adresses privées uniquement,
//   seules celles trouvées par la détection de l'agent sont utilisées).
// - Redirection suivie uniquement vers le même appareil (ex. Canon : http:80 → https:443),
//   en renvoyant la même requête (méthode et corps).
export async function request(url, init = {}, timeoutMs = 4000, redirects = 3) {
  const target = new URL(url);
  const transport = target.protocol === 'https:' ? https : http;
  const body = init.body === undefined ? undefined : Buffer.from(init.body);
  const headers = { ...(init.headers || {}), ...(body ? { 'Content-Length': String(body.length) } : {}) };
  const response = await new Promise((resolve, reject) => {
    const req = transport.request(target, { method: init.method || 'GET', headers, timeout: timeoutMs, rejectUnauthorized: false }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode || 0, headers: res.headers, data: Buffer.concat(chunks) }));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('Le scanner ne répond pas (délai dépassé).')));
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
  const location = response.headers.location;
  if ([301, 302, 303, 307, 308].includes(response.status) && location && redirects > 0) {
    const next = new URL(location, target);
    if (next.hostname === target.hostname && ['http:', 'https:'].includes(next.protocol)) {
      return request(next.toString(), init, timeoutMs, redirects - 1);
    }
  }
  return {
    url: target.toString(),
    status: response.status,
    ok: response.status >= 200 && response.status < 300,
    headers: { get: name => { const v = response.headers[String(name).toLowerCase()]; return Array.isArray(v) ? v.join(', ') : (v ?? null); } },
    text: async () => response.data.toString('utf8'),
    arrayBuffer: async () => response.data.buffer.slice(response.data.byteOffset, response.data.byteOffset + response.data.byteLength),
  };
}

/** Interroge `base/ScannerCapabilities` ; null si ce n'est pas un scanner eSCL. */
export async function fetchCapabilities(base, timeoutMs = 3000) {
  try {
    const response = await request(`${base}/ScannerCapabilities`, {}, timeoutMs);
    if (!response.ok) return null;
    const text = await response.text();
    if (text.length > 512 * 1024) return null;
    return parseCapabilities(text);
  } catch { return null; }
}

const pick = (list, wanted) => list.reduce((best, n) => Math.abs(n - wanted) < Math.abs(best - wanted) ? n : best, list[0]);
// Dimensions en 1/300 de pouce.
const PAGE = { A4: [2480, 3508], A3: [3508, 4961], Letter: [2550, 3300], Legal: [2550, 4200] };

export function scanSettingsXml(caps, options = {}) {
  const resolution = pick(caps.resolutions, Number(options.resolution) || 300);
  const wantsColor = options.color !== false;
  const mode = wantsColor && caps.colorModes.find(m => /RGB24/i.test(m)) || caps.colorModes.find(m => /Grayscale8/i.test(m)) || caps.colorModes[0] || 'RGB24';
  const feeder = options.source === 'bac' && caps.adf;
  // JPEG demandé → image du scanner ; sinon PDF (natif si possible, sinon pages JPEG assemblées).
  const wantsJpeg = String(options.format || '').toUpperCase() === 'JPEG' && caps.formats.includes('image/jpeg');
  const format = !wantsJpeg && caps.formats.includes('application/pdf') ? 'application/pdf' : 'image/jpeg';
  const [width, height] = PAGE[options.pageSize] ?? PAGE.A4;
  return {
    format,
    xml: `<?xml version="1.0" encoding="UTF-8"?>
<scan:ScanSettings xmlns:scan="http://schemas.hp.com/imaging/escl/2011/05/03" xmlns:pwg="http://www.pwg.org/schemas/2010/12/sm">
<pwg:Version>2.0</pwg:Version>
<pwg:ScanRegions><pwg:ScanRegion><pwg:ContentRegionUnits>escl:ThreeHundredthsOfInches</pwg:ContentRegionUnits><pwg:XOffset>0</pwg:XOffset><pwg:YOffset>0</pwg:YOffset><pwg:Width>${width}</pwg:Width><pwg:Height>${height}</pwg:Height></pwg:ScanRegion></pwg:ScanRegions>
<pwg:InputSource>${feeder ? 'Feeder' : 'Platen'}</pwg:InputSource>
<scan:ColorMode>${mode}</scan:ColorMode>
<scan:XResolution>${resolution}</scan:XResolution><scan:YResolution>${resolution}</scan:YResolution>
<pwg:DocumentFormat>${format}</pwg:DocumentFormat><scan:DocumentFormatExt>${format}</scan:DocumentFormatExt>
${feeder && caps.duplex ? `<scan:Duplex>${options.duplex === true}</scan:Duplex>` : ''}
</scan:ScanSettings>`,
    feeder,
  };
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

const normalizeOrientation = value => {
  const wanted = String(value || 'auto').toLowerCase();
  return wanted === 'paysage' ? 'landscape' : (['portrait', 'landscape'].includes(wanted) ? wanted : 'auto');
};

/** La page s'affiche-t-elle en paysage ? Tient compte de la rotation déjà posée par le scanner. */
export function isShownLandscape(page) {
  const { width, height } = page.getSize();
  const rotation = ((page.getRotation().angle % 360) + 360) % 360;
  return rotation % 180 === 0 ? width > height : height > width;
}

/**
 * Oriente les pages : « portrait » ou « paysage » ; « auto » laisse le scanner décider.
 * La rotation déjà posée par le scanner est prise en compte : une page qui s'affiche déjà dans
 * le bon sens n'est pas touchée (elle était auparavant remplacée et pouvait finir couchée).
 */
export function applyOrientation(pdf, orientation) {
  const wanted = normalizeOrientation(orientation);
  if (wanted === 'auto') return;
  for (const page of pdf.getPages()) {
    if (isShownLandscape(page) === (wanted === 'landscape')) continue;
    const rotation = ((page.getRotation().angle % 360) + 360) % 360;
    // Un quart de tour dans un sens ou dans l'autre : on garde le plus proche de l'endroit
    // (0°, puis 90°), jamais une page à l'envers quand on peut l'éviter.
    const options = [(rotation + 90) % 360, (rotation + 270) % 360];
    const preference = [0, 90, 270, 180];
    options.sort((a, b) => preference.indexOf(a) - preference.indexOf(b));
    page.setRotation(degrees(options[0]));
  }
}

/**
 * Correction propre au scanneur, appliquée en dernier : certains copieurs renvoient les pages du
 * chargeur couchées. `rotation` = 90, 180 ou 270 degrés dans le sens horaire, ajoutés à chaque page.
 */
export function applyRotation(pdf, rotation) {
  const turn = [90, 180, 270].includes(Number(rotation)) ? Number(rotation) : 0;
  if (!turn) return;
  for (const page of pdf.getPages()) {
    const current = ((page.getRotation().angle % 360) + 360) % 360;
    page.setRotation(degrees((current + turn) % 360));
  }
}

// Feuilles en points PDF (1/72 de pouce), en portrait.
const SHEETS = { A4: [595.28, 841.89], A3: [841.89, 1190.55], Letter: [612, 792], Legal: [612, 1008] };

/**
 * Place une image scannée sur une feuille : taille de page choisie, orientation (portrait,
 * paysage, ou celle de l'image en « auto ») et mise à l'échelle (remplir la page, la largeur,
 * la hauteur, ou contenir). Une image couchée sur une feuille portrait est tournée d'un quart de tour.
 */
export function placeImage(pdf, image, { pageSize, orientation, imageScaleMode } = {}) {
  const [shortSide, longSide] = SHEETS[pageSize] ?? SHEETS.A4;
  const wanted = normalizeOrientation(orientation);
  const imageLandscape = image.width > image.height;
  const sheetLandscape = wanted === 'auto' ? imageLandscape : wanted === 'landscape';
  const [sheetW, sheetH] = sheetLandscape ? [longSide, shortSide] : [shortSide, longSide];
  const sheet = pdf.addPage([sheetW, sheetH]);
  const turn = imageLandscape !== sheetLandscape;
  // Dimensions de l'image une fois posée (tournée ou non).
  const shownW = turn ? image.height : image.width;
  const shownH = turn ? image.width : image.height;
  const mode = String(imageScaleMode || 'fill-page').toLowerCase();
  let scaleX, scaleY;
  if (mode === 'fit') scaleX = scaleY = Math.min(sheetW / shownW, sheetH / shownH);
  else if (mode === 'fill-width') scaleX = scaleY = sheetW / shownW;
  else if (mode === 'fill-height') scaleX = scaleY = sheetH / shownH;
  else { scaleX = sheetW / shownW; scaleY = sheetH / shownH; } // toute la page, sans marge
  const boxW = shownW * scaleX, boxH = shownH * scaleY;
  const x = (sheetW - boxW) / 2, y = (sheetH - boxH) / 2;
  if (!turn) {
    sheet.drawImage(image, { x, y, width: boxW, height: boxH });
  } else {
    // Rotation de 90° autour du coin inférieur gauche : l'image occupe [x - hauteur, x] en largeur.
    sheet.drawImage(image, { x: x + boxW, y, width: boxH, height: boxW, rotate: degrees(90) });
  }
  return sheet;
}

/** Numérise et renvoie un PDF (pages fusionnées), ou une image JPEG pour une seule page demandée en JPEG. */
export async function esclScan(base, options = {}) {
  const caps = await fetchCapabilities(base, 5000);
  if (!caps) throw new Error('Le scanner ne répond plus (eSCL).');
  const { xml, format, feeder } = scanSettingsXml(caps, options);
  let job;
  for (let attempt = 0; attempt < 5; attempt++) {
    job = await request(`${base}/ScanJobs`, { method: 'POST', headers: { 'Content-Type': 'text/xml' }, body: xml }, 15000);
    if (job.status !== 503) break;
    await sleep(2000);
  }
  if (job.status === 503) throw new Error('Le scanner est occupé. Réessayez dans un instant.');
  if (job.status === 409) throw new Error('Aucun document détecté dans le chargeur.');
  if (job.status !== 201) throw new Error(`Le scanner a refusé la demande (HTTP ${job.status}).`);
  // Adresse du travail relative à l'adresse finale (après une éventuelle redirection vers HTTPS).
  const location = new URL(job.headers.get('location') || '', job.url).toString().replace(/\/+$/, '');
  const pages = [];
  for (let guard = 0; guard < 200; guard++) {
    const next = await request(`${location}/NextDocument`, {}, 120000);
    if (next.status === 404) break;
    if (next.status === 503) { await sleep(1500); continue; }
    if (!next.ok) throw new Error(`Lecture du document impossible (HTTP ${next.status}).`);
    pages.push({ type: next.headers.get('content-type') || format, data: Buffer.from(await next.arrayBuffer()) });
    if (!feeder) break;
  }
  if (!pages.length) throw new Error(feeder ? 'Aucune page dans le chargeur.' : 'Le scanner n’a renvoyé aucune page.');
  // Une seule page en JPEG demandée, sans correction de rotation : l'image telle quelle.
  if (String(options.format || '').toUpperCase() === 'JPEG' && pages.length === 1 && /jpe?g/i.test(pages[0].type) && !Number(options.rotation)) {
    return { buffer: pages[0].data, mimeType: 'image/jpeg', pages: 1 };
  }
  const pdf = await PDFDocument.create();
  for (const page of pages) {
    if (/pdf/i.test(page.type)) {
      const source = await PDFDocument.load(page.data);
      for (const copied of await pdf.copyPages(source, source.getPageIndices())) pdf.addPage(copied);
    } else {
      const image = /png/i.test(page.type) ? await pdf.embedPng(page.data) : await pdf.embedJpg(page.data);
      placeImage(pdf, image, options);
    }
  }
  applyOrientation(pdf, options.orientation);
  applyRotation(pdf, options.rotation);
  return { buffer: Buffer.from(await pdf.save()), mimeType: 'application/pdf', pages: pages.length };
}
