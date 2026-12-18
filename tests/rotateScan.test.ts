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
