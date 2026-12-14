import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faEye, faPenNib, faShare } from '@fortawesome/free-solid-svg-icons';
import { profileRequest } from '../../services/profileService';
import { selectCourrierDocument } from '../../utils/courrierDocument';
import { courrierContextAction, type OrientationOptions } from '../../utils/courrierContextAction';

type FileEntry = { id: string; nom: string; type: string; parentId?: string | null; extension?: string | null; chemin?: string | null; estAccuseReception?: boolean };

/** Bouton d'action principal de l'aperçu : Orienter / Transmettre, sinon Visualiser (/ Annoter). */
export default function CourrierContextAction({ courrierId, files, role }: { courrierId: string; files?: readonly FileEntry[]; role?: string | null }) {
  const [orientation, setOrientation] = useState<OrientationOptions | null | undefined>(undefined);
  useEffect(() => {
    let active = true;
    setOrientation(undefined);
    profileRequest<OrientationOptions>(`courriers/${courrierId}/orientation-options`)
      .then(value => { if (active) setOrientation(value); })
      .catch(() => { if (active) setOrientation(null); });
    return () => { active = false; };
  }, [courrierId]);
  // Pas de bouton tant que l'orientation n'est pas connue : évite d'afficher « Visualiser » puis « Orienter ».
  if (orientation === undefined) return null;
  const action = courrierContextAction(courrierId, { orientation, hasDocument: !!selectCourrierDocument(files ?? []), role });
  if (!action) return null;
  const icon = action.kind === 'orienter' || action.kind === 'transmettre' ? faShare : action.kind === 'annoter' ? faPenNib : faEye;
  return (
    <Link to={action.href} className={`courrier-context-action is-${action.kind}`} title={action.title}>
      <FontAwesomeIcon icon={icon} /><span>{action.label}</span>
    </Link>
  );
}
