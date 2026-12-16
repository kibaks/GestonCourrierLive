// Fichiers livrés dans le paquet téléchargeable de l'agent (public/downloads/agent-numerisation-armp.zip).
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

export const PACKAGE_FILES = [
  'Installer (Windows).cmd',
  'Installer (Mac).command',
  'AGENT-NUMERISATION.md',
  'install-agent-windows.ps1',
  'install-agent-mac.sh',
  'package.json',
  'package-lock.json',
  'server.js',
  'security.js',
  'getDriverLinks.js',
  'package-files.js',
  'discovery/dns.js',
  'discovery/mdns.js',
  'discovery/wsd.js',
  'discovery/escl.js',
  'discovery/index.js',
  'discovery/system-mdns.js',
  'discovery/memory.js',
];

const here = dirname(fileURLToPath(import.meta.url));

/** Empreinte SHA-256 de chaque fichier livré. */
export function manifest() {
  return Object.fromEntries(PACKAGE_FILES.map(f => [f, createHash('sha256').update(readFileSync(join(here, f))).digest('hex')]));
}
