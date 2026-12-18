import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeQuery, decodePacket, collectServices } from './dns.js';
import { esclBaseFromService } from './mdns.js';
import { parseProbeMatch, probeMessage } from './wsd.js';
import { parseCapabilities, scanSettingsXml } from './escl.js';
import { subnetHosts, toScanner } from './index.js';

// Construit une réponse mDNS réaliste (PTR + SRV + TXT + A) avec compression de noms.
function name(parts) { return Buffer.concat([...parts.map(p => Buffer.concat([Buffer.from([Buffer.byteLength(p)]), Buffer.from(p)])), Buffer.from([0])]); }
function rr(nameBuf, type, data) { const h = Buffer.alloc(10); h.writeUInt16BE(type, 0); h.writeUInt16BE(0x8001, 2); h.writeUInt32BE(120, 4); h.writeUInt16BE(data.length, 8); return Buffer.concat([nameBuf, h, data]); }
function response() {
  const header = Buffer.alloc(12); header.writeUInt16BE(0x8400, 2); header.writeUInt16BE(4, 6);
  const service = name(['_uscan', '_tcp', 'local']);
  const instance = name(['Canon iR-ADV C3530', '_uscan', '_tcp', 'local']);
  const host = name(['canon-dg', 'local']);
  const srvData = Buffer.concat([Buffer.from([0, 0, 0, 0, 0, 80]), host]);
  const txt = Buffer.concat(['rs=eSCL', 'ty=Canon iR-ADV C3530 (DG)', 'cs=color,grayscale'].map(s => Buffer.concat([Buffer.from([s.length]), Buffer.from(s)])));
  return Buffer.concat([header, rr(service, 12, instance), rr(instance, 33, srvData), rr(instance, 16, txt), rr(host, 1, Buffer.from([192, 168, 10, 25]))]);
}

test('mDNS : requête bien formée pour les services scanner', () => {
  const q = encodeQuery(['_uscan._tcp.local']);
  assert.equal(q.readUInt16BE(4), 1);
  assert.ok(q.includes(Buffer.from('_uscan')));
});

test('mDNS : décodage et regroupement d’une annonce AirScan', () => {
  const services = collectServices(decodePacket(response()), ['_uscan._tcp.local']);
  assert.equal(services.length, 1);
  assert.equal(services[0].address, '192.168.10.25');
  assert.equal(services[0].port, 80);
  assert.equal(services[0].txt.ty, 'Canon iR-ADV C3530 (DG)');
  assert.equal(esclBaseFromService(services[0]), 'http://192.168.10.25:80/eSCL');
});

test('mDNS : paquet tronqué rejeté sans planter', () => {
  assert.throws(() => decodePacket(response().subarray(0, 40)));
});

test('WSD : sonde et réponse ProbeMatches', () => {
  assert.match(probeMessage('x'), /wscn:ScanDeviceType/);
  const xml = `<s:Envelope><s:Body><d:ProbeMatches><d:ProbeMatch><a:EndpointReference><a:Address>urn:uuid:1234</a:Address></a:EndpointReference>
    <d:Types>wscn:ScanDeviceType wprt:PrintDeviceType</d:Types><d:XAddrs>http://192.168.10.30:5358/wsd/scan</d:XAddrs></d:ProbeMatch></d:ProbeMatches></s:Body></s:Envelope>`;
  const match = parseProbeMatch(xml);
  assert.equal(match.address, '192.168.10.30');
  assert.equal(match.endpoint, 'urn:uuid:1234');
  assert.equal(parseProbeMatch(xml.replace('wscn:ScanDeviceType', 'wprt:Other')), null);
});

