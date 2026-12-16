/** Cycle de vie d'un courrier : étapes métier, procédure paramétrée applicable et échéances. */

export type StageState = 'done' | 'current' | 'upcoming';
export type StageCode = 'ENREGISTRE' | 'ASSIGNE' | 'EN_TRAITEMENT' | 'TRAITE' | 'ARCHIVE';

export const LIFECYCLE_STAGES: { code: StageCode; label: string; hint: string }[] = [
  { code: 'ENREGISTRE', label: 'Enregistré', hint: 'Reçu et enregistré, en attente d’orientation' },
  { code: 'ASSIGNE', label: 'Orienté', hint: 'Orienté vers l’unité compétente' },
  { code: 'EN_TRAITEMENT', label: 'En traitement', hint: 'Instruction et exécution en cours' },
  { code: 'TRAITE', label: 'Terminé', hint: 'Suite donnée au courrier' },
  { code: 'ARCHIVE', label: 'Archivé', hint: 'Classé aux archives' },
];

const GROUP: Record<string, StageCode> = {
  ENREGISTRE: 'ENREGISTRE', EN_ATTENTE_DG: 'ENREGISTRE',
  ASSIGNE: 'ASSIGNE', ORIENTE_DG: 'ASSIGNE', ORIENTE_DIRECTEUR: 'ASSIGNE',
  EN_TRAITEMENT: 'EN_TRAITEMENT', TRAITE: 'TRAITE', ARCHIVE: 'ARCHIVE',
};

export function stageIndex(statut: string): number {
  const code = GROUP[statut] ?? 'ENREGISTRE';
  return LIFECYCLE_STAGES.findIndex(stage => stage.code === code);
}

/** Étapes avec leur état ; un courrier archivé a terminé tout son cycle. */
export function lifecycleStages(statut: string): { code: StageCode; label: string; hint: string; state: StageState }[] {
  const current = stageIndex(statut);
  const last = LIFECYCLE_STAGES.length - 1;
  return LIFECYCLE_STAGES.map((stage, index) => ({
    ...stage,
    state: index < current || (current === last && index === last) ? 'done' : index === current ? 'current' : 'upcoming',
  }));
}

export type Urgency = 'BASSE' | 'NORMALE' | 'HAUTE' | 'URGENTE';
export type ProcedurePhase = { code: string; label?: string | null; hours: number; hoursByUrgency?: Partial<Record<Urgency, number>> };
export type ProcedureConfig = { id: string; nom: string; actif: boolean; ordre: number; type: string; sens: string; direction: string | null; phases: ProcedurePhase[]; targetEntityId?: string | null; targetFromCourrier?: boolean; agentId?: string | null };

export const PHASE_LABELS: Record<string, string> = {
  SECRETARIAT: 'Contrôle du secrétariat', ORIENTATION: 'Orientation du DG', INSTRUCTION: 'Instruction hiérarchique',
  EXECUTION: 'Exécution par l’agent', VALIDATION: 'Validation', CLOTURE: 'Clôture et classement',
};

/** Étape du cycle pendant laquelle chaque phase se déroule. */
const PHASE_STAGE: Record<string, number> = { SECRETARIAT: 0, ORIENTATION: 0, INSTRUCTION: 1, EXECUTION: 2, VALIDATION: 2, CLOTURE: 3 };

/** Lit la réponse de /api/parametres/procedures, quel que soit le format du serveur ; [] si illisible. */
export function parseProcedures(data: unknown): ProcedureConfig[] {
  const list = Array.isArray(data) ? data : (data && typeof data === 'object' && Array.isArray((data as { procedures?: unknown }).procedures)) ? (data as { procedures: unknown[] }).procedures : [];
  return list.filter((p): p is ProcedureConfig => !!p && typeof p === 'object' && typeof (p as ProcedureConfig).nom === 'string' && Array.isArray((p as ProcedureConfig).phases));
}

