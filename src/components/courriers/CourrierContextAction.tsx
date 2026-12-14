import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faPenNib, faShare } from '@fortawesome/free-solid-svg-icons';
import { profileRequest } from '../../services/profileService';
import { selectCourrierDocument } from '../../utils/courrierDocument';
import { courrierContextAction, needsOrientationOptions, type OrientationOptions } from '../../utils/courrierContextAction';

type FileEntry = { id: string; nom: string; type: string; parentId?: string | null; extension?: string | null; chemin?: string | null; estAccuseReception?: boolean };

/** Bouton de l'aperçu : Orienter un courrier enregistré ; Visualiser / Annoter un courrier orienté (DG, directeurs, chefs de division et de service). */
export default function CourrierContextAction({ courrierId, statut, files, role }: { courrierId: string; statut?: string | null; files?: readonly FileEntry[]; role?: string | null }) {
  const [orientation, setOrientation] = useState<OrientationOptions | null | undefined>(undefined);
  const awaiting = needsOrientationOptions(statut);
  useEffect(() => {
    let active = true;
    // Seul un courrier enregistré s'oriente : inutile d'interroger le serveur dans les autres cas.
    if (!awaiting) { setOrientation(null); return; }
    setOrientation(undefined);
    profileRequest<OrientationOptions>(`courriers/${courrierId}/orientation-options`)
      .then(value => { if (active) setOrientation(value); })
      .catch(() => { if (active) setOrientation(null); });
    return () => { active = false; };
  }, [courrierId, awaiting]);
  // Pas de bouton tant que l'orientation n'est pas connue : évite d'afficher « Visualiser » puis « Orienter ».
  if (orientation === undefined) return null;
  const action = courrierContextAction(courrierId, { statut, orientation, hasDocument: !!selectCourrierDocument(files ?? []), role });
  if (!action) return null;
  const icon = action.kind === 'orienter' ? faShare : faPenNib;
  return (
    <Link to={action.href} className={`courrier-context-action is-${action.kind}`} title={action.title}>
      <FontAwesomeIcon icon={icon} /><span>{action.label}</span>
    </Link>
  );
}