const CAPS = `<?xml version="1.0"?><scan:ScannerCapabilities xmlns:scan="x" xmlns:pwg="y"><pwg:MakeAndModel>Canon iR-ADV C3530</pwg:MakeAndModel><pwg:SerialNumber>ABC</pwg:SerialNumber>
<scan:UUID>4509a320-00a0-008f-00b6-00074d0e4f2c</scan:UUID>
<scan:Platen><scan:PlatenInputCaps><scan:SettingProfiles><scan:SettingProfile><scan:ColorModes><scan:ColorMode>RGB24</scan:ColorMode><scan:ColorMode>Grayscale8</scan:ColorMode></scan:ColorModes>
<scan:DocumentFormats><pwg:DocumentFormat>application/pdf</pwg:DocumentFormat><pwg:DocumentFormat>image/jpeg</pwg:DocumentFormat></scan:DocumentFormats>
<scan:SupportedResolutions><scan:DiscreteResolutions><scan:DiscreteResolution><scan:XResolution>150</scan:XResolution></scan:DiscreteResolution><scan:DiscreteResolution><scan:XResolution>300</scan:XResolution></scan:DiscreteResolution><scan:DiscreteResolution><scan:XResolution>600</scan:XResolution></scan:DiscreteResolution></scan:DiscreteResolutions></scan:SupportedResolutions>
</scan:SettingProfile></scan:SettingProfiles></scan:PlatenInputCaps></scan:Platen><scan:Adf><scan:AdfSimplexInputCaps></scan:AdfSimplexInputCaps><scan:AdfDuplexInputCaps></scan:AdfDuplexInputCaps></scan:Adf></scan:ScannerCapabilities>`;

test('eSCL : lecture des capacités', () => {
  const caps = parseCapabilities(CAPS);
  assert.equal(caps.makeAndModel, 'Canon iR-ADV C3530');
  assert.equal(caps.manufacturer, 'Canon');
  assert.deepEqual(caps.resolutions, [150, 300, 600]);
  assert.ok(caps.platen && caps.adf && caps.duplex && caps.color);
  assert.equal(parseCapabilities('<html>imprimante</html>'), null);
});

test('eSCL : réglages de numérisation (chargeur, recto-verso, résolution la plus proche)', () => {
  const caps = parseCapabilities(CAPS);
  const settings = scanSettingsXml(caps, { source: 'bac', duplex: true, resolution: 250, color: false, pageSize: 'A4' });
  assert.equal(settings.format, 'application/pdf');
  assert.ok(settings.feeder);
  assert.match(settings.xml, /<pwg:InputSource>Feeder</);
  assert.match(settings.xml, /<scan:XResolution>300</);
  assert.match(settings.xml, /<scan:ColorMode>Grayscale8</);
  assert.match(settings.xml, /<scan:Duplex>true</);
  const platen = scanSettingsXml(caps, { source: 'vitre' });
  assert.match(platen.xml, /<pwg:InputSource>Platen</);
  assert.doesNotMatch(platen.xml, /Duplex/);
});

test('sous-réseau : 253 voisins, poste exclu, adresses automatiques ignorées', () => {
  const hosts = subnetHosts([{ address: '192.168.10.12', netmask: '255.255.0.0' }, { address: '169.254.3.4', netmask: '255.255.0.0' }]);
  assert.equal(hosts.length, 253);
  assert.ok(!hosts.includes('192.168.10.12'));
  assert.ok(hosts.every(h => h.startsWith('192.168.10.')));
});

test('fiche scanner exposée à l’application', () => {
  const s = toScanner('http://192.168.10.25:80/eSCL', parseCapabilities(CAPS), { discoveredBy: ['mdns'] });
  assert.equal(s.type, 'network');
  assert.equal(s.ipAddress, '192.168.10.25');
  assert.deepEqual(s.capabilities.sources, ['vitre', 'bac']);
  assert.match(s.id, /^escl-[A-Za-z0-9-]+$/);
});

