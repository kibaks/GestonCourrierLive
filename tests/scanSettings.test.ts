import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeScanSettings } from '../src/utils/scanSettings.ts';

const DEFAULTS = { resolution: 300, color: true, format: 'PDF', scanSource: 'vitre', pageSize: 'A4' };

test('réglages de numérisation enregistrés fusionnés avec les valeurs par défaut', () => {
  assert.deepEqual(mergeScanSettings(DEFAULTS, null), DEFAULTS);
  const merged = mergeScanSettings(DEFAULTS, { resolution: 600, scanSource: 'bac', color: false });
  assert.deepEqual(merged, { ...DEFAULTS, resolution: 600, scanSource: 'bac', color: false });
  assert.equal(mergeScanSettings(DEFAULTS, { pageSize: null as unknown as string }).pageSize, 'A4');
});
