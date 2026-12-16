import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { manifest } from './package-files.js';

const built = new URL('../public/downloads/agent-numerisation-armp.json', import.meta.url);

test('le paquet téléchargeable est à jour (sinon : scripts/build-scanner-agent.sh)', () => {
  assert.ok(existsSync(built), 'paquet absent : lancez scripts/build-scanner-agent.sh');
  assert.deepEqual(JSON.parse(readFileSync(built, 'utf8')), manifest());
});
