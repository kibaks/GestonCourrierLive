// Rotation d'un fichier numérisé avant de le joindre au courrier : le fichier lui-même est
// tourné (pas seulement son affichage), d'un quart de tour dans le sens des aiguilles d'une montre.
import { PDFDocument, degrees } from 'pdf-lib';

const isPdf = (file: File) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name);

/** Nouvelle rotation d'une page PDF après un quart de tour horaire (0, 90, 180 ou 270). */
export function nextRotation(current: number, turn = 90): number {
  return (((current + turn) % 360) + 360) % 360;
}

/** Tourne toutes les pages d'un PDF d'un quart de tour (rotation enregistrée dans le PDF). */
export async function rotatePdfBytes(bytes: ArrayBuffer | Uint8Array, turn = 90): Promise<Uint8Array> {
  const pdf = await PDFDocument.load(bytes);
  for (const page of pdf.getPages()) page.setRotation(degrees(nextRotation(page.getRotation().angle, turn)));
  return pdf.save();
}

/** Tourne une image (JPEG, PNG…) d'un quart de tour en la redessinant. */
async function rotateImage(file: File, turn: number): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const quarter = turn % 180 !== 0;
  const canvas = document.createElement('canvas');
  canvas.width = quarter ? bitmap.height : bitmap.width;
  canvas.height = quarter ? bitmap.width : bitmap.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Rotation de l’image impossible dans ce navigateur.');
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((turn * Math.PI) / 180);
  ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
  bitmap.close();
  const type = /png/i.test(file.type) ? 'image/png' : 'image/jpeg';
  return new Promise((resolve, reject) =>
    canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('Rotation de l’image impossible.'))), type, 0.92));
}

/** Fichier numérisé tourné d'un quart de tour horaire (même nom, même type). */
export async function rotateScannedFile(file: File, turn = 90): Promise<File> {
  if (isPdf(file)) {
    const bytes = await rotatePdfBytes(await file.arrayBuffer(), turn);
    // Copie dans un ArrayBuffer simple (exigé par le constructeur File).
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    return new File([buffer], file.name, { type: 'application/pdf', lastModified: Date.now() });
  }
  if (/^image\//i.test(file.type) || /\.(jpe?g|png|webp|bmp|gif)$/i.test(file.name)) {
    const blob = await rotateImage(file, turn);
    return new File([blob], file.name, { type: blob.type, lastModified: Date.now() });
  }
  throw new Error('Ce type de fichier ne peut pas être pivoté.');
}
