// macOS : découverte par le service système (mDNSResponder, via « dns-sd »), qui garde un cache
// et voit les scanners même quand une requête multicast de l'agent reste sans réponse.
import { spawn } from 'node:child_process';
import { lookup } from 'node:dns/promises';

// « \032 » (code décimal) et « \. » : échappements de dns-sd.
export const unescapeDnsSd = value => value.replace(/\\(\d{3})/g, (_, code) => String.fromCharCode(Number(code))).replace(/\\(.)/g, '$1');

/** Lit la sortie « dns-sd -Z » : instances avec port, hôte et TXT. */
export function parseZone(text, serviceType) {
  const byInstance = new Map();
  const entry = name => {
    if (!byInstance.has(name)) byInstance.set(name, { instance: unescapeDnsSd(name.slice(0, -serviceType.length).replace(/\.$/, '')), service: `${serviceType}.local`, txt: {} });
    return byInstance.get(name);
  };
  for (const line of text.split('\n')) {
    if (!line || line.startsWith(';')) continue;
    const match = /^(\S+)\s+(SRV|TXT)\s+(.*)$/.exec(line.trim());
    if (!match || !match[1].endsWith(serviceType)) continue;
    const [, name, kind, rest] = match;
    if (kind === 'SRV') {
      const srv = /^\d+\s+\d+\s+(\d+)\s+(\S+)/.exec(rest);
      if (srv) Object.assign(entry(name), { port: Number(srv[1]), host: srv[2].replace(/\.$/, '') });
    } else {
      for (const [, raw] of rest.matchAll(/"((?:[^"\\]|\\.)*)"/g)) {
        const pair = unescapeDnsSd(raw);
        const eq = pair.indexOf('=');
        const key = (eq < 0 ? pair : pair.slice(0, eq)).toLowerCase();
        if (key && !(key in entry(name).txt)) entry(name).txt[key] = eq < 0 ? true : pair.slice(eq + 1);
      }
    }
  }
  return [...byInstance.values()].filter(service => service.port && service.host);
}

function browse(serviceType, timeoutMs) {
  return new Promise(resolve => {
    let out = '';
    let child;
    try { child = spawn('dns-sd', ['-Z', serviceType, 'local.'], { stdio: ['ignore', 'pipe', 'ignore'] }); }
    catch { resolve(''); return; }
    child.on('error', () => resolve(''));
    child.stdout.on('data', chunk => { out += chunk; if (out.length > 1_000_000) child.kill(); });
    setTimeout(() => { child.kill(); resolve(out); }, timeoutMs);
  });
}

/** Scanners AirScan vus par macOS, avec leur adresse IPv4. Vide hors macOS. */
export async function discoverSystemMdns({ timeoutMs = 2500, platform = process.platform } = {}) {
  if (platform !== 'darwin') return [];
  const zones = await Promise.all(['_uscan._tcp', '_uscans._tcp'].map(async type => parseZone(await browse(type, timeoutMs), type)));
  const services = zones.flat();
  await Promise.all(services.map(async service => {
    try { service.address = (await lookup(service.host, { family: 4 })).address; } catch { /* hôte injoignable */ }
  }));
  return services.filter(service => service.address);
}
