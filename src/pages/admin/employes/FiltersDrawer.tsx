import React, { useId, useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faSliders } from '@fortawesome/free-solid-svg-icons';
import AccessibleDialog from '../../../components/ui/AccessibleDialog';
import { Role } from '../../../types';
import { EMPTY_FILTERS, EmployeeFilters, SUIVI_LABELS, SuiviFilter, countActiveFilters } from './filters';

interface Props {
  value: EmployeeFilters;
  directions: string[];
  services: string[];
  roleLabel: (r: Role) => string;
  roles: Role[];
  suiviAvailable: boolean;
  /** Nombre de résultats pour un jeu de filtres (mis à jour en direct). */
  countFor: (f: EmployeeFilters) => number;
  noun: string;
  onApply: (f: EmployeeFilters) => void;
  onClose: () => void;
}

function Segmented<T extends string>({ name, value, options, onChange }: { name: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="ui-segmented ui-segmented--block" role="radiogroup" aria-label={name}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

const FiltersDrawer: React.FC<Props> = ({ value, directions, services, roleLabel, roles, suiviAvailable, countFor, noun, onApply, onClose }) => {
  const uid = useId();
  const [draft, setDraft] = useState<EmployeeFilters>(value);
  const set = <K extends keyof EmployeeFilters>(k: K, v: EmployeeFilters[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  const count = countFor(draft);
  const active = countActiveFilters(draft);

  return (
    <AccessibleDialog
      onClose={onClose}
      size="sm"
      icon={<FontAwesomeIcon icon={faSliders} />}
      title="Filtres"
      description={active ? `${active} filtre${active > 1 ? 's' : ''} actif${active > 1 ? 's' : ''}` : 'Affinez la liste et le rapport de performances.'}
      footer={
        <>
          <button type="button" className="ui-btn ui-btn--ghost" onClick={() => setDraft(EMPTY_FILTERS)} disabled={active === 0}>
            Tout effacer
          </button>
          <button type="button" className="ui-btn ui-btn--primary" onClick={() => { onApply(draft); onClose(); }}>
            Afficher {count} {noun}{count > 1 ? 's' : ''}
          </button>
        </>
      }
    >
      <div className="ui-filter-groups">
        <fieldset className="ui-filter-group">
          <legend>Statut du compte</legend>
          <Segmented
            name="Statut du compte"
            value={draft.statut}
            onChange={(v) => set('statut', v)}
            options={[{ value: 'all', label: 'Tous' }, { value: 'actif', label: 'Actifs' }, { value: 'inactif', label: 'Inactifs' }]}
          />
        </fieldset>

        <fieldset className="ui-filter-group">
          <legend>Rôle</legend>
          <div className="ui-check-list">
            {roles.map((r) => (
              <label key={r} className="ui-check">
                <input type="checkbox" checked={draft.roles.includes(r)} onChange={() => set('roles', toggle(draft.roles, r))} />
                <span>{roleLabel(r)}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="ui-filter-group">
          <legend>Direction</legend>
          {directions.length === 0 ? (
            <p className="ui-hint">Aucune direction renseignée.</p>
          ) : (
            <div className="ui-check-list ui-check-list--scroll">
              {directions.map((d) => (
                <label key={d} className="ui-check">
                  <input type="checkbox" checked={draft.directions.includes(d)} onChange={() => set('directions', toggle(draft.directions, d))} />
                  <span>{d}</span>
                </label>
              ))}
            </div>
          )}
        </fieldset>

        <fieldset className="ui-filter-group">
          <legend>Service</legend>
          <label className="sr-only" htmlFor={`${uid}-srv`}>Service</label>
          <select id={`${uid}-srv`} className="ui-select" value={draft.service} onChange={(e) => set('service', e.target.value)}>
            <option value="">Tous les services</option>
            {services.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </fieldset>

        <fieldset className="ui-filter-group">
          <legend>Affectation dans l’organigramme</legend>
          <Segmented
            name="Affectation"
            value={draft.affectation}
            onChange={(v) => set('affectation', v)}
            options={[{ value: 'all', label: 'Tous' }, { value: 'affecte', label: 'Affectés' }, { value: 'non_affecte', label: 'Non affectés' }]}
          />
          <label className="ui-check">
            <input type="checkbox" checked={draft.secretaireDG} onChange={(e) => set('secretaireDG', e.target.checked)} />
            <span>Secrétaires du DG uniquement</span>
          </label>
        </fieldset>

        <fieldset className="ui-filter-group" disabled={!suiviAvailable}>
          <legend>Suivi des tâches</legend>
          {!suiviAvailable && <p className="ui-hint">Disponible une fois les tâches chargées.</p>}
          <div className="ui-radio-list">
            {(Object.keys(SUIVI_LABELS) as SuiviFilter[]).map((k) => (
              <label key={k} className="ui-check">
                <input type="radio" name={`${uid}-suivi`} checked={draft.suivi === k} onChange={() => set('suivi', k)} />
                <span>{SUIVI_LABELS[k]}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="ui-filter-group">
          <legend>Date de création du compte</legend>
          <label className="sr-only" htmlFor={`${uid}-cree`}>Date de création</label>
          <select id={`${uid}-cree`} className="ui-select" value={draft.creeDepuis} onChange={(e) => set('creeDepuis', e.target.value as EmployeeFilters['creeDepuis'])}>
            <option value="">Toutes les dates</option>
            <option value="7">7 derniers jours</option>
            <option value="30">30 derniers jours</option>
            <option value="90">3 derniers mois</option>
            <option value="365">12 derniers mois</option>
          </select>
        </fieldset>

        <fieldset className="ui-filter-group">
          <legend>Comptes de test</legend>
          <Segmented
            name="Comptes de test"
            value={draft.comptesTest}
            onChange={(v) => set('comptesTest', v)}
            options={[{ value: 'all', label: 'Inclus' }, { value: 'exclure', label: 'Exclus' }, { value: 'seulement', label: 'Seulement' }]}
          />
          <p className="ui-hint">Comptes créés par le générateur (adresses @example.com).</p>
        </fieldset>
      </div>
    </AccessibleDialog>
  );
};

export default FiltersDrawer;
