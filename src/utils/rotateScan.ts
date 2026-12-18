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

// Feuille A4 portrait, en points PDF.
const A4: [number, number] = [595.28, 841.89];

/**
 * Tourne chaque page de `turn` degrés (sens horaire) et la pose sur une feuille A4 VERTICALE :
 * le document redressé est mis à l'échelle et centré. Évite qu'un document couché par le
 * scanneur (ex. Canon au bac) s'affiche à l'horizontale une fois remis à l'endroit.
 */
export async function rotatePdfToPortrait(bytes: ArrayBuffer | Uint8Array, turn = 90): Promise<Uint8Array> {
  try {
    return await composePortrait(bytes, turn);
  } catch {
    // Page impossible à reprendre (ex. page vide) : rotation simple, jamais de blocage.
    return rotatePdfBytes(bytes, turn);
  }
}

async function composePortrait(bytes: ArrayBuffer | Uint8Array, turn: number): Promise<Uint8Array> {
  const source = await PDFDocument.load(bytes);
  const out = await PDFDocument.create();
  for (const page of source.getPages()) {
    const total = nextRotation(page.getRotation().angle, turn);
    const embedded = await out.embedPage(page);
    const { width: w, height: h } = embedded;
    const quarter = total % 180 !== 0;
    const shownW = quarter ? h : w;
    const shownH = quarter ? w : h;
    const [W, H] = shownW > shownH ? A4 : [shownW, shownH];
    const sheet = out.addPage([W, H]);
    const scale = Math.min(W / shownW, H / shownH);
    const bx = (W - shownW * scale) / 2;
    const by = (H - shownH * scale) / 2;
    // pdf-lib tourne autour du point (x, y) dans le sens inverse des aiguilles d'une montre :
    // un quart de tour horaire = -90°. Le point d'ancrage est ajusté pour retomber dans la boîte.
    const anchor: Record<number, [number, number]> = {
      0: [bx, by],
      90: [bx, by + w * scale],
      180: [bx + w * scale, by + h * scale],
      270: [bx + h * scale, by],
    };
    const [x, y] = anchor[total];
    sheet.drawPage(embedded, { x, y, xScale: scale, yScale: scale, rotate: degrees(-total) });
  }
  return out.save();
}

/** Pose une image redressée sur une feuille verticale (fond blanc), si elle est couchée. */
async function imageToPortrait(blob: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(blob);
  if (bitmap.width <= bitmap.height) { bitmap.close(); return blob; }
  const width = bitmap.width;
  const height = Math.round(width * (A4[1] / A4[0]));
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) { bitmap.close(); return blob; }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, Math.round((height - bitmap.height) / 2));
  bitmap.close();
  const type = /png/i.test(blob.type) ? 'image/png' : 'image/jpeg';
  return new Promise((resolve, reject) =>
    canvas.toBlob(out => (out ? resolve(out) : reject(new Error('Mise en page verticale impossible.'))), type, 0.92));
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

/**
 * Fichier numérisé tourné d'un quart de tour horaire (même nom, même type).
 * `keepPortrait` : la page reste verticale, le document redressé y est posé à l'échelle.
 */
export async function rotateScannedFile(file: File, turn = 90, { keepPortrait = false } = {}): Promise<File> {
  if (isPdf(file)) {
    const bytes = keepPortrait
      ? await rotatePdfToPortrait(await file.arrayBuffer(), turn)
      : await rotatePdfBytes(await file.arrayBuffer(), turn);
    // Copie dans un ArrayBuffer simple (exigé par le constructeur File).
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    return new File([buffer], file.name, { type: 'application/pdf', lastModified: Date.now() });
  }
  if (/^image\//i.test(file.type) || /\.(jpe?g|png|webp|bmp|gif)$/i.test(file.name)) {
    let blob = await rotateImage(file, turn);
    if (keepPortrait) blob = await imageToPortrait(blob);
    return new File([blob], file.name, { type: blob.type, lastModified: Date.now() });
  }
  throw new Error('Ce type de fichier ne peut pas être pivoté.');
}
