import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { manifest, filesFor, PLATFORM_FILES } from './package-files.js';

const downloads = new URL('../public/downloads/', import.meta.url);
const built = new URL('agent-numerisation-armp.json', downloads);

test('le paquet téléchargeable est à jour (sinon : scripts/build-scanner-agent.sh)', () => {
  assert.ok(existsSync(built), 'paquet absent : lancez scripts/build-scanner-agent.sh');
  assert.deepEqual(JSON.parse(readFileSync(built, 'utf8')), manifest());
});

test('un installateur par système (Windows .exe, Mac .pkg)', () => {
  for (const file of ['Agent-Numerisation-ARMP-Windows.exe', 'Agent-Numerisation-ARMP-Mac.pkg']) {
    assert.ok(existsSync(new URL(file, downloads)), `${file} absent : lancez scripts/build-scanner-agent.sh`);
  }
  const exe = readFileSync(new URL('Agent-Numerisation-ARMP-Windows.exe', downloads));
  assert.equal(exe.subarray(0, 2).toString('latin1'), 'MZ', 'l’installateur Windows doit être un exécutable');
  // L'exécutable contient l'agent Windows, pas l'installateur Mac.
  for (const f of filesFor('windows')) assert.ok(exe.includes(`agent-numerisation-armp/${f}`), `${f} manque dans l’installateur Windows`);
  for (const f of PLATFORM_FILES.mac) assert.ok(!exe.includes(`agent-numerisation-armp/${f}`), `${f} ne doit pas être dans l’installateur Windows`);
});
