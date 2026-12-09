import test from 'node:test';
import assert from 'node:assert/strict';
import { apiErrorMessage, FEATURE_UNAVAILABLE } from '../src/utils/apiError.ts';

test('a route missing on the server reads as an unavailable feature, not a raw 404', () => {
  assert.equal(apiErrorMessage(404, { message: 'Route introuvable.' }), FEATURE_UNAVAILABLE);
  assert.equal(apiErrorMessage(404, {}), FEATURE_UNAVAILABLE);
});

test('a missing record keeps its own message; validation errors are joined; server errors are explained', () => {
  assert.equal(apiErrorMessage(404, { message: 'Courrier introuvable.' }), 'Courrier introuvable.');
  assert.equal(apiErrorMessage(422, { errors: { a: ['A requis.'], b: ['B invalide.'] } }, '\n'), 'A requis.\nB invalide.');
  assert.match(apiErrorMessage(500, { message: 'SQLSTATE…' }), /serveur a rencontré une erreur/);
  assert.equal(apiErrorMessage(403, { message: 'Accès refusé.' }), 'Accès refusé.');
});
