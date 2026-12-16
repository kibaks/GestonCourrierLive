import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faEye, faPenNib, faShare } from '@fortawesome/free-solid-svg-icons';
import { profileRequest } from '../../services/profileService';
import { categorieFichierService } from '../../services/categorieFichierService';
import { consultationDocument, selectCourrierDocument } from '../../utils/courrierDocument';
import { courrierContextAction, needsOrientationOptions, type OrientationOptions } from '../../utils/courrierContextAction';

type FileEntry = { id: string; nom: string; type: string; parentId?: string | null; extension?: string | null; chemin?: string | null; estAccuseReception?: boolean };

/** Bouton de l'aperçu : Orienter un courrier enregistré ; Visualiser / Annoter un courrier orienté (DG, directeurs, chefs de division et de service). */
export default function CourrierContextAction({ courrierId, statut, files, role }: { courrierId: string; statut?: string | null; files?: readonly FileEntry[]; role?: string | null }) {
  const [loaded,setLoaded] = useState<{id:string;files:FileEntry[]} | null>(null);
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
  useEffect(() => {
    if (files || awaiting) return;
    let active = true;
    categorieFichierService.getCategoriesFichiersByCourrier(courrierId)
      .then(items => { if (active) setLoaded({id:courrierId,files:items}); })
      .catch(() => { if (active) setLoaded({id:courrierId,files:[]}); });
    return () => { active=false; };
  },[courrierId,files,awaiting]);
  // Pas de bouton tant que l'orientation n'est pas connue : évite d'afficher « Visualiser » puis « Orienter ».
  if (orientation === undefined) return null;
  const entries=files ?? (loaded?.id===courrierId ? loaded.files : undefined);
  if (!awaiting && !entries) return null;
  const file = statut==='ARCHIVE' ? consultationDocument(entries ?? []) : selectCourrierDocument(entries ?? []);
  const action = courrierContextAction(courrierId, { statut, orientation, hasDocument: !!file, fileId: file?.id, role });
  if (!action) return null;
  const icon = action.kind === 'orienter' ? faShare : action.kind === 'consulter' ? faEye : faPenNib;
  return (
    <Link to={action.href} className={`courrier-context-action is-${action.kind}`} title={action.title}>
      <FontAwesomeIcon icon={icon} /><span>{action.label}</span>
    </Link>
  );
}
