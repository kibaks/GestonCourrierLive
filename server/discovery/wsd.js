// Découverte WS-Discovery (WSD) : scanners réseau vus par Windows (« Périphérique de numérisation WSD »).
import dgram from 'node:dgram';
import { randomUUID } from 'node:crypto';
import { localIPv4 } from './mdns.js';

const GROUP = '239.255.255.250';
const PORT = 3702;

export function probeMessage(id = randomUUID()) {
  return `<?xml version="1.0" encoding="utf-8"?>
<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope" xmlns:wsa="http://schemas.xmlsoap.org/ws/2004/08/addressing" xmlns:wsd="http://schemas.xmlsoap.org/ws/2005/04/discovery" xmlns:wscn="http://schemas.microsoft.com/windows/2006/08/wdp/scan">
<soap:Header><wsa:To>urn:schemas-xmlsoap-org:ws:2005:04:discovery</wsa:To><wsa:Action>http://schemas.xmlsoap.org/ws/2005/04/discovery/Probe</wsa:Action><wsa:MessageID>urn:uuid:${id}</wsa:MessageID></soap:Header>
<soap:Body><wsd:Probe><wsd:Types>wscn:ScanDeviceType</wsd:Types></wsd:Probe></soap:Body>
</soap:Envelope>`;
}

const tag = (xml, name) => {
  const match = new RegExp(`<(?:[\\w-]+:)?${name}[^>]*>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>`, 'i').exec(xml);
  return match ? match[1].trim() : '';
};

/** Extrait d'une réponse ProbeMatches : identifiant, types, adresses de service. */
export function parseProbeMatch(xml) {
  if (!/ProbeMatch/i.test(xml)) return null;
  const types = tag(xml, 'Types').split(/\s+/).filter(Boolean);
  if (!types.some(type => /ScanDeviceType/i.test(type))) return null;
  const endpoint = tag(xml, 'Address');
  const xaddrs = tag(xml, 'XAddrs').split(/\s+/).filter(url => /^https?:\/\//i.test(url));
  const scopes = tag(xml, 'Scopes').split(/\s+/).filter(Boolean);
  let address;
  for (const url of xaddrs) {
    try {
      const host = new URL(url).hostname;
      if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) { address = host; break; }
    } catch { /* URL invalide */ }
  }
  return { endpoint, types, xaddrs, scopes, address };
}

export function discoverWsd({ timeoutMs = 2500 } = {}) {
  return new Promise(resolve => {
    const found = new Map();
    const sockets = [];
    const interfaces = localIPv4();
    if (!interfaces.length) { resolve([]); return; }
    const message = Buffer.from(probeMessage());
    for (const { address } of interfaces) {
      const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      sockets.push(socket);
      socket.on('error', () => { try { socket.close(); } catch { /* ignoré */ } });
      socket.on('message', (buffer, rinfo) => {
        const match = parseProbeMatch(buffer.toString('utf8'));
        if (!match) return;
        const key = match.endpoint || match.address || rinfo.address;
        found.set(key, { ...match, address: match.address || rinfo.address });
      });
      socket.bind(0, address, () => {
        try {
          socket.setMulticastInterface(address);
          socket.send(message, PORT, GROUP);
          setTimeout(() => { try { socket.send(message, PORT, GROUP); } catch { /* fermé */ } }, Math.min(800, timeoutMs / 2));
        } catch { /* interface inutilisable */ }
      });
    }
    setTimeout(() => {
      for (const socket of sockets) { try { socket.close(); } catch { /* déjà fermé */ } }
      resolve([...found.values()]);
    }, timeoutMs);
  });
}
