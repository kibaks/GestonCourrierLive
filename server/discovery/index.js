// Détection automatique des scanners réseau : mDNS (AirScan), WS-Discovery (Windows),
// puis, si rien n'est annoncé, sondage eSCL du sous-réseau local. Chaque candidat est
// confirmé par ses capacités eSCL : pas de faux positifs (imprimantes, routeurs…).
import { discoverMdns, esclBaseFromService, localIPv4 } from './mdns.js';
import { discoverWsd } from './wsd.js';
import { fetchCapabilities } from './escl.js';
import { discoverSystemMdns } from './system-mdns.js';
import { loadMemory, rememberScanners } from './memory.js';

/** Adresses /24 (au plus) du réseau local, sans l'adresse du poste. */
export function subnetHosts(interfaces) {
  const hosts = new Set();
  for (const { address } of interfaces) {
    // Quel que soit le masque, on se limite au /24 du poste (254 adresses au plus).
    const prefix = address.split('.').slice(0, 3);
    if (address.startsWith('169.254.')) continue; // adresse automatique sans réseau
    for (let i = 1; i < 255; i++) {
      const candidate = `${prefix.join('.')}.${i}`;
      if (candidate !== address) hosts.add(candidate);
    }
  }
  return [...hosts];
}

async function mapLimit(items, limit, fn) {
  const out = [];
  let index = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) { const i = index++; out[i] = await fn(items[i]); }
  });
  await Promise.all(workers);
  return out;
}

export function toScanner(base, caps, extra = {}) {
  const host = new URL(base).hostname;
  return {
    id: `escl-${(caps.uuid || host).replace(/[^A-Za-z0-9-]/g, '-')}`,
    name: extra.name || caps.makeAndModel || `Scanner ${host}`,
    manufacturer: caps.manufacturer || 'Inconnu',
    model: caps.makeAndModel || 'Scanner réseau',
    type: 'network',
    protocol: 'escl',
    discoveredBy: extra.discoveredBy || [],
    ipAddress: host,
    escl: { base },
    status: 'online',
    capabilities: {
      color: caps.color,
      duplex: caps.duplex,
      resolution: caps.resolutions,
      formats: ['PDF'],
      sources: [caps.platen ? 'vitre' : null, caps.adf ? 'bac' : null].filter(Boolean),
    },
  };
}

export async function discoverNetworkScanners({ timeoutMs = 2500, deep = false, adminBases = [], log = () => {} } = {}) {
  const [mdns, system, wsd] = await Promise.all([
    discoverMdns({ timeoutMs }).catch(() => []),
    discoverSystemMdns({ timeoutMs }).catch(() => []),
    discoverWsd({ timeoutMs }).catch(() => []),
  ]);
  const memory = loadMemory();
  log(`mDNS : ${mdns.length} annonce(s), système : ${system.length}, WSD : ${wsd.length} réponse(s), mémoire : ${memory.length}, administration : ${adminBases.length}`);
  const candidates = new Map(); // base eSCL -> sources
  const add = (base, source, name) => {
    if (!base) return;
    const entry = candidates.get(base) || { sources: new Set(), name };
    entry.sources.add(source);
    if (name && !entry.name) entry.name = name;
    candidates.set(base, entry);
  };
  for (const service of [...mdns, ...system]) add(esclBaseFromService(service), 'mdns', service.txt.ty || service.instance.split('._')[0]);
  // Scanners déjà trouvés : revérifiés directement, même si le multicast n'a rien donné cette fois.
  for (const known of memory) add(known.base, 'mémoire', known.name);
  // Scanneurs paramétrés dans l'administration (adresses déjà filtrées : réseau local seulement).
  for (const base of adminBases) add(base, 'administration');
  const wsdOnly = [];
  for (const device of wsd) {
    if (!device.address) continue;
    // Beaucoup d'appareils WSD exposent aussi eSCL sur le port 80.
    add(`http://${device.address}/eSCL`, 'wsd');
    wsdOnly.push(device);
  }
  if (deep || candidates.size === 0) {
    const hosts = subnetHosts(localIPv4());
    log(`Sondage eSCL de ${hosts.length} adresse(s) du réseau local…`);
    const reachable = await mapLimit(hosts, 48, async host => (await fetchCapabilities(`http://${host}/eSCL`, 900)) ? host : null);
    for (const host of reachable.filter(Boolean)) add(`http://${host}/eSCL`, 'sondage');
  }
  const confirmed = [];
  await mapLimit([...candidates.entries()], 12, async ([base, entry]) => {
    // Copieur en veille : réponse parfois lente. Une seconde tentative avant d'écarter.
    const caps = (await fetchCapabilities(base, 5000)) || (await fetchCapabilities(base, 5000));
    if (caps) confirmed.push(toScanner(base, caps, { name: entry.name, discoveredBy: [...entry.sources] }));
  });
  // Scanners WSD sans eSCL : Windows les installe dans WIA ; on les signale pour le diagnostic.
  const esclHosts = new Set(confirmed.map(s => s.ipAddress));
  const wsdWithoutEscl = wsdOnly.filter(d => !esclHosts.has(d.address)).map(d => ({ address: d.address, endpoint: d.endpoint }));
  rememberScanners(confirmed);
  const unique = new Map();
  for (const scanner of confirmed) if (!unique.has(scanner.id)) unique.set(scanner.id, scanner);
  return { scanners: [...unique.values()], wsdWithoutEscl };
}