test('eSCL : numérisation complète contre un scanner simulé (2 pages au chargeur)', async () => {
  const http = await import('node:http');
  const { PDFDocument } = await import('pdf-lib');
  const page = async () => { const d = await PDFDocument.create(); d.addPage([200, 200]); return Buffer.from(await d.save()); };
  let served = 0, posted = '';
  const server = http.createServer(async (req, res) => {
    if (req.url === '/eSCL/ScannerCapabilities') { res.end(CAPS); return; }
    if (req.method === 'POST' && req.url === '/eSCL/ScanJobs') { for await (const c of req) posted += c; res.writeHead(201, { Location: '/eSCL/ScanJobs/42' }); res.end(); return; }
    if (req.url === '/eSCL/ScanJobs/42/NextDocument') {
      if (served >= 2) { res.writeHead(404); res.end(); return; }
      served++; res.writeHead(200, { 'Content-Type': 'application/pdf' }); res.end(await page()); return;
    }
    res.writeHead(404); res.end();
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  try {
    const { esclScan } = await import('./escl.js');
    const result = await esclScan(`http://127.0.0.1:${server.address().port}/eSCL`, { source: 'bac', resolution: 300 });
    assert.equal(result.pages, 2);
    assert.equal(result.mimeType, 'application/pdf');
    assert.equal((await PDFDocument.load(result.buffer)).getPageCount(), 2);
    assert.match(posted, /Feeder/);
  } finally { server.close(); }
});

test('eSCL : redirection vers le même appareil suivie (comme Canon http → https), même requête renvoyée', async () => {
  const http = await import('node:http');
  const { PDFDocument } = await import('pdf-lib');
  const page = async () => { const d = await PDFDocument.create(); d.addPage([200, 200]); return Buffer.from(await d.save()); };
  let posted = '', served = 0;
  const secure = http.createServer(async (req, res) => {
    if (req.url === '/eSCL/ScannerCapabilities') { res.end(CAPS); return; }
    if (req.method === 'POST' && req.url === '/eSCL/ScanJobs') { for await (const c of req) posted += c; res.writeHead(201, { Location: '/eSCL/ScanJobs/7' }); res.end(); return; }
    if (req.url === '/eSCL/ScanJobs/7/NextDocument') { if (served++) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': 'application/pdf' }); res.end(await page()); return; }
    res.writeHead(404); res.end();
  });
  await new Promise(r => secure.listen(0, '127.0.0.1', r));
  const port = secure.address().port;
  const front = http.createServer((req, res) => {
    if (req.url === '/eSCL/ScannerCapabilities') { res.end(CAPS); return; }
    res.writeHead(301, { Location: `http://127.0.0.1:${port}${req.url}` }); res.end();
  });
  await new Promise(r => front.listen(0, '127.0.0.1', r));
  try {
    const { esclScan } = await import('./escl.js');
    const result = await esclScan(`http://127.0.0.1:${front.address().port}/eSCL`, { source: 'vitre' });
    assert.equal(result.pages, 1);
    assert.match(posted, /<pwg:InputSource>Platen</);
  } finally { front.close(); secure.close(); }
});

test('eSCL : redirection vers un autre appareil refusée', async () => {
  const http = await import('node:http');
  const server = http.createServer((req, res) => { res.writeHead(301, { Location: 'http://192.0.2.10/eSCL/ScanJobs' }); res.end(); });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  try {
    const { request } = await import('./escl.js');
    const response = await request(`http://127.0.0.1:${server.address().port}/eSCL/ScanJobs`, { method: 'POST', body: '<x/>' }, 2000);
    assert.equal(response.status, 301);
  } finally { server.close(); }
});

test('eSCL : format JPEG demandé au scanner, PDF sinon', () => {
  const caps = parseCapabilities(CAPS);
  assert.match(scanSettingsXml(caps, { format: 'JPEG' }).xml, /<pwg:DocumentFormat>image\/jpeg</);
  assert.match(scanSettingsXml(caps, { format: 'PDF' }).xml, /<pwg:DocumentFormat>application\/pdf</);
  assert.match(scanSettingsXml(caps, {}).xml, /application\/pdf/);
});

test('eSCL : orientation paysage / portrait appliquée aux pages', async () => {
  const { PDFDocument } = await import('pdf-lib');
  const { applyOrientation } = await import('./escl.js');
  const pdf = await PDFDocument.create(); pdf.addPage([595, 842]); pdf.addPage([842, 595]);
  applyOrientation(pdf, 'landscape');
  assert.deepEqual(pdf.getPages().map(p => p.getRotation().angle), [90, 0]);
  applyOrientation(pdf, 'portrait');
  assert.deepEqual(pdf.getPages().map(p => p.getRotation().angle), [0, 90]);
  applyOrientation(pdf, 'auto');
  assert.deepEqual(pdf.getPages().map(p => p.getRotation().angle), [0, 90]);
});

test('macOS : lecture de la sortie « dns-sd -Z »', async () => {
  const { parseZone, unescapeDnsSd } = await import('./system-mdns.js');
  const zone = `; comment
_uscan._tcp                                     PTR     Canon\\032iR2006/2206._uscan._tcp
Canon\\032iR2006/2206._uscan._tcp                SRV     0 0 80 Canonea286c.local. ; Replace with unicast FQDN of target host
Canon\\032iR2006/2206._uscan._tcp                TXT     "txtvers=1" "ty=Canon iR2006/2206" "rs=eSCL" "note="
Orphelin._uscan._tcp                             TXT     "rs=eSCL"`;
  const services = parseZone(zone, '_uscan._tcp');
  assert.equal(services.length, 1);
  assert.deepEqual({ instance: services[0].instance, host: services[0].host, port: services[0].port, rs: services[0].txt.rs, ty: services[0].txt.ty },
    { instance: 'Canon iR2006/2206', host: 'Canonea286c.local', port: 80, rs: 'eSCL', ty: 'Canon iR2006/2206' });
  assert.equal(unescapeDnsSd('A\\032B\\.C'), 'A B.C');
});

test('mémoire des scanners : enregistrés, relus, adresses publiques et anciennes écartées', async () => {
  const { mkdtempSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { loadMemory, rememberScanners } = await import('./memory.js');
  const file = join(mkdtempSync(join(tmpdir(), 'mem-')), 'known.json');
  const now = Date.UTC(2026, 11, 11);
  rememberScanners([{ name: 'Canon', escl: { base: 'http://192.168.88.250:80/eSCL' } }, { name: 'Public', escl: { base: 'http://8.8.8.8/eSCL' } }], file, now);
  assert.deepEqual(loadMemory(file, now).map(e => e.name), ['Canon']);
  assert.equal(loadMemory(file, now + 31 * 24 * 3600 * 1000).length, 0);
  writeFileSync(file, 'pas du json');
  assert.deepEqual(loadMemory(file, now), []);
});

test('détection : un scanneur de l’administration est vérifié directement par son adresse', async () => {
  const http = await import('node:http');
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  process.env.SCANNER_MEMORY_FILE = join(mkdtempSync(join(tmpdir(), 'armp-mem-')), 'known.json');
  const { discoverNetworkScanners } = await import('./index.js');
  const server = http.createServer((req, res) => { res.end(req.url === '/eSCL/ScannerCapabilities' ? CAPS : ''); });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  try {
    const base = `http://127.0.0.1:${server.address().port}/eSCL`;
    const { scanners } = await discoverNetworkScanners({ timeoutMs: 300, adminBases: [base] });
    const found = scanners.find(s => s.escl.base === base);
    assert.ok(found, 'le scanneur de l’administration doit être confirmé');
    assert.ok(found.discoveredBy.includes('administration'));
    assert.equal(found.model, 'Canon iR-ADV C3530');
  } finally {
    server.close();
    delete process.env.SCANNER_MEMORY_FILE;
  }
});

test('eSCL : portrait respecté quand le scanner a déjà tourné la page', async () => {
  const { PDFDocument, degrees } = await import('pdf-lib');
  const { applyOrientation, isShownLandscape } = await import('./escl.js');
  const pdf = await PDFDocument.create();
  const turned = pdf.addPage([842, 595]); turned.setRotation(degrees(90));   // déjà portrait à l'écran
  const lying = pdf.addPage([842, 595]);                                     // couchée
  const upright = pdf.addPage([595, 842]);                                   // portrait
  const upside = pdf.addPage([842, 595]); upside.setRotation(degrees(270));  // déjà portrait
  applyOrientation(pdf, 'portrait');
  assert.deepEqual(pdf.getPages().map(p => p.getRotation().angle), [90, 90, 0, 270]);
  assert.ok(pdf.getPages().every(p => !isShownLandscape(p)), 'toutes les pages doivent s’afficher en portrait');
  applyOrientation(pdf, 'landscape');
  assert.ok(pdf.getPages().every(p => isShownLandscape(p)), 'toutes les pages doivent s’afficher en paysage');
  assert.ok(pdf.getPages().every(p => p.getRotation().angle !== 180), 'aucune page à l’envers');
});

// Petite image PNG réelle (gris uni) de la taille voulue.
async function png(width, height) {
  const { deflateSync } = await import('node:zlib');
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = buf => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const body = Buffer.concat([Buffer.from(type), data]); const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(body)); return Buffer.concat([len, body, sum]); };
  const header = Buffer.alloc(13); header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 0;
  const rows = Buffer.alloc((width + 1) * height, 0x80); for (let y = 0; y < height; y++) rows[y * (width + 1)] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

test('eSCL : image posée selon la taille de page, l’orientation et la mise à l’échelle', async () => {
  const { PDFDocument } = await import('pdf-lib');
  const { placeImage, isShownLandscape } = await import('./escl.js');
  const pdf = await PDFDocument.create();
  const lyingImage = await pdf.embedPng(await png(36, 25));   // image couchée (paysage)
  const standingImage = await pdf.embedPng(await png(25, 36)); // image debout (portrait)
  // Image couchée demandée en portrait sur A4 : feuille portrait (l'image est tournée).
  const portrait = placeImage(pdf, lyingImage, { pageSize: 'A4', orientation: 'portrait', imageScaleMode: 'fill-page' });
  assert.deepEqual(portrait.getSize(), { width: 595.28, height: 841.89 });
  assert.equal(isShownLandscape(portrait), false);
  // Mode auto : la feuille suit l'image.
  assert.equal(isShownLandscape(placeImage(pdf, lyingImage, { pageSize: 'A4', orientation: 'auto' })), true);
  assert.equal(isShownLandscape(placeImage(pdf, standingImage, { pageSize: 'A4', orientation: 'auto' })), false);
  // Taille de page respectée (A3, Letter), en paysage si demandé.
  assert.deepEqual(placeImage(pdf, standingImage, { pageSize: 'A3', orientation: 'portrait' }).getSize(), { width: 841.89, height: 1190.55 });
  assert.deepEqual(placeImage(pdf, standingImage, { pageSize: 'Letter', orientation: 'landscape', imageScaleMode: 'fit' }).getSize(), { width: 792, height: 612 });
  // Le document se génère et se relit sans erreur.
  const reread = await PDFDocument.load(await pdf.save());
  assert.equal(reread.getPageCount(), 5);
});

test('eSCL : rotation du scanneur appliquée en dernier (pages du chargeur couchées)', async () => {
  const { PDFDocument, degrees } = await import('pdf-lib');
  const { applyOrientation, applyRotation } = await import('./escl.js');
  const pdf = await PDFDocument.create();
  pdf.addPage([595, 842]);
  const already = pdf.addPage([595, 842]); already.setRotation(degrees(270));
  applyOrientation(pdf, 'portrait');
  // Portrait d'abord (la 2e page, couchée à 270°, est redressée à 0°), puis le quart de tour du scanneur.
  applyRotation(pdf, 90);
  assert.deepEqual(pdf.getPages().map(p => p.getRotation().angle), [90, 90]);
  applyRotation(pdf, 0);
  applyRotation(pdf, 45); // valeur non prévue : ignorée
  assert.deepEqual(pdf.getPages().map(p => p.getRotation().angle), [90, 90]);
});
