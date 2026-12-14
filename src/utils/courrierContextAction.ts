// Action principale proposée dans l'aperçu d'un courrier, selon le contexte de l'utilisateur.
export type ContextActionKind = 'orienter' | 'transmettre' | 'annoter' | 'visualiser';
export interface ContextAction { kind: ContextActionKind; label: string; title: string; href: string }
export interface OrientationOptions { initialOrientation?: boolean; targets: { id: string }[] }

const ANNOTATORS = new Set(['DIRECTEUR_GENERAL', 'SUPER_ADMIN']);

/**
 * Orienter (ou transmettre) si le serveur propose des destinataires à cet utilisateur ;
 * sinon annoter (DG) ou visualiser le document du courrier ; sinon aucune action.
 */
export function courrierContextAction(courrierId: string, input: { orientation?: OrientationOptions | null; hasDocument: boolean; role?: string | null }): ContextAction | null {
  const base = `/courriers/${encodeURIComponent(courrierId)}`;
  if (input.orientation?.targets?.length) {
    const initial = input.orientation.initialOrientation !== false;
    return initial
      ? { kind: 'orienter', label: 'Orienter', title: 'Orienter le courrier vers son destinataire', href: `${base}?vue=orienter` }
      : { kind: 'transmettre', label: 'Transmettre', title: 'Transmettre le courrier à l’étape suivante du circuit', href: `${base}?vue=orienter` };
  }
  if (input.hasDocument) {
    return ANNOTATORS.has(input.role ?? '')
      ? { kind: 'annoter', label: 'Visualiser / Annoter', title: 'Ouvrir le document du courrier pour l’annoter', href: `${base}?vue=annotations` }
      : { kind: 'visualiser', label: 'Visualiser', title: 'Ouvrir le document du courrier', href: `${base}?vue=annotations` };
  }
  return null;
}
