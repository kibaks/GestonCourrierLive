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

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", nbsp: ' ' };
const decodeEntities = (value: string) => value.replace(/&(amp|lt|gt|quot|apos|#39|nbsp);/g, (_, name: string) => ENTITIES[name]);

/** Texte brut : les balises, même enregistrées encodées (&lt;p&gt;), sont retirées. */
export function stripHtml(value: string): string {
  const decoded = decodeEntities(decodeEntities(value));
  return decoded.replace(/<br\s*\/?>/gi, ' ').replace(/<\/(p|div|li)>/gi, ' ').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;

const FR_DATE = /^(\d{2})\/(\d{2})\/(\d{4})(?:[ T](\d{2}):(\d{2}))?$/;

function toDate(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'string') {
    const fr = FR_DATE.exec(value.trim());
    if (fr) return new Date(Number(fr[3]), Number(fr[2]) - 1, Number(fr[1]), Number(fr[4] || 0), Number(fr[5] || 0));
  }
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Une date saisie sans heure est stockée à minuit (heure locale ou UTC) : on n'affiche pas cette heure-là. */
function isMidnight(date: Date): boolean {
  const local = date.getHours() === 0 && date.getMinutes() === 0;
  const utc = date.getUTCHours() === 0 && date.getUTCMinutes() === 0;
  return date.getSeconds() === 0 && (local || utc);
}

export function formatDate(value: unknown, withTime = false): string {
  if (value === null || value === undefined || value === '') return '';
  const date = toDate(value);
  if (!date) return '';
  if (withTime && isMidnight(date)) withTime = false;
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
  if (fieldType === 'slider' && (typeof value === 'number' || /^\d+$/.test(String(value)))) return `${value} / 5`;
  if (fieldType === 'date' || fieldType === 'datetime' || (typeof value === 'string' && (ISO_DATE.test(value) || FR_DATE.test(value)))) {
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
