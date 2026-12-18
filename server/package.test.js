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

test('un paquet par système, chacun avec son seul installateur', () => {
  for (const platform of ['windows', 'mac']) {
    const zip = new URL(`agent-numerisation-armp-${platform}.zip`, downloads);
    assert.ok(existsSync(zip), `paquet ${platform} absent : lancez scripts/build-scanner-agent.sh`);
    const content = readFileSync(zip).toString('latin1');
    const other = platform === 'windows' ? 'mac' : 'windows';
    for (const f of filesFor(platform)) assert.ok(content.includes(`agent-numerisation-armp/${f}`), `${f} manque dans le paquet ${platform}`);
    for (const f of PLATFORM_FILES[other]) assert.ok(!content.includes(`agent-numerisation-armp/${f}`), `${f} ne doit pas être dans le paquet ${platform}`);
  }
});
