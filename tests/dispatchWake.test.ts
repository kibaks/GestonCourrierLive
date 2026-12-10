import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatchServiceUrl } from '../src/utils/dispatchServiceUrl.ts';
test('service d’envoi : recette seulement, configurable', () => {
  assert.equal(dispatchServiceUrl('https://armp-courrier-recette-api.vercel.app'), 'https://armp-courrier-recette-dispatch.vercel.app');
  assert.equal(dispatchServiceUrl('https://api.armp-courrier.online'), null);
  assert.equal(dispatchServiceUrl('https://x', 'https://d.example/'), 'https://d.example');
});
