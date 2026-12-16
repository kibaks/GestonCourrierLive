// Encodage / décodage DNS minimal pour la découverte mDNS (RFC 6762 / 6763).
// Aucune dépendance : seules les entrées PTR, SRV, TXT et A sont interprétées.

const TYPES = { A: 1, PTR: 12, TXT: 16, SRV: 33, ANY: 255 };

function encodeName(name) {
  const parts = name.replace(/\.$/, '').split('.');
  const chunks = [];
  for (const part of parts) {
    const label = Buffer.from(part, 'utf8');
    if (label.length > 63) throw new Error('Libellé DNS trop long.');
    chunks.push(Buffer.from([label.length]), label);
  }
  chunks.push(Buffer.from([0]));
  return Buffer.concat(chunks);
}

/** Requête PTR (QU désactivé : réponses en multicast) pour une liste de services. */
export function encodeQuery(services, id = 0) {
  const header = Buffer.alloc(12);
  header.writeUInt16BE(id, 0);
  header.writeUInt16BE(0, 2);
  header.writeUInt16BE(services.length, 4);
  const questions = services.map(service => {
    const tail = Buffer.alloc(4);
    tail.writeUInt16BE(TYPES.PTR, 0);
    tail.writeUInt16BE(1, 2);
    return Buffer.concat([encodeName(service), tail]);
  });
  return Buffer.concat([header, ...questions]);
}

function readName(buffer, offset, depth = 0) {
  if (depth > 20) throw new Error('Compression DNS en boucle.');
  const labels = [];
  let cursor = offset;
  let end = -1;
  for (;;) {
    if (cursor >= buffer.length) throw new Error('Nom DNS tronqué.');
    const length = buffer[cursor];
    if (length === 0) { cursor += 1; break; }
    if ((length & 0xc0) === 0xc0) {
      if (cursor + 1 >= buffer.length) throw new Error('Pointeur DNS tronqué.');
      const pointer = ((length & 0x3f) << 8) | buffer[cursor + 1];
      if (end < 0) end = cursor + 2;
      const target = readName(buffer, pointer, depth + 1);
      if (target.name) labels.push(target.name);
      cursor = -1;
      break;
    }
    if (cursor + 1 + length > buffer.length) throw new Error('Libellé DNS tronqué.');
    labels.push(buffer.toString('utf8', cursor + 1, cursor + 1 + length));
    cursor += 1 + length;
  }
  return { name: labels.join('.'), next: end >= 0 ? end : cursor };
}

function parseTxt(data) {
  const out = {};
  let cursor = 0;
  while (cursor < data.length) {
    const length = data[cursor];
    const entry = data.toString('utf8', cursor + 1, cursor + 1 + length);
    cursor += 1 + length;
    if (!entry) continue;
    const eq = entry.indexOf('=');
    const key = (eq < 0 ? entry : entry.slice(0, eq)).toLowerCase();
    if (!(key in out)) out[key] = eq < 0 ? true : entry.slice(eq + 1);
  }
  return out;
}

/** Décode un paquet de réponse : toutes les entrées des sections réponse, autorité et additionnelle. */
export function decodePacket(buffer) {
  if (buffer.length < 12) throw new Error('Paquet DNS trop court.');
  const qd = buffer.readUInt16BE(4);
  const total = buffer.readUInt16BE(6) + buffer.readUInt16BE(8) + buffer.readUInt16BE(10);
  let offset = 12;
  for (let i = 0; i < qd; i++) {
    offset = readName(buffer, offset).next + 4;
  }
  const records = [];
  for (let i = 0; i < total; i++) {
    const { name, next } = readName(buffer, offset);
    if (next + 10 > buffer.length) throw new Error('Entrée DNS tronquée.');
    const type = buffer.readUInt16BE(next);
    const length = buffer.readUInt16BE(next + 8);
    const start = next + 10;
    if (start + length > buffer.length) throw new Error('Données DNS tronquées.');
    const data = buffer.subarray(start, start + length);
    const record = { name, type };
    if (type === TYPES.PTR) record.target = readName(buffer, start).name;
    else if (type === TYPES.SRV) record.srv = { port: buffer.readUInt16BE(start + 4), target: readName(buffer, start + 6).name };
    else if (type === TYPES.TXT) record.txt = parseTxt(data);
    else if (type === TYPES.A && length === 4) record.address = Array.from(data).join('.');
    else { offset = start + length; continue; }
    records.push(record);
    offset = start + length;
  }
  return records;
}

/** Regroupe les entrées en instances de service : nom, hôte, port, IPv4, TXT. */
export function collectServices(records, serviceTypes) {
  const wanted = new Set(serviceTypes.map(s => s.toLowerCase()));
  const byInstance = new Map();
  const hosts = new Map();
  for (const r of records) if (r.type === TYPES.A) hosts.set(r.name.toLowerCase(), r.address);
  for (const r of records) {
    if (r.type === TYPES.PTR && wanted.has(r.name.toLowerCase())) {
      const key = r.target.toLowerCase();
      if (!byInstance.has(key)) byInstance.set(key, { instance: r.target, service: r.name.toLowerCase(), txt: {} });
    }
  }
  for (const r of records) {
    const entry = byInstance.get(r.name.toLowerCase());
    if (!entry) continue;
    if (r.type === TYPES.SRV) { entry.host = r.srv.target; entry.port = r.srv.port; }
    if (r.type === TYPES.TXT) entry.txt = { ...entry.txt, ...r.txt };
  }
  return [...byInstance.values()].map(entry => ({ ...entry, address: entry.host ? hosts.get(entry.host.toLowerCase()) : undefined }));
}

export { TYPES };
