/**
 * Relance manuelle d’une tâche : la notification est créée côté serveur, qui
 * la diffuse sur chaque canal activé par l’administration (application,
 * e-mail, WhatsApp, SMS) selon les préférences du destinataire.
 */
export interface ReminderTarget {
  assignationId: string;
  courrierId: string;
  assigneA: string;
  reference: string;
  objet?: string;
  dueAt?: Date;
  overdue: boolean;
}

export interface ReminderPayload {
  userId: string;
  type: 'rappel';
  title: string;
  message: string;
  priority: 'high' | 'urgent';
  relatedId: string;
  relatedType: 'assignation';
  actionUrl: string;
}

const clean = (value?: string) => (value ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

export function reminderPayload(target: ReminderTarget): ReminderPayload {
  const objet = clean(target.objet);
  const due = target.dueAt && !Number.isNaN(target.dueAt.getTime())
    ? target.dueAt.toLocaleString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '';
  const parts = [
    objet && objet.toLowerCase() !== 'sans objet' ? `${target.reference} — ${objet}` : target.reference,
    due ? (target.overdue ? `Échéance dépassée depuis le ${due}.` : `Échéance : ${due}.`) : '',
    'Merci de traiter ce courrier dans les meilleurs délais.',
  ].filter(Boolean);
  return {
    userId: target.assigneA,
    type: 'rappel',
    title: `${target.overdue ? 'Relance urgente' : 'Rappel'} — ${target.reference}`,
    message: parts.join('\n'),
    priority: target.overdue ? 'urgent' : 'high',
    relatedId: target.assignationId,
    relatedType: 'assignation',
    actionUrl: `/courriers/${target.courrierId}`,
  };
}

/** Message lisible à partir d’une erreur « API create notification: 403 - {json} ». */
export function reminderError(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  const status = Number(/:\s*(\d{3})\s*-/.exec(text)?.[1]);
  const body = text.slice(text.indexOf('{'));
  let message = '';
  try { message = String(JSON.parse(body)?.message ?? ''); } catch { /* corps non JSON */ }
  if (status === 403) return message || 'Vous n’êtes pas autorisé à relancer ce destinataire.';
  if (status === 422) return message || 'Relance refusée : destinataire inactif ou lien invalide.';
  return message || 'La relance n’a pas pu être envoyée. Réessayez.';
}
