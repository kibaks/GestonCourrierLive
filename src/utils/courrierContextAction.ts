// Action principale de l'aperçu d'un courrier, selon la règle de gestion :
// un courrier enregistré s'oriente ; un courrier déjà orienté se visualise et s'annote.
export type ContextActionKind = 'orienter' | 'annoter';
export interface ContextAction { kind: ContextActionKind; label: string; title: string; href: string }
export interface OrientationOptions { initialOrientation?: boolean; targets: { id: string }[] }

/** Statut d'un courrier enregistré, en attente de sa première orientation. */
export const AWAITING_ORIENTATION = 'ENREGISTRE';
// Visualiser / annoter un courrier orienté : DG, directeurs, chefs de division et chefs de service
// (chacun dans son périmètre d'accès).
const ANNOTATORS = new Set(['DIRECTEUR_GENERAL', 'DIRECTEUR', 'CHEF_DIVISION', 'CHEF_SERVICE']);

/** Faut-il demander au serveur les destinataires possibles ? Seulement pour un courrier enregistré. */
export const needsOrientationOptions = (statut?: string | null) => (statut ?? '').toUpperCase() === AWAITING_ORIENTATION;

export function courrierContextAction(courrierId: string, input: { statut?: string | null; orientation?: OrientationOptions | null; hasDocument: boolean; role?: string | null }): ContextAction | null {
  const base = `/courriers/${encodeURIComponent(courrierId)}`;
  // Courrier enregistré : l'orienter, si le serveur propose des destinataires à cet utilisateur (droit d'orienter).
  if (needsOrientationOptions(input.statut)) {
    return input.orientation?.targets?.length
      ? { kind: 'orienter', label: 'Orienter', title: 'Orienter le courrier vers son destinataire', href: `${base}?vue=orienter` }
      : null;
  }
  // Courrier déjà orienté : visualiser / annoter, réservé aux responsables (DG, directeurs, chefs).
  if (!ANNOTATORS.has(input.role ?? '')) return null;
  return { kind: 'annoter', label: 'Visualiser / Annoter', title: 'Ouvrir le document du courrier pour le consulter et l’annoter', href: input.hasDocument ? `${base}?vue=annotations` : base };
}
