import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, degrees } from 'pdf-lib';
import { nextRotation, rotatePdfBytes } from '../src/utils/rotateScan.ts';

test('quart de tour horaire : 0 → 90 → 180 → 270 → 0', () => {
  assert.deepEqual([0, 90, 180, 270].map(r => nextRotation(r)), [90, 180, 270, 0]);
  assert.equal(nextRotation(-90), 0);
});

test('PDF numérisé : toutes les pages tournées d’un quart de tour, contenu conservé', async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage([595, 842]);
  pdf.addPage([595, 842]).setRotation(degrees(270));
  const rotated = await PDFDocument.load(await rotatePdfBytes(await pdf.save()));
  assert.equal(rotated.getPageCount(), 2);
  assert.deepEqual(rotated.getPages().map(p => p.getRotation().angle), [90, 0]);
  assert.deepEqual(rotated.getPage(0).getSize(), { width: 595, height: 842 });
});

test('page verticale conservée : document couché redressé et posé sur une feuille A4 portrait', async () => {
  const { rotatePdfToPortrait } = await import('../src/utils/rotateScan.ts');
  const pdf = await PDFDocument.create();
  pdf.addPage([595, 842]).drawRectangle({ x: 10, y: 10, width: 50, height: 20 }); // portrait, contenu couché
  pdf.addPage([842, 595]).drawRectangle({ x: 10, y: 10, width: 50, height: 20 }); // paysage
  const out = await PDFDocument.load(await rotatePdfToPortrait(await pdf.save(), 90));
  assert.equal(out.getPageCount(), 2);
  for (const page of out.getPages()) {
    const { width, height } = page.getSize();
    assert.ok(height > width, 'chaque page doit rester verticale');
    assert.equal(page.getRotation().angle, 0);
  }
});

test('page sans contenu : rotation simple, sans erreur', async () => {
  const { rotatePdfToPortrait } = await import('../src/utils/rotateScan.ts');
  const pdf = await PDFDocument.create();
  pdf.addPage([595, 842]);
  const out = await PDFDocument.load(await rotatePdfToPortrait(await pdf.save(), 90));
  assert.equal(out.getPage(0).getRotation().angle, 90);
});
