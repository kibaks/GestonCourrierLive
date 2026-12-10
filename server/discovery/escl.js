// eSCL (AirScan) : capacités et numérisation sans pilote fabricant.
import { PDFDocument } from 'pdf-lib';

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

async function request(url, init = {}, timeoutMs = 4000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try { return await fetch(url, { ...init, signal: controller.signal, redirect: 'manual' }); }
  finally { clearTimeout(timer); }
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
  const format = caps.formats.includes('application/pdf') ? 'application/pdf' : 'image/jpeg';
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

/** Numérise et renvoie un PDF (pages fusionnées). */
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
  const location = new URL(job.headers.get('location') || '', base + '/').toString().replace(/\/+$/, '');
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
  const pdf = await PDFDocument.create();
  for (const page of pages) {
    if (/pdf/i.test(page.type)) {
      const source = await PDFDocument.load(page.data);
      for (const copied of await pdf.copyPages(source, source.getPageIndices())) pdf.addPage(copied);
    } else {
      const image = /png/i.test(page.type) ? await pdf.embedPng(page.data) : await pdf.embedJpg(page.data);
      const sheet = pdf.addPage([595.28, 841.89]);
      const scale = Math.min(595.28 / image.width, 841.89 / image.height);
      sheet.drawImage(image, { x: (595.28 - image.width * scale) / 2, y: (841.89 - image.height * scale) / 2, width: image.width * scale, height: image.height * scale });
    }
  }
  return { buffer: Buffer.from(await pdf.save()), mimeType: 'application/pdf', pages: pages.length };
}
