// Fichiers livrés dans les paquets téléchargeables de l'agent :
//   public/downloads/agent-numerisation-armp-windows.zip et agent-numerisation-armp-mac.zip.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// Installateur propre à chaque système : chaque paquet ne contient que le sien.
export const PLATFORM_FILES = {
  windows: ['Installer (Windows).cmd', 'install-agent-windows.ps1'],
  mac: ['Installer (Mac).command', 'install-agent-mac.sh'],
};

// Fichiers communs aux deux paquets.
export const COMMON_FILES = [
  'AGENT-NUMERISATION.md',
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

export const PACKAGE_FILES = [...PLATFORM_FILES.windows, ...PLATFORM_FILES.mac, ...COMMON_FILES];

/** Fichiers du paquet d'un système (« windows » ou « mac »). */
export const filesFor = platform => [...PLATFORM_FILES[platform], ...COMMON_FILES];

const here = dirname(fileURLToPath(import.meta.url));

/** Empreinte SHA-256 de chaque fichier livré. */
export function manifest() {
  return Object.fromEntries(PACKAGE_FILES.map(f => [f, createHash('sha256').update(readFileSync(join(here, f))).digest('hex')]));
}
