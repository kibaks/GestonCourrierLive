import { getAuthToken, getBaseUrl } from './laravelApiService';

/**
 * Suivi de la performance par personne (même source que la page Organigramme) :
 * GET /api/organisation/progress            → synthèse de toutes les personnes du périmètre
 * GET /api/organisation/progress?userId=…    → dossiers d'une personne (paginés)
 * Lecture seule.
 */
export interface PersonProgress {
  userId: string;
  current: number;
  blocked: number;
  late: number;
  done: number;
  assigned: number;
  tasksDone: number;
  tasksTotal: number;
  progress: number | null;
  /** Dossiers traités ou archivés ÷ dossiers confiés × 100. */
  performance: number | null;
  processed: number;
  remaining: number;
}

export interface ProgressSummary {
  generatedAt: string;
  totalCourriers: number;
  blockedCourriers: number;
  lateCourriers: number;
  people: PersonProgress[];
}

export interface PersonDossier {
  userId: string;
  courrierId: string;
  reference: string;
  objet: string;
  progress: number | null;
  actorProgress: number | null;
  actorTasksDone: number;
  actorTasksTotal: number;
  completedSteps: number;
  totalSteps: number;
  state: string;
  step?: string;
  reason: string;
  deadline?: string;
  waitingSince?: string;
  isBlocked: boolean;
  isLate: boolean;
}

export interface PersonDossiers {
  user: { id: string; nom: string; role: string };
  items: PersonDossier[];
  pagination: { page: number; pages: number; total: number };
}

/** Libellés d'état, identiques à ceux de l'organigramme. */
export const DOSSIER_STATE_LABELS: Record<string, string> = {
  BLOQUE: 'Bloqué · correction requise',
  RETARD: 'Échéance dépassée',
  EN_COURS: 'En cours chez cette personne',
  EN_ATTENTE: 'En attente du circuit',
  AFFECTE: 'Affecté · sans circuit',
  TERMINE: 'Courrier terminé',
  ETAPE_TERMINEE: 'Étape terminée',
};

async function request<T>(suffix: string, signal?: AbortSignal): Promise<T> {
  const base = getBaseUrl();
  if (!base) throw new Error("Le suivi des dossiers nécessite l'API.");
  const res = await fetch(`${base}/api/organisation/progress${suffix}`, {
    signal,
    headers: { Accept: 'application/json', Authorization: `Bearer ${getAuthToken() || ''}` },
  });
  if (!res.ok) throw new Error('Le suivi des dossiers est indisponible. Réessayez.');
  return (await res.json()).data as T;
}

export const organisationProgressService = {
  getSummary: (signal?: AbortSignal) => request<ProgressSummary>('', signal),
  getPersonDossiers: (userId: string, page = 1, signal?: AbortSignal) =>
    request<PersonDossiers>(`?userId=${encodeURIComponent(userId)}&page=${page}`, signal),
};
