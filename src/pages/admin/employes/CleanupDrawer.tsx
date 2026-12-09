import React, { useMemo, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBroom, faFlask, faUserSlash, faUserXmark, faSkull } from '@fortawesome/free-solid-svg-icons';
import AccessibleDialog from '../../../components/ui/AccessibleDialog';
import { Role, Utilisateur } from '../../../types';
import type { PersonPerf } from '../../../services/performanceService';
import { isTestAccount } from './filters';

type Cat = 'test' | 'inactifs' | 'orphelins';

interface Props {
  users: Utilisateur[];
  currentUserId?: string;
  canDeleteAll: boolean;
  perf: Map<string, PersonPerf>;
  perfReady: boolean;
  noun: string;
  /** Ouvre la confirmation puis supprime les comptes donnés. */
  onDelete: (list: Utilisateur[], scope: 'cleanup' | 'all') => void;
  onClose: () => void;
}

const CleanupDrawer: React.FC<Props> = ({ users, currentUserId, canDeleteAll, perf, perfReady, noun, onDelete, onClose }) => {
  const [cats, setCats] = useState<Set<Cat>>(new Set(['test']));
  const deletable = useMemo(() => users.filter((u) => u.id !== currentUserId && u.role !== Role.SUPER_ADMIN), [users, currentUserId]);
  const groups = useMemo(() => ({
    test: deletable.filter(isTestAccount),
    inactifs: deletable.filter((u) => !u.actif),
    orphelins: deletable.filter((u) => !(u.entiteId || u.direction || u.service) && (!perfReady || !(perf.get(u.id)?.assigned))),
  }), [deletable, perf, perfReady]);
  const selected = useMemo(() => {
    const ids = new Set<string>();
    cats.forEach((c) => groups[c].forEach((u) => ids.add(u.id)));
    return deletable.filter((u) => ids.has(u.id));
  }, [cats, groups, deletable]);

  const toggle = (c: Cat) => setCats((s) => { const n = new Set(s); if (n.has(c)) n.delete(c); else n.add(c); return n; });
  const option = (c: Cat, icon: typeof faFlask, title: string, desc: string) => (
    <label className={`ui-option-card ${cats.has(c) ? 'is-checked' : ''}`}>
      <input type="checkbox" checked={cats.has(c)} onChange={() => toggle(c)} />
      <span className="ui-option-icon" aria-hidden="true"><FontAwesomeIcon icon={icon} /></span>
      <span className="ui-option-text">
        <strong>{title}</strong>
        <span>{desc}</span>
        {groups[c].length > 0 && (
          <span className="ui-option-preview">{groups[c].slice(0, 3).map((u) => u.nom).join(', ')}{groups[c].length > 3 ? ` et ${groups[c].length - 3} autre${groups[c].length - 3 > 1 ? 's' : ''}` : ''}</span>
        )}
      </span>
      <span className="ui-option-count">{groups[c].length}</span>
    </label>
  );

  return (
    <AccessibleDialog
      onClose={onClose}
      size="sm"
      icon={<FontAwesomeIcon icon={faBroom} />}
      title="Nettoyage des comptes"
      description="Choisissez les comptes à supprimer. Votre propre compte et les super administrateurs sont toujours protégés."
      footer={
        <>
          <button type="button" className="ui-btn ui-btn--secondary" onClick={onClose}>Fermer</button>
          <button type="button" className="ui-btn ui-btn--danger" disabled={selected.length === 0} onClick={() => onDelete(selected, 'cleanup')}>
            Supprimer {selected.length} compte{selected.length > 1 ? 's' : ''}
          </button>
        </>
      }
    >
      <div className="ui-stack">
        <div className="ui-option-list">
          {option('test', faFlask, 'Comptes de test', 'Créés par le générateur (adresses @example.com).')}
          {option('inactifs', faUserSlash, 'Comptes désactivés', 'Comptes qui ne peuvent plus se connecter.')}
          {option('orphelins', faUserXmark, 'Sans affectation ni tâche', perfReady ? 'Aucune place dans l’organigramme et aucune tâche assignée.' : 'Aucune place dans l’organigramme (tâches non vérifiées).')}
        </div>
        <p className="ui-hint">Un compte présent dans plusieurs catégories n’est compté qu’une fois. La suppression est définitive.</p>

        {canDeleteAll && (
          <section className="ui-danger-zone" aria-labelledby="cleanup-danger">
            <div>
              <h3 id="cleanup-danger"><FontAwesomeIcon icon={faSkull} aria-hidden="true" /> Zone dangereuse</h3>
              <p>Supprimer <strong>tous les {noun}s</strong> visibles ({deletable.length} comptes), sauf le vôtre et ceux des super administrateurs. Réservé aux super administrateurs.</p>
            </div>
            <button type="button" className="ui-btn ui-btn--danger-outline" disabled={deletable.length === 0} onClick={() => onDelete(deletable, 'all')}>
              Tout supprimer
            </button>
          </section>
        )}
      </div>
    </AccessibleDialog>
  );
};

export default CleanupDrawer;
