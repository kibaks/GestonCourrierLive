/** Outils purs pour l'aperçu rapide d'un courrier (fichier joint, champs, circuit). */

export type PreviewKind = 'pdf' | 'image' | 'text' | 'other';

type FileLike = { type: 'categorie' | 'fichier'; nom: string; extension?: string; estAccuseReception?: boolean };

const IMAGE = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg'];
const TEXT = ['txt', 'csv', 'json', 'md', 'xml', 'log'];
const MIME: Record<string, string> = {
  pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif',
  webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml', txt: 'text/plain', csv: 'text/csv',
  json: 'application/json', md: 'text/markdown', xml: 'text/xml', log: 'text/plain',
};

export function fileExtension(file: { nom: string; extension?: string }): string {
  const fromField = (file.extension || '').replace(/^\./, '').trim().toLowerCase();
  if (fromField) return fromField;
  const dot = file.nom.lastIndexOf('.');
  return dot > 0 ? file.nom.slice(dot + 1).toLowerCase() : '';
}

export function previewKind(extension: string): PreviewKind {
  if (extension === 'pdf') return 'pdf';
  if (IMAGE.includes(extension)) return 'image';
  if (TEXT.includes(extension)) return 'text';
  return 'other';
}

/** Type MIME attendu : le serveur renvoie parfois application/octet-stream, que le navigateur refuse d'afficher. */
export function mimeForExtension(extension: string): string {
  return MIME[extension] || 'application/octet-stream';
}

/** Fichiers seuls, le document principal d'abord (un accusé de réception passe après). */
export function orderedFiles<T extends FileLike>(items: T[] | undefined): T[] {
  const files = (items || []).filter(item => item.type === 'fichier');
  return [...files.filter(f => !f.estAccuseReception), ...files.filter(f => f.estAccuseReception)];
}

export function formatBytes(size?: number): string {
  if (!size || size <= 0) return '';
  if (size < 1024) return `${size} o`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} Ko`;
  return `${(size / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`;
}

export function stripHtml(value: string): string {
  return value.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;

export function formatDate(value: unknown, withTime = false): string {
  if (value === null || value === undefined || value === '') return '';
  const date = value instanceof Date ? value : new Date(value as string | number);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('fr-FR', withTime
    ? { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }
    : { day: '2-digit', month: 'short', year: 'numeric' });
}

/** Valeur lisible d'un champ du formulaire ; chaîne vide quand le champ n'est pas renseigné. */
export function formatFieldValue(value: unknown, fieldType?: string): string {
  if (value === null || value === undefined || value === '') return '';
  if (Array.isArray(value)) return value.map(v => formatFieldValue(v)).filter(Boolean).join(', ');
  if (value instanceof Date) return formatDate(value, fieldType === 'datetime');
  if (typeof value === 'boolean') return value ? 'Oui' : 'Non';
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const label = record.label ?? record.nom ?? record.name ?? record.value;
    return label === undefined ? '' : formatFieldValue(label);
  }
  if (fieldType === 'date' || fieldType === 'datetime' || (typeof value === 'string' && ISO_DATE.test(value))) {
    const formatted = formatDate(value, fieldType === 'datetime' || (typeof value === 'string' && value.includes('T')));
    if (formatted) return formatted;
  }
  return stripHtml(String(value));
}

export const workflowStatusLabels: Record<string, string> = {
  EN_ATTENTE: 'En attente', EN_COURS: 'En cours', TERMINE: 'Terminé', REJETE: 'Rejeté',
};

export function workflowStatusLabel(status: string): string {
  return workflowStatusLabels[status] || status;
}
