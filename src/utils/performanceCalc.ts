/**
 * Suivi de la performance des employés, calculé à partir des tâches qui leur sont assignées
 * (étapes du circuit des courriers, GET /api/workflow-etapes) et des réponses qu'ils y apportent.
 * Lecture seule : aucune écriture vers l'API.
 */

export type TaskStatus = 'EN_ATTENTE' | 'EN_COURS' | 'TERMINE' | 'REJETE';

export interface PerfTask {
  id: string;
  courrierId: string;
  courrierRef?: string;
  courrierObjet?: string;
  etape: string;
  assigneA: string;
  statut: TaskStatus;
  /** Début de la tâche : date de début, sinon date de création. */
  workingMs?: number;
  start: Date | null;
  dateFin: Date | null;
  dureeEstimee?: number;
  /** Première réponse de la personne assignée (ou date de fin à défaut). */
  answeredAt: Date | null;
  responsesCount: number;
  lastDecision?: string;
  answered: boolean;
  late: boolean;
  rejected: boolean;
}

export interface PersonPerf {
  userId: string;
  assigned: number;
  answered: number;
  pending: number;
  late: number;
  rejected: number;
  done: number;
  /** Réponses ÷ tâches assignées × 100 (null sans tâche). */
  responseRate: number | null;
  /** Délai médian entre l'assignation et la première réponse, en heures. */
  medianResponseHours: number | null;
  lastActivity: Date | null;
}

export interface MonthPoint {
  key: string; // AAAA-MM
  label: string; // « janv. 26 »
  assigned: number;
  answered: number;
  responseRate: number | null;
  medianResponseHours: number | null;
}

const str = (v: unknown) => (v == null ? '' : String(v));
const date = (v: unknown): Date | null => {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d;
};
const pick = (o: Record<string, unknown>, ...keys: string[]) => {
  for (const k of keys) if (o[k] != null && o[k] !== '') return o[k];
  return undefined;
};

export function parseTask(raw: Record<string, unknown>, now = Date.now()): PerfTask | null {
  if (raw.estCondition === true || raw.est_condition === true) return null;
  const assigneA = str(pick(raw, 'assigneA', 'assigne_a'));
  if (!assigneA) return null;
  const statut = (str(raw.statut).toUpperCase() || 'EN_ATTENTE') as TaskStatus;
  const start = date(pick(raw, 'dateDebut', 'date_debut')) ?? date(pick(raw, 'createdAt', 'created_at'));
  const dateFin = date(pick(raw, 'dateFin', 'date_fin'));
  // L'API peut renvoyer responses à null, ou des entrées nulles dans le tableau : on les ignore.
  const responses = (Array.isArray(raw.responses) ? raw.responses : []).filter(
    (r): r is Record<string, unknown> => r !== null && typeof r === 'object',
  );
  const own = responses
    .filter((r) => str(pick(r, 'auteurId', 'auteur_id')) === assigneA)
    .map((r) => ({ at: date(pick(r, 'createdAt', 'created_at')), decision: str(r.decision) || undefined }))
    .filter((r): r is { at: Date; decision: string | undefined } => !!r.at)
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  const answeredAt = own[0]?.at ?? (statut === 'TERMINE' || statut === 'REJETE' ? dateFin : null);
  const answered = own.length > 0 || statut === 'TERMINE';
  const dureeEstimee = Number(pick(raw, 'dureeEstimee', 'duree_estimee')) || undefined;
  const working=raw.working as {isLate?:boolean;elapsed?:number}|undefined;
  const late = typeof working?.isLate==='boolean'?working.isLate:!answered && statut !== 'REJETE' && !!start && !!dureeEstimee && start.getTime() + dureeEstimee * 3_600_000 < now;
  const courrier = (raw.courrier && typeof raw.courrier === 'object' ? raw.courrier : {}) as Record<string, unknown>;
  return {
    id: str(raw.id),
    courrierId: str(pick(raw, 'courrierId', 'courrier_id')),
    courrierRef: str(pick(raw, 'courrierReference', 'reference') ?? pick(courrier, 'reference', 'numero')) || undefined,
    courrierObjet: str(pick(raw, 'courrierObjet', 'objet') ?? pick(courrier, 'objet')) || undefined,
    etape: str(raw.etape) || 'Tâche',
    assigneA,
    statut,
    start,
    workingMs:working?.elapsed,
    dateFin,
    dureeEstimee,
    answeredAt,
    responsesCount: own.length,
    lastDecision: own[own.length - 1]?.decision,
    answered,
    late,
    rejected: statut === 'REJETE',
  };
}

