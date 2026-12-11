// Mémoire des scanners déjà trouvés : à chaque détection, ils sont revérifiés directement par
// leur adresse, sans dépendre du multicast (souvent capricieux sur les réseaux Wi-Fi).
import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isPrivateIPv4 } from '../security.js';

const DEFAULT_FILE = join(dirname(fileURLToPath(import.meta.url)), '..', 'known-scanners.json');
const MAX_AGE_MS = 30 * 24 * 3600 * 1000;

const validBase = base => {
  try { const url = new URL(base); return ['http:', 'https:'].includes(url.protocol) && isPrivateIPv4(url.hostname); } catch { return false; }
};

export function loadMemory(file = process.env.SCANNER_MEMORY_FILE || DEFAULT_FILE, now = Date.now()) {
  try {
    const data = JSON.parse(readFileSync(file, 'utf8'));
    return (Array.isArray(data) ? data : []).filter(e => e && typeof e.base === 'string' && validBase(e.base) && now - Number(e.lastSeen || 0) < MAX_AGE_MS);
  } catch { return []; }
}

/** Ajoute ou rafraîchit les scanners confirmés ; garde les autres jusqu'à 30 jours. */
export function rememberScanners(scanners, file = process.env.SCANNER_MEMORY_FILE || DEFAULT_FILE, now = Date.now()) {
  const byBase = new Map(loadMemory(file, now).map(e => [e.base, e]));
  for (const s of scanners) if (s?.escl?.base && validBase(s.escl.base)) byBase.set(s.escl.base, { base: s.escl.base, name: s.name, lastSeen: now });
  try {
    mkdirSync(dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    writeFileSync(tmp, JSON.stringify([...byBase.values()], null, 2));
    renameSync(tmp, file);
  } catch { /* mémoire facultative */ }
}