/** Première procédure active (par ordre) dont les conditions type, sens et direction correspondent au courrier. */
export function matchProcedure(procedures: ProcedureConfig[], courrier: { type: string; sens: string; direction?: string | null }): ProcedureConfig | null {
  const norm = (v?: string | null) => (v || '').trim().toLowerCase();
  return [...procedures]
    .filter(p => p.actif)
    .sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0))
    .find(p => (p.type === 'TOUS' || p.type === courrier.type)
      && (p.sens === 'TOUS' || p.sens === courrier.sens)
      && (!p.direction || norm(p.direction) === norm(courrier.direction))) ?? null;
}

export type PlannedPhase = { code: string; label: string; hours: number; deadline: Date; state: StageState };
export type ProcedurePlan = { phases: PlannedPhase[]; totalHours: number; dueAt: Date; late: boolean };

/** Parcours prévu : délai de chaque phase selon l'urgence, échéances cumulées depuis l'enregistrement, état déduit du statut. */
export function procedurePlan(procedure: ProcedureConfig, urgency: Urgency, startAt: Date, statut: string, now = new Date()): ProcedurePlan {
  const current = stageIndex(statut);
  let elapsed = 0;
  let currentGiven = false;
  const phases = procedure.phases.map(phase => {
    const hours = Number(phase.hoursByUrgency?.[urgency] ?? phase.hours) || 0;
    elapsed += hours;
    const at = PHASE_STAGE[phase.code] ?? 2;
    let state: StageState = at < current ? 'done' : 'upcoming';
    if (at === current && !currentGiven && current < 4) { state = 'current'; currentGiven = true; }
    if (current >= 4) state = 'done';
    return { code: phase.code, label: phase.label?.trim() || PHASE_LABELS[phase.code] || phase.code, hours, deadline: new Date(startAt.getTime() + elapsed * 3_600_000), state };
  });
  const dueAt = new Date(startAt.getTime() + elapsed * 3_600_000);
  return { phases, totalHours: elapsed, dueAt, late: current < 3 && now.getTime() > dueAt.getTime() };
}

export function hoursLabel(hours: number): string {
  if (hours < 1) return `${Math.round(hours * 60)} min`;
  if (hours < 48) return `${Number.isInteger(hours) ? hours : hours.toFixed(1).replace('.', ',')} h`;
  const days = hours / 24;
  return `${Number.isInteger(days) ? days : days.toFixed(1).replace('.', ',')} j`;
}

