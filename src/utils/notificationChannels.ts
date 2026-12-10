/** Notifications aux acteurs : événements, canaux, préférences et journal des envois. */

export type ChannelKey = 'app' | 'email' | 'sms' | 'whatsapp';
export type ChannelPrefs = Record<ChannelKey, boolean>;
export type Preferences = Record<string, ChannelPrefs>;

/** Types d'événements reconnus par le serveur (clés de notificationPreferences). */
export const NOTIFICATION_EVENTS: { type: string; label: string; hint: string }[] = [
  { type: 'assignation', label: 'Courrier orienté ou confié', hint: 'Un courrier arrive dans votre unité ou vous est affecté' },
  { type: 'workflow', label: 'Étape prête à traiter', hint: 'C’est à vous d’agir dans le circuit de traitement' },
  { type: 'echeance', label: 'Échéance atteinte', hint: 'Le délai de traitement d’une de vos tâches est dépassé' },
  { type: 'rappel', label: 'Rappels', hint: 'Les rappels programmés sur vos courriers' },
  { type: 'courrier', label: 'Courriers et accusés de réception', hint: 'Enregistrement, annotations, accusés disponibles' },
  { type: 'system', label: 'Messages de l’administration', hint: 'Vérifications de compte et informations du service' },
];

export const CHANNELS: { key: ChannelKey; label: string }[] = [
  { key: 'app', label: 'Application' },
  { key: 'email', label: 'E-mail' },
  { key: 'whatsapp', label: 'WhatsApp' },
  { key: 'sms', label: 'SMS' },
];

const EMPTY: ChannelPrefs = { app: true, email: false, sms: false, whatsapp: false };

/** Préférences d'un événement : la sienne, sinon celle par défaut, sinon application seule. */
export function eventPrefs(prefs: Preferences | undefined, type: string): ChannelPrefs {
  return { ...EMPTY, ...(prefs?.default || {}), ...(prefs?.[type] || {}), app: true };
}

/** Change un canal pour un événement ; tous les événements reçoivent une entrée explicite. */
export function setEventChannel(prefs: Preferences | undefined, type: string, channel: ChannelKey, value: boolean): Preferences {
  const next: Preferences = { ...(prefs || {}) };
  for (const event of NOTIFICATION_EVENTS) next[event.type] = eventPrefs(prefs, event.type);
  next[type] = { ...next[type], [channel]: channel === 'app' ? true : value };
  return next;
}

/** Change un canal pour tous les événements, et pour les futurs (défaut). */
export function setChannelForAll(prefs: Preferences | undefined, channel: ChannelKey, value: boolean): Preferences {
  const next: Preferences = { ...(prefs || {}) };
  const v = channel === 'app' ? true : value;
  for (const event of NOTIFICATION_EVENTS) next[event.type] = { ...eventPrefs(prefs, event.type), [channel]: v };
  next.default = { ...EMPTY, ...(prefs?.default || {}), [channel]: v, app: true };
  return next;
}

/** État d'une colonne : tout coché, rien, ou mixte. */
export function columnState(prefs: Preferences | undefined, channel: ChannelKey): 'all' | 'none' | 'some' {
  const values = NOTIFICATION_EVENTS.map(event => eventPrefs(prefs, event.type)[channel]);
  return values.every(Boolean) ? 'all' : values.some(Boolean) ? 'some' : 'none';
}

/** Événement d'un envoi du journal, déduit de son titre. */
export function deliveryEvent(title?: string | null): string {
  const t = (title || '').toLowerCase();
  if (/orient|affect|assign/.test(t)) return 'Courrier orienté';
  if (/étape|etape|tâche|tache/.test(t)) return 'Étape prête';
  if (/échéance|echeance|retard/.test(t)) return 'Échéance';
  if (/rappel/.test(t)) return 'Rappel';
  if (/annotation/.test(t)) return 'Annotation';
  if (/accusé|accuse/.test(t)) return 'Accusé de réception';
  if (/vérification|verification/.test(t)) return 'Vérification';
  return 'Autre';
}

