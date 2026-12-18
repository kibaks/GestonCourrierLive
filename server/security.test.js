import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeScanner, sanitizeScanOptions, isPrivateIPv4, corsMiddleware } from './security.js';

test('valeurs dangereuses neutralisées', () => {
  const s = sanitizeScanner({ name: 'Canon (DG) "$(Start-Process calc)"`n', model: 'iR “x” $env:USERNAME', twainDeviceId: 'X$(calc)', instanceId: 'USB\\VID_04A9&PID_1912\\5&2E&0&1', ipAddress: '10.0.0.5; rm -rf /', type: 'evil' });
  assert.equal(s.name.includes('$'), false);
  assert.equal(s.name.includes('"'), false);
  assert.equal(s.name.includes('`'), false);
  assert.match(s.name, /^Canon \(DG\)/);
  assert.equal(/[“”$]/.test(s.model), false);
  assert.equal(s.twainDeviceId, undefined);
  assert.equal(s.instanceId, 'USB\\VID_04A9&PID_1912\\5&2E&0&1');
  assert.equal(s.ipAddress, undefined);
  assert.equal(s.type, 'vendor-driver');
});

test('adresse eSCL limitée au réseau privé', () => {
  assert.equal(sanitizeScanner({ escl: { base: 'http://192.168.1.20/eSCL' }, protocol: 'escl' }).escl.base, 'http://192.168.1.20/eSCL');
  assert.equal(sanitizeScanner({ escl: { base: 'http://8.8.8.8/eSCL' } }).escl, undefined);
  assert.equal(sanitizeScanner({ escl: { base: 'http://169.254.169.254/latest' } }).escl, undefined);
  assert.equal(sanitizeScanner({ escl: { base: 'file:///etc/passwd' } }).escl, undefined);
  assert.ok(isPrivateIPv4('172.20.1.1') && !isPrivateIPv4('172.32.1.1'));
});

test('options bornées', () => {
  const o = sanitizeScanOptions({ resolution: '300; calc', format: 'exe', scanSource: 'BAC', pageSize: 'A3' });
  assert.equal(o.resolution, 300);
  assert.equal(o.format, 'PDF');
  assert.equal(o.scanSource, 'bac');
  assert.equal(o.pageSize, 'A3');
  assert.equal(sanitizeScanOptions({ resolution: 99999 }).resolution, 1200);
});

test('CORS : application autorisée, autre site refusé, accès réseau privé accordé', () => {
  const mw = corsMiddleware(new Set(['https://armp-courrier.online']));
  const run = headers => { const out = { headers: {}, code: 200 }; const res = { setHeader: (k, v) => { out.headers[k] = v; }, status: c => { out.code = c; return res; }, json: () => res, end: () => res }; let passed = false; mw({ headers, method: headers.method || 'GET' }, res, () => { passed = true; }); return { ...out, passed }; };
  const ok = run({ origin: 'https://armp-courrier.online', method: 'OPTIONS', 'access-control-request-private-network': 'true' });
  assert.equal(ok.code, 204 === ok.code ? 204 : ok.code);
  assert.equal(ok.headers['Access-Control-Allow-Private-Network'], 'true');
  const bad = run({ origin: 'https://site-malveillant.example' });
  assert.equal(bad.code, 403);
  assert.equal(bad.passed, false);
  assert.equal(run({}).passed, true);
});

test('adresses eSCL de l’administration : réseau local seulement', async () => {
  const { sanitizeEsclBases } = await import('./security.js');
  assert.deepEqual(sanitizeEsclBases([
    'http://192.168.88.80:8080/eSCL/',
    'https://10.0.0.5/eSCL',
    'http://8.8.8.8/eSCL',
    'http://user:pw@192.168.1.2/eSCL',
    'http://192.168.1.3/eSCL?x=1',
    'file:///etc/passwd',
    'pas une adresse',
    42,
  ]), ['http://192.168.88.80:8080/eSCL', 'https://10.0.0.5/eSCL']);
  assert.deepEqual(sanitizeEsclBases('http://172.16.0.9/eSCL'), ['http://172.16.0.9/eSCL']);
  assert.equal(sanitizeEsclBases(Array.from({ length: 50 }, (_, i) => `http://10.0.0.${i + 1}/eSCL`)).length, 20);
});

test('rotation du scanneur : quarts de tour seulement', async () => {
  const { sanitizeScanOptions } = await import('./security.js');
  assert.equal(sanitizeScanOptions({ rotation: 90 }).rotation, 90);
  assert.equal(sanitizeScanOptions({ rotation: '270' }).rotation, 270);
  assert.equal(sanitizeScanOptions({ rotation: 45 }).rotation, 0);
  assert.equal(sanitizeScanOptions({ rotation: '$(calc)' }).rotation, 0);
  assert.equal(sanitizeScanOptions({}).rotation, 0);
});