/** Durée écoulée lisible : « 3 j », « 5 h », « 20 min ». */
export function elapsedLabel(fromMs: number, toMs: number): string {
  const minutes = Math.max(0, Math.round((toMs - fromMs) / 60000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} h`;
  return `${Math.round(hours / 24)} j`;
}

/** Acteurs connus du courrier ; chaque nom est facultatif. */
export type LifecycleActors = { secretariat?: string; dg?: string; unit?: string; agent?: string; orientedBy?: string };
export type ProcedureDirectory = { entities: { id: string; nom: string }[]; agents: { id: string; name?: string; nom?: string }[] };

/** Liste des unités et agents renvoyée avec les procédures (vide si absente). */
export function parseDirectory(data: unknown): ProcedureDirectory {
  const value = data && typeof data === 'object' && !Array.isArray(data) ? data as Partial<ProcedureDirectory> : {};
  return { entities: Array.isArray(value.entities) ? value.entities : [], agents: Array.isArray(value.agents) ? value.agents : [] };
}

/** Dernier segment d'un chemin d'unité : « DG > DAF > Service X » → « Service X ». */
export function unitName(path?: string | null): string | undefined {
  const parts = (path || '').split(/\s*(?:>|›|\/|→)\s*/).map(part => part.trim()).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : undefined;
}

/** Acteur de chaque étape du cycle de vie. */
export function stageActor(code: StageCode, actors: LifecycleActors): string | undefined {
  switch (code) {
    case 'ENREGISTRE': return actors.secretariat;
    case 'ASSIGNE': return actors.unit ? (actors.orientedBy ? `${actors.unit} · par ${actors.orientedBy}` : actors.unit) : actors.orientedBy;
    case 'EN_TRAITEMENT': return actors.agent || actors.unit;
    case 'TRAITE': return actors.agent || actors.unit;
    case 'ARCHIVE': return actors.secretariat ? `Secrétariat · ${actors.secretariat}` : undefined;
  }
}

/** Acteur d'une phase de procédure : unité et agent paramétrés, sinon ceux du courrier. */
export function phaseActor(code: string, procedure: { targetEntityId?: string | null; targetFromCourrier?: boolean; agentId?: string | null }, directory: ProcedureDirectory, actors: LifecycleActors): string | undefined {
  const configuredUnit = !procedure.targetFromCourrier && procedure.targetEntityId ? directory.entities.find(e => e.id === procedure.targetEntityId)?.nom : undefined;
  const unit = configuredUnit || actors.unit;
  const configuredAgent = procedure.agentId ? directory.agents.find(a => a.id === procedure.agentId) : undefined;
  const agent = configuredAgent?.name || configuredAgent?.nom || actors.agent;
  switch (code) {
    case 'SECRETARIAT': case 'CLOTURE': return actors.secretariat ? `Secrétariat · ${actors.secretariat}` : 'Secrétariat';
    case 'ORIENTATION': return actors.dg ? `DG · ${actors.dg}` : 'Directeur général';
    case 'INSTRUCTION': case 'VALIDATION': return unit;
    case 'EXECUTION': return agent || unit;
    default: return unit;
  }
}

/** Procédure par défaut ARMP : s'applique à tout courrier qu'aucune procédure plus précise ne couvre. */
export const DEFAULT_PROCEDURE_ID = 'procedure-par-defaut-armp';
export const DEFAULT_PROCEDURE_PHASES: { code: string; hours: number }[] = [
  { code: 'SECRETARIAT', hours: 4 },
  { code: 'ORIENTATION', hours: 24 },
  { code: 'INSTRUCTION', hours: 48 },
  { code: 'EXECUTION', hours: 72 },
  { code: 'VALIDATION', hours: 24 },
  { code: 'CLOTURE', hours: 8 },
];

/** Délais par urgence : basse ×2, normale ×1, haute ×½, urgente ×¼ (bornés à 15 min – 1 an). */
export function urgencyBudgets(hours: number): Record<Urgency, number> {
  const bounded = (h: number) => Math.max(0.25, Math.min(8760, h));
  return { BASSE: bounded(hours * 2), NORMALE: bounded(hours), HAUTE: bounded(hours / 2), URGENTE: bounded(hours / 4) };
}

export function defaultProcedure(ordre = 999): ProcedureConfig {
  return {
    id: DEFAULT_PROCEDURE_ID, nom: 'Procédure par défaut ARMP', actif: true, ordre,
    type: 'TOUS', sens: 'TOUS', direction: null, targetEntityId: '', targetFromCourrier: true, agentId: null,
    phases: DEFAULT_PROCEDURE_PHASES.map(phase => ({ code: phase.code, label: '', hours: phase.hours, hoursByUrgency: urgencyBudgets(phase.hours) })),
  };
}

/** Une procédure « par défaut » couvre tous les types, tous les sens et toutes les directions. */
export function isCatchAll(p: { type: string; sens: string; direction: string | null }): boolean {
  return p.type === 'TOUS' && p.sens === 'TOUS' && !p.direction;
}

/** Réponse de /api/parametres/procedures ramenée au format attendu, même si le serveur renvoie une simple liste. */
export function normalizeProcedureSettings<T>(data: unknown): { version: string | null; procedures: T[]; entities: { id: string; nom: string; type: string; parent_id: string | null }[]; agents: { id: string; name: string; entite_id: string }[] } {
  if (Array.isArray(data)) return { version: null, procedures: data as T[], entities: [], agents: [] };
  const value = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  return {
    version: typeof value.version === 'string' ? value.version : null,
    procedures: Array.isArray(value.procedures) ? value.procedures as T[] : [],
    entities: Array.isArray(value.entities) ? value.entities as never[] : [],
    agents: Array.isArray(value.agents) ? value.agents as never[] : [],
  };
}