export const DELIVERY_STATUS: Record<string, { label: string; tone: 'ok' | 'muted' | 'warn' | 'bad' }> = {
  sent: { label: 'Transmis', tone: 'ok' },
  queued: { label: 'En attente', tone: 'warn' },
  sending: { label: 'En cours', tone: 'warn' },
  skipped: { label: 'Non envoyé', tone: 'muted' },
  failed: { label: 'Échec', tone: 'bad' },
};

export type Delivery = { id: string; channel: string; status: string; title?: string; error?: string; created_at: string };

/** Compte des envois par canal et par état. */
export function summarizeDeliveries(rows: Delivery[]): Record<string, { total: number; sent: number; skipped: number; failed: number }> {
  const out: Record<string, { total: number; sent: number; skipped: number; failed: number }> = {};
  for (const row of rows) {
    const s = out[row.channel] ||= { total: 0, sent: 0, skipped: 0, failed: 0 };
    s.total++;
    if (row.status === 'sent') s.sent++;
    else if (row.status === 'skipped') s.skipped++;
    else if (row.status === 'failed') s.failed++;
  }
  return out;
}

/** État d'un canal de l'organisation, à partir des réglages de messagerie. */
export type ChannelStatus = { label: string; tone: 'ok' | 'warn' | 'off'; detail: string };
export function channelStatus(channel: 'email' | 'whatsapp' | 'sms', settings: {
  mail?: { enabled?: boolean; hasSecret?: boolean; hasGoogleRefreshToken?: boolean; provider?: string; fromAddress?: string };
  sms?: { enabled?: boolean; hasSecret?: boolean; mode?: string; from?: string };
  whatsapp?: { enabled?: boolean; hasSecret?: boolean; provider?: string; phoneNumberId?: string; templateName?: string; contentSid?: string; from?: string };
}): ChannelStatus {
  if (channel === 'email') {
    const m = settings.mail || {};
    const credentials = m.provider === 'gmail' ? m.hasGoogleRefreshToken : m.hasSecret;
    if (!m.enabled) return { label: 'Désactivé', tone: 'off', detail: 'Les e-mails ne partent pas.' };
    if (!credentials || !m.fromAddress) return { label: 'Incomplet', tone: 'warn', detail: 'Identifiants ou adresse d’expédition manquants.' };
    return { label: 'Actif', tone: 'ok', detail: `Envoi depuis ${m.fromAddress}` };
  }
  if (channel === 'sms') {
    const s = settings.sms || {};
    if (!s.enabled) return { label: 'Désactivé', tone: 'off', detail: 'Ni SMS ni vérification des numéros.' };
    if (s.mode === 'test') return { label: 'Mode test', tone: 'warn', detail: 'Aucun envoi réel avec des identifiants de test.' };
    if (!s.hasSecret || !s.from) return { label: 'Incomplet', tone: 'warn', detail: 'Jeton ou numéro expéditeur manquant.' };
    return { label: 'Actif', tone: 'ok', detail: `Expéditeur ${s.from}` };
  }
  const w = settings.whatsapp || {};
  if (!w.enabled) return { label: 'Désactivé', tone: 'off', detail: 'Les notifications WhatsApp ne partent pas.' };
  const ready = w.provider === 'meta' ? w.hasSecret && w.phoneNumberId && w.templateName : w.from && w.contentSid;
  if (!ready) return { label: 'Incomplet', tone: 'warn', detail: w.provider === 'meta' ? 'Jeton, Phone Number ID ou modèle manquant.' : 'Expéditeur ou modèle manquant.' };
  return { label: 'Actif', tone: 'ok', detail: w.provider === 'meta' ? `Meta · modèle ${w.templateName}` : 'Twilio' };
}
