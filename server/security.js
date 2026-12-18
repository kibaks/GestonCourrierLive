// Sécurité de l'agent local de numérisation.
// L'agent n'écoute que sur 127.0.0.1 et n'accepte que l'application ARMP ; toute valeur reçue
// est filtrée avant d'être utilisée (certaines finissent dans des commandes PowerShell / shell).

export const DEFAULT_ORIGINS = [
  'https://armp-courrier.online',
  'https://www.armp-courrier.online',
  'https://armp-courrier-recette-frontend.vercel.app',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];

export function allowedOrigins(env = process.env) {
  const extra = String(env.SCANNER_ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  return new Set([...DEFAULT_ORIGINS, ...extra]);
}

/** CORS restreint + Private Network Access (Chrome : page HTTPS → agent local). */
export function corsMiddleware(origins = allowedOrigins()) {
  return (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && !origins.has(origin)) {
      res.status(403).json({ error: 'Origine non autorisée pour l’agent de numérisation.' });
      return;
    }
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Expose-Headers', 'Content-Type, Content-Disposition, X-File-Name, X-Scanner-Id, X-Page-Count');
      if (req.headers['access-control-request-private-network'] === 'true') res.setHeader('Access-Control-Allow-Private-Network', 'true');
    }
    if (req.method === 'OPTIONS') { res.status(204).end(); return; }
    next();
  };
}

const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
export const isIPv4 = value => typeof value === 'string' && IPV4.test(value);
export function isPrivateIPv4(value) {
  if (!isIPv4(value)) return false;
  const [a, b] = value.split('.').map(Number);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/**
 * Adresses eSCL des scanneurs de l'administration, reçues de l'application : seules les adresses
 * http(s) d'appareils du réseau local sont gardées (20 au plus), sans identifiants ni paramètres.
 */
export function sanitizeEsclBases(input) {
  const list = (Array.isArray(input) ? input : [input]).filter(v => typeof v === 'string').slice(0, 20);
  const out = new Set();
  for (const value of list) {
    try {
      const url = new URL(value);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) continue;
      if (!isPrivateIPv4(url.hostname)) continue;
      out.add(`${url.protocol}//${url.host}${url.pathname.replace(/\/+$/, '')}`);
    } catch { /* adresse ignorée */ }
  }
  return [...out];
}

// Caractères actifs dans une chaîne PowerShell entre guillemets ou dans le shell : $ et ` (expressions),
// guillemets droits et typographiques (PowerShell traite “ ” „ ‘ ’ comme des guillemets), \ ; | < >
// et caractères de contrôle. Le reste (parenthèses, &, accents…) est inoffensif entre guillemets.
const SAFE_TEXT = /[$`"'\u201C\u201D\u201E\u2018\u2019\\;|<>\p{Cc}]/gu;
export const safeText = (value, max = 200) => typeof value === 'string' ? value.replace(SAFE_TEXT, '').slice(0, max).trim() : '';
// Identifiants de périphérique Windows (ex. USB\VID_04A9&PID_1234\5&2E&0&1, {6bdd1fc6-…}\0000).
const DEVICE_ID = /^[A-Za-z0-9\\_.#&{}:\- ]{1,300}$/;
const safeDeviceId = value => typeof value === 'string' && DEVICE_ID.test(value) && !/\$|`|"/.test(value) ? value : undefined;

const TYPES = new Set(['network', 'usb', 'local', 'twain', 'vendor-driver', 'sane']);

/** Ne garde que les champs connus, filtrés. */
export function sanitizeScanner(input = {}, fallbackId = '') {
  const s = input && typeof input === 'object' ? input : {};
  const base = typeof s.escl?.base === 'string' ? s.escl.base : undefined;
  let escl;
  if (base) {
    try {
      const url = new URL(base);
      if (['http:', 'https:'].includes(url.protocol) && isPrivateIPv4(url.hostname) && !url.username && !url.password) escl = { base: `${url.protocol}//${url.host}${url.pathname.replace(/\/+$/, '')}` };
    } catch { /* ignoré */ }
  }
  return {
    id: safeText(String(s.id ?? fallbackId), 120),
    name: safeText(s.name),
    manufacturer: safeText(s.manufacturer, 80),
    model: safeText(s.model),
    type: TYPES.has(s.type) ? s.type : 'vendor-driver',
    protocol: s.protocol === 'escl' && escl ? 'escl' : undefined,
    escl,
    ipAddress: isIPv4(s.ipAddress) ? s.ipAddress : (isIPv4(s.ip) ? s.ip : undefined),
    twainDeviceId: safeDeviceId(s.twainDeviceId),
    instanceId: safeDeviceId(s.instanceId),
    saneDeviceName: typeof s.saneDeviceName === 'string' && /^[A-Za-z0-9:_.\-/@]{1,200}$/.test(s.saneDeviceName) ? s.saneDeviceName : undefined,
  };
}

const clampInt = (value, min, max, fallback) => { const n = Math.round(Number(value)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback; };
const oneOf = (value, list, fallback) => list.includes(value) ? value : fallback;

export function sanitizeScanOptions(body = {}) {
  return {
    resolution: clampInt(body.resolution, 75, 1200, 300),
    color: body.color !== false,
    duplex: body.duplex === true,
    format: oneOf(String(body.format || 'PDF').toUpperCase(), ['PDF', 'JPEG', 'PNG', 'TIFF'], 'PDF'),
    scanSource: oneOf(String(body.scanSource || 'vitre').toLowerCase(), ['vitre', 'bac'], 'vitre'),
    pageSize: oneOf(String(body.pageSize || 'A4'), ['A4', 'A3', 'Letter', 'Legal', 'Auto'], 'A4'),
    orientation: oneOf(String(body.orientation || 'auto').toLowerCase(), ['auto', 'portrait', 'landscape', 'paysage'], 'auto'),
    imageScaleMode: oneOf(String(body.imageScaleMode || 'fill-page'), ['fill-width', 'fill-height', 'fill-page', 'fit'], 'fill-page'),
    // Correction propre au scanneur (réglée dans l'administration) : quart(s) de tour dans le sens horaire.
    rotation: [0, 90, 180, 270].includes(Number(body.rotation)) ? Number(body.rotation) : 0,
  };
}
