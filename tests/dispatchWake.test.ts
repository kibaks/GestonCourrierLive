import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatchServiceUrl } from '../src/utils/dispatchServiceUrl.ts';
test('service d’envoi : recette seulement, configurable', () => {
  assert.equal(dispatchServiceUrl('https://armp-courrier-recette-api.vercel.app'), 'https://armp-courrier-recette-dispatch.vercel.app');
  assert.equal(dispatchServiceUrl('https://api.armp-courrier.online'), null);
  assert.equal(dispatchServiceUrl('https://x', 'https://d.example/'), 'https://d.example');
});

test('compatRequestUrl : seules les routes retirées sont redirigées, en recette', async () => {
  const { compatRequestUrl } = await import('../src/utils/dispatchServiceUrl.ts');
  const api = 'https://armp-courrier-recette-api.vercel.app';
  assert.equal(compatRequestUrl(api, 'courriers/abc-1/orientation-options'), 'https://armp-courrier-recette-dispatch.vercel.app/api/courriers/abc-1/orientation-options');
  assert.equal(compatRequestUrl(api, 'courriers/abc-1/circuit?preview=1&entityId=x'), 'https://armp-courrier-recette-dispatch.vercel.app/api/courriers/abc-1/circuit?preview=1&entityId=x');
  assert.equal(compatRequestUrl(api, 'courriers/abc-1/fichiers'), null);
  assert.equal(compatRequestUrl(api, 'courriers/../users/orientation-options'), null);
  assert.equal(compatRequestUrl('https://api.armp-courrier.online', 'courriers/abc-1/circuit'), null);
});

test('compatDirectUrl : orientation en recette seulement', async () => {
  const { compatDirectUrl } = await import('../src/utils/dispatchServiceUrl.ts');
  const api = 'https://armp-courrier-recette-api.vercel.app';
  assert.equal(compatDirectUrl(api, 'assignations', 'POST'), 'https://armp-courrier-recette-dispatch.vercel.app/api/assignations');
  assert.equal(compatDirectUrl(api, 'assignations', 'GET'), null);
  assert.equal(compatDirectUrl(api, 'notifications', 'POST'), null);
  assert.equal(compatDirectUrl('https://api.armp-courrier.online', 'assignations', 'POST'), null);
});

test('compatDirectUrl : numérotation en recette seulement', async () => {
  const { compatDirectUrl } = await import('../src/utils/dispatchServiceUrl.ts');
  const api = 'https://armp-courrier-recette-api.vercel.app';
  assert.equal(compatDirectUrl(api, 'numbering/preview', 'POST'), 'https://armp-courrier-recette-dispatch.vercel.app/api/numbering/preview');
  assert.equal(compatDirectUrl(api, 'numbering/options', 'GET'), 'https://armp-courrier-recette-dispatch.vercel.app/api/numbering/options');
  assert.equal(compatDirectUrl(api, 'numbering/settings', 'PUT'), 'https://armp-courrier-recette-dispatch.vercel.app/api/numbering/settings');
  assert.equal(compatDirectUrl(api, 'numbering/autre', 'GET'), null);
  assert.equal(compatDirectUrl(api, 'communications', 'PUT'), 'https://armp-courrier-recette-dispatch.vercel.app/api/communications');
  assert.equal(compatDirectUrl(api, 'communications', 'GET'), null);
  assert.equal(compatDirectUrl(api, 'organisation/progress', 'GET'), 'https://armp-courrier-recette-dispatch.vercel.app/api/organisation/progress');
  assert.equal(compatDirectUrl(api, 'folders', 'POST'), 'https://armp-courrier-recette-dispatch.vercel.app/api/folders');
  assert.equal(compatDirectUrl(api, 'folders/abc-123', 'PUT'), 'https://armp-courrier-recette-dispatch.vercel.app/api/folders/abc-123');
  assert.equal(compatDirectUrl(api, 'folders/../x', 'PUT'), null);
  assert.equal(compatDirectUrl(api, 'courriers/abc-1/fichiers', 'POST'), 'https://armp-courrier-recette-dispatch.vercel.app/api/courriers/abc-1/fichiers');
  assert.equal(compatDirectUrl(api, 'courriers/abc-1/fichiers', 'GET'), 'https://armp-courrier-recette-dispatch.vercel.app/api/courriers/abc-1/fichiers');
  assert.equal(compatDirectUrl(api, 'fichiers/abc-1/download', 'GET'), 'https://armp-courrier-recette-dispatch.vercel.app/api/fichiers/abc-1/download');
  assert.equal(compatDirectUrl(api, 'courriers/abc-1/fichiers', 'DELETE'), null);
  assert.equal(compatDirectUrl(api, 'folder-map', 'PUT'), 'https://armp-courrier-recette-dispatch.vercel.app/api/folder-map');
  assert.equal(compatDirectUrl(api, 'entite-types', 'GET'), 'https://armp-courrier-recette-dispatch.vercel.app/api/entite-types');
  assert.equal(compatDirectUrl(api, 'entite-types', 'POST'), null);
  assert.equal(compatDirectUrl(api, 'profile', 'PUT'), 'https://armp-courrier-recette-dispatch.vercel.app/api/profile');
  assert.equal(compatDirectUrl(api, 'profile', 'GET'), null);
  assert.equal(compatDirectUrl('https://api.armp-courrier.online', 'numbering/preview', 'POST'), null);
});
