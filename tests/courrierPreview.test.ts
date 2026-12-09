import test from 'node:test';
import assert from 'node:assert/strict';
import { fileExtension, formatBytes, formatFieldValue, mimeForExtension, orderedFiles, previewKind, stripHtml, workflowStatusLabel } from '../src/utils/courrierPreview.ts';

test('extension et type d’aperçu', () => {
  assert.equal(fileExtension({ nom: 'Lettre.PDF' }), 'pdf');
  assert.equal(fileExtension({ nom: 'scan', extension: '.JPG' }), 'jpg');
  assert.equal(fileExtension({ nom: 'sans-extension' }), '');
  assert.equal(previewKind('pdf'), 'pdf');
  assert.equal(previewKind('png'), 'image');
  assert.equal(previewKind('csv'), 'text');
  assert.equal(previewKind('docx'), 'other');
  assert.equal(mimeForExtension('pdf'), 'application/pdf');
  assert.equal(mimeForExtension('docx'), 'application/octet-stream');
});

test('le document principal passe avant l’accusé et les dossiers sont ignorés', () => {
  const items = [
    { id: 'a', type: 'fichier' as const, nom: 'accuse.pdf', estAccuseReception: true },
    { id: 'd', type: 'categorie' as const, nom: 'Annexes' },
    { id: 'm', type: 'fichier' as const, nom: 'lettre.pdf' },
  ];
  assert.deepEqual(orderedFiles(items).map(f => f.id), ['m', 'a']);
  assert.deepEqual(orderedFiles(undefined), []);
});

test('valeurs des champs lisibles', () => {
  assert.equal(formatFieldValue(''), '');
  assert.equal(formatFieldValue(null), '');
  assert.equal(formatFieldValue('<p>Demande&nbsp;de <b>budget</b></p>'), 'Demande de budget');
  assert.equal(formatFieldValue(['A', '', 'B']), 'A, B');
  assert.equal(formatFieldValue(true), 'Oui');
  assert.equal(formatFieldValue({ label: 'Direction générale' }), 'Direction générale');
  assert.match(formatFieldValue('2026-03-04', 'date'), /04 mars 2026/);
  assert.equal(formatFieldValue('pas une date', 'date'), 'pas une date');
  assert.equal(stripHtml('a<br/>b'), 'a b');
});

test('tailles et statuts', () => {
  assert.equal(formatBytes(0), '');
  assert.equal(formatBytes(512), '512 o');
  assert.equal(formatBytes(2048), '2 Ko');
  assert.equal(formatBytes(3.5 * 1024 * 1024), '3,5 Mo');
  assert.equal(workflowStatusLabel('EN_COURS'), 'En cours');
  assert.equal(workflowStatusLabel('AUTRE'), 'AUTRE');
});

test('contenu encodé, dates sans heure et curseur', () => {
  assert.equal(formatFieldValue('&lt;p&gt;test&lt;/p&gt;', 'textarea'), 'test');
  assert.equal(formatFieldValue('&amp;lt;b&amp;gt;gras&amp;lt;/b&amp;gt; &amp; fin'), 'gras & fin');
  assert.equal(formatFieldValue('07/12/2026 00:00', 'datetime'), '07 déc. 2026');
  assert.equal(formatFieldValue(new Date(Date.UTC(2026, 11, 7)), 'datetime'), '07 déc. 2026');
  assert.match(formatFieldValue('07/12/2026 14:30', 'datetime'), /07 déc\. 2026.*14:30/);
  assert.equal(formatFieldValue(3, 'slider'), '3 / 5');
});
