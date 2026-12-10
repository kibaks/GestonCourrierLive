// Découverte mDNS / DNS-SD : scanners annoncés en AirScan (eSCL) ou en « _scanner ».
import dgram from 'node:dgram';
import os from 'node:os';
import { encodeQuery, decodePacket, collectServices } from './dns.js';

export const SCANNER_SERVICES = ['_uscan._tcp.local', '_uscans._tcp.local', '_scanner._tcp.local'];
const GROUP = '224.0.0.251';
const PORT = 5353;

export function localIPv4() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const addr of list || []) {
      if (addr && addr.family === 'IPv4' && !addr.internal) out.push({ address: addr.address, netmask: addr.netmask });
    }
  }
  return out;
}

/** Interroge le réseau pendant `timeoutMs` et renvoie les services trouvés. */
export function discoverMdns({ timeoutMs = 2500, services = SCANNER_SERVICES } = {}) {
  return new Promise(resolve => {
    const records = [];
    const sockets = [];
    const interfaces = localIPv4();
    const finish = () => {
      for (const socket of sockets) { try { socket.close(); } catch { /* déjà fermé */ } }
      resolve(collectServices(records, services));
    };
    if (!interfaces.length) { resolve([]); return; }
    const query = encodeQuery(services);
    for (const { address } of interfaces) {
      const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      sockets.push(socket);
      socket.on('error', () => { try { socket.close(); } catch { /* ignoré */ } });
      socket.on('message', message => {
        try { records.push(...decodePacket(message)); } catch { /* paquet ignoré */ }
      });
      socket.bind(0, address, () => {
        try {
          socket.setMulticastInterface(address);
          socket.setMulticastTTL(255);
          socket.send(query, PORT, GROUP);
          // Deuxième envoi : certains appareils en veille répondent tardivement.
          setTimeout(() => { try { socket.send(query, PORT, GROUP); } catch { /* fermé */ } }, Math.min(800, timeoutMs / 2));
        } catch { /* interface inutilisable */ }
      });
    }
    setTimeout(finish, timeoutMs);
  });
}

/** Adresse eSCL d'une annonce mDNS (TXT « rs » = chemin racine, « eSCL » par défaut). */
export function esclBaseFromService(service) {
  if (!service.address || !service.port) return null;
  if (!service.service.startsWith('_uscan')) return null;
  const scheme = service.service.startsWith('_uscans') ? 'https' : 'http';
  const root = String(service.txt.rs ?? 'eSCL').replace(/^\/+|\/+$/g, '');
  return `${scheme}://${service.address}:${service.port}${root ? '/' + root : ''}`;
}