const median = (values: number[]) => {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const delayHours = (t: PerfTask) =>
  t.answeredAt && t.workingMs!=null ? t.workingMs/3600000 : t.answeredAt && t.start ? Math.max(0, (t.answeredAt.getTime() - t.start.getTime()) / 3_600_000) : null;

export function summarize(tasks: PerfTask[], userId = ''): PersonPerf {
  const assigned = tasks.length;
  const answered = tasks.filter((t) => t.answered).length;
  const delays = tasks.map(delayHours).filter((h): h is number => h != null);
  const last = tasks.reduce<Date | null>((acc, t) => {
    const d = t.answeredAt ?? t.start;
    return d && (!acc || d > acc) ? d : acc;
  }, null);
  return {
    userId,
    assigned,
    answered,
    pending: tasks.filter((t) => !t.answered && !t.rejected).length,
    late: tasks.filter((t) => t.late).length,
    rejected: tasks.filter((t) => t.rejected).length,
    done: tasks.filter((t) => t.statut === 'TERMINE').length,
    responseRate: assigned ? Math.round((answered / assigned) * 100) : null,
    medianResponseHours: median(delays),
    lastActivity: last,
  };
}

export function byPerson(tasks: PerfTask[]): Map<string, PersonPerf> {
  const groups = new Map<string, PerfTask[]>();
  tasks.forEach((t) => groups.set(t.assigneA, [...(groups.get(t.assigneA) || []), t]));
  return new Map([...groups].map(([id, list]) => [id, summarize(list, id)]));
}

const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

/** Série mensuelle sur les `months` derniers mois (mois courant inclus). */
export function monthly(tasks: PerfTask[], months: number, now = new Date()): MonthPoint[] {
  const fmt = new Intl.DateTimeFormat('fr-FR', { month: 'short', year: '2-digit' });
  const points: MonthPoint[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = monthKey(d);
    const received = tasks.filter((t) => t.start && monthKey(t.start) === key);
    const answeredIn = tasks.filter((t) => t.answeredAt && monthKey(t.answeredAt) === key);
    const answeredOfReceived = received.filter((t) => t.answered).length;
    points.push({
      key,
      label: fmt.format(d),
      assigned: received.length,
      answered: answeredIn.length,
      responseRate: received.length ? Math.round((answeredOfReceived / received.length) * 100) : null,
      medianResponseHours: median(answeredIn.map(delayHours).filter((h): h is number => h != null)),
    });
  }
  return points;
}

/** Tâches dont le début tombe dans les `months` derniers mois, et la période précédente de même durée. */
export function splitPeriods(tasks: PerfTask[], months: number, now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth() - (months - 1), 1).getTime();
  const prevStart = new Date(now.getFullYear(), now.getMonth() - (2 * months - 1), 1).getTime();
  const current = tasks.filter((t) => t.start && t.start.getTime() >= start);
  const previous = tasks.filter((t) => t.start && t.start.getTime() >= prevStart && t.start.getTime() < start);
  return { current, previous };
}

export interface PersonTrend {
  /** Taux de réponse sur la période en cours (null sans tâche). */
  current: number | null;
  /** Taux de réponse sur la période précédente de même durée. */
  previous: number | null;
  /** Écart en points (null si l'une des deux périodes est vide). */
  delta: number | null;
  currentCount: number;
}

/** Évolution du taux de réponse de chaque employé : période en cours vs période précédente. */
export function trendByPerson(tasks: PerfTask[], months: number, now = new Date()): Map<string, PersonTrend> {
  const { current, previous } = splitPeriods(tasks, months, now);
  const cur = byPerson(current);
  const prev = byPerson(previous);
  const ids = new Set([...cur.keys(), ...prev.keys()]);
  return new Map([...ids].map((id) => {
    const c = cur.get(id)?.responseRate ?? null;
    const p = prev.get(id)?.responseRate ?? null;
    return [id, { current: c, previous: p, delta: c != null && p != null ? c - p : null, currentCount: cur.get(id)?.assigned ?? 0 }];
  }));
}

export function formatDelay(hours: number | null): string {
  if (hours == null) return '—';
  if (hours < 1) return '< 1 h';
  if (hours < 48) return `${Math.round(hours)} h`;
  return `${Math.round(hours / 24)} j`;
}

export type PerfLevel = 'bon' | 'moyen' | 'faible' | 'aucun';

export interface PerfBreakdown {
  level: PerfLevel;
  label: string;
  /** Parts en % (somme = 100) : répondues, en attente dans les délais, en retard, rejetées. */
  segments: { answered: number; pending: number; late: number; rejected: number };
}

/**
 * Résumé du niveau de performance d'un employé, à partir de son taux de réponse :
 * ≥ 80 % « Bon », 50–79 % « Moyen », < 50 % « À suivre ». La barre se découpe en
 * tâches répondues, en attente (dans les délais), en retard et rejetées.
 */
export function perfBreakdown(p: Pick<PersonPerf, 'assigned' | 'answered' | 'pending' | 'late' | 'rejected' | 'responseRate'> | undefined): PerfBreakdown {
  if (!p || p.assigned === 0 || p.responseRate == null) {
    return { level: 'aucun', label: 'Aucune tâche', segments: { answered: 0, pending: 0, late: 0, rejected: 0 } };
  }
  const pct = (n: number) => (n / p.assigned) * 100;
  const late = Math.min(p.late, p.pending);
  const segments = {
    answered: pct(p.answered),
    pending: pct(Math.max(0, p.pending - late)),
    late: pct(late),
    rejected: pct(Math.max(0, p.rejected)),
  };
  const r = p.responseRate;
  const level: PerfLevel = r >= 80 ? 'bon' : r >= 50 ? 'moyen' : 'faible';
  return { level, label: level === 'bon' ? 'Bon' : level === 'moyen' ? 'Moyen' : 'À suivre', segments };
}

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  EN_ATTENTE: 'En attente',
  EN_COURS: 'En cours',
  TERMINE: 'Terminée',
  REJETE: 'Rejetée',
};
