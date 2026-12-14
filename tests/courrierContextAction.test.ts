import test from 'node:test';
import assert from 'node:assert/strict';
import { courrierContextAction, needsOrientationOptions } from '../src/utils/courrierContextAction.ts';
import { selectCourrierDocument } from '../src/utils/courrierDocument.ts';

const targets = { targets: [{ id: 'dg' }] };

test('courrier enregistré : Orienter si l’utilisateur peut orienter, sinon aucun bouton', () => {
  const a = courrierContextAction('c1', { statut: 'ENREGISTRE', orientation: targets, hasDocument: true, role: 'SECRETAIRE' });
  assert.deepEqual([a?.kind, a?.label, a?.href], ['orienter', 'Orienter', '/courriers/c1?vue=orienter']);
  assert.equal(needsOrientationOptions('ENREGISTRE'), true);
  assert.equal(courrierContextAction('c1', { statut: 'ENREGISTRE', orientation: { targets: [] }, hasDocument: true, role: 'DIRECTEUR_GENERAL' }), null);
  assert.equal(courrierContextAction('c1', { statut: 'ENREGISTRE', orientation: null, hasDocument: true, role: 'AGENT' }), null);
});

test('courrier orienté : Visualiser / Annoter pour DG, directeurs, chefs de division et de service — jamais Orienter', () => {
  for (const statut of ['ASSIGNE', 'EN_TRAITEMENT', 'TRAITE', 'ARCHIVE']) {
    assert.equal(needsOrientationOptions(statut), false);
    for (const role of ['DIRECTEUR_GENERAL', 'DIRECTEUR', 'CHEF_DIVISION', 'CHEF_SERVICE']) assert.equal(courrierContextAction('c1', { statut, orientation: targets, hasDocument: true, role })?.label, 'Visualiser / Annoter');
    for (const role of ['SECRETAIRE', 'AGENT', 'CHEF_BUREAU', 'SUPER_ADMIN', null]) assert.equal(courrierContextAction('c1', { statut, orientation: targets, hasDocument: true, role }), null);
  }
  assert.equal(courrierContextAction('c1', { statut: 'ASSIGNE', hasDocument: false, role: 'DIRECTEUR' })?.href, '/courriers/c1');
});

test('la fiche PDF générée n’est jamais prise pour le document du courrier', () => {
  const files = [
    { id: 'f', nom: 'Fiche du courrier 021-ARMP-DG-12-2026.pdf', type: 'fichier', extension: 'pdf' },
    { id: 'd', nom: 'Lettre du ministère.pdf', type: 'fichier', extension: 'pdf' },
  ];
  assert.equal(selectCourrierDocument(files)?.id, 'd');
  assert.equal(selectCourrierDocument([files[0]]), undefined);
});
