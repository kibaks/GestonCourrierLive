import test from 'node:test';
import assert from 'node:assert/strict';
import { courrierContextAction } from '../src/utils/courrierContextAction.ts';
import { selectCourrierDocument } from '../src/utils/courrierDocument.ts';

test('orienter en priorité quand le serveur propose des destinataires', () => {
  const a = courrierContextAction('c1', { orientation: { targets: [{ id: 'dg' }] }, hasDocument: true, role: 'SECRETAIRE' });
  assert.deepEqual([a?.kind, a?.label, a?.href], ['orienter', 'Orienter', '/courriers/c1?vue=orienter']);
  assert.equal(courrierContextAction('c1', { orientation: { initialOrientation: false, targets: [{ id: 'x' }] }, hasDocument: false })?.label, 'Transmettre');
});

test('sinon annoter (DG) ou visualiser le document ; rien sans document', () => {
  assert.equal(courrierContextAction('c1', { orientation: { targets: [] }, hasDocument: true, role: 'DIRECTEUR_GENERAL' })?.label, 'Visualiser / Annoter');
  assert.equal(courrierContextAction('c1', { orientation: null, hasDocument: true, role: 'AGENT' })?.label, 'Visualiser');
  assert.equal(courrierContextAction('c1', { orientation: { targets: [] }, hasDocument: false, role: 'DIRECTEUR_GENERAL' }), null);
});

test('la fiche PDF générée n’est jamais prise pour le document du courrier', () => {
  const files = [
    { id: 'f', nom: 'Fiche du courrier 021-ARMP-DG-12-2026.pdf', type: 'fichier', extension: 'pdf' },
    { id: 'd', nom: 'Lettre du ministère.pdf', type: 'fichier', extension: 'pdf' },
  ];
  assert.equal(selectCourrierDocument(files)?.id, 'd');
  assert.equal(selectCourrierDocument([files[0]]), undefined);
});
