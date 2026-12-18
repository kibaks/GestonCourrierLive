import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultOrientationTarget } from '../src/utils/orientationTarget.ts';
test('présélection : cible attendue par le circuit', () => {
  assert.equal(defaultOrientationTarget({ targets: [{ id: 'a' }, { id: 'dg' }], expectedTargetId: 'dg' }), 'dg');
});
test('présélection : cible attendue hors liste ignorée', () => {
  assert.equal(defaultOrientationTarget({ targets: [{ id: 'a' }, { id: 'b' }], expectedTargetId: 'x' }), '');
});
test('présélection : choix unique, sinon rien', () => {
  assert.equal(defaultOrientationTarget({ targets: [{ id: 'a' }] }), 'a');
  assert.equal(defaultOrientationTarget({ targets: [{ id: 'a' }, { id: 'b' }], expectedTargetId: null }), '');
});
