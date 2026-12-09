import { Role, Utilisateur } from '../../../types';
import type { PersonPerf } from '../../../services/performanceService';

export type SuiviFilter = 'all' | 'retard' | 'rejet' | 'attente' | 'sans_tache' | 'faible';

export interface EmployeeFilters {
  roles: Role[];
  statut: 'all' | 'actif' | 'inactif';
  directions: string[];
  service: string;
  affectation: 'all' | 'affecte' | 'non_affecte';
  secretaireDG: boolean;
  suivi: SuiviFilter;
  comptesTest: 'all' | 'exclure' | 'seulement';
  creeDepuis: '' | '7' | '30' | '90' | '365';
}

export const EMPTY_FILTERS: EmployeeFilters = {
  roles: [],
  statut: 'all',
  directions: [],
  service: '',
  affectation: 'all',
  secretaireDG: false,
  suivi: 'all',
  comptesTest: 'all',
  creeDepuis: '',
};

/** Comptes créés par le générateur de comptes de test (adresses @example.com). */
export const isTestAccount = (u: Utilisateur) => /@example\.com$/i.test(u.email.trim());

export const SUIVI_LABELS: Record<SuiviFilter, string> = {
  all: 'Tous',
  retard: 'Avec des tâches en retard',
  rejet: 'Avec des tâches rejetées',
  attente: 'Avec des tâches sans réponse',
  sans_tache: 'Aucune tâche assignée',
  faible: 'Taux de réponse inférieur à 50 %',
};

export function matchesFilters(u: Utilisateur, f: EmployeeFilters, perf: Map<string, PersonPerf>, search: string): boolean {
  const q = search.trim().toLowerCase();
  if (q && ![u.nom, u.email, u.direction, u.service].some((v) => v && v.toLowerCase().includes(q))) return false;
  if (f.roles.length && !f.roles.includes(u.role)) return false;
  if (f.statut === 'actif' && !u.actif) return false;
  if (f.statut === 'inactif' && u.actif) return false;
  if (f.directions.length && !f.directions.includes(u.direction || '')) return false;
  if (f.service && u.service !== f.service) return false;
  const affecte = !!(u.entiteId || u.direction || u.service);
  if (f.affectation === 'affecte' && !affecte) return false;
  if (f.affectation === 'non_affecte' && affecte) return false;
  if (f.secretaireDG && !u.estSecrétaireDG) return false;
  if (f.comptesTest === 'exclure' && isTestAccount(u)) return false;
  if (f.comptesTest === 'seulement' && !isTestAccount(u)) return false;
  if (f.creeDepuis) {
    const created = u.dateCreation ? new Date(u.dateCreation).getTime() : 0;
    if (!created || created < Date.now() - Number(f.creeDepuis) * 86_400_000) return false;
  }
  if (f.suivi !== 'all') {
    const p = perf.get(u.id);
    switch (f.suivi) {
      case 'retard': if (!p || p.late === 0) return false; break;
      case 'rejet': if (!p || p.rejected === 0) return false; break;
      case 'attente': if (!p || p.pending === 0) return false; break;
      case 'sans_tache': if (p && p.assigned > 0) return false; break;
      case 'faible': if (!p || p.responseRate == null || p.responseRate >= 50) return false; break;
    }
  }
  return true;
}

export function countActiveFilters(f: EmployeeFilters): number {
  return (
    (f.roles.length ? 1 : 0) +
    (f.statut !== 'all' ? 1 : 0) +
    (f.directions.length ? 1 : 0) +
    (f.service ? 1 : 0) +
    (f.affectation !== 'all' ? 1 : 0) +
    (f.secretaireDG ? 1 : 0) +
    (f.suivi !== 'all' ? 1 : 0) +
    (f.comptesTest !== 'all' ? 1 : 0) +
    (f.creeDepuis ? 1 : 0)
  );
}

export interface FilterChip { key: string; label: string; clear: (f: EmployeeFilters) => EmployeeFilters }

export function filterChips(f: EmployeeFilters, roleLabel: (r: Role) => string): FilterChip[] {
  const chips: FilterChip[] = [];
  f.roles.forEach((r) => chips.push({ key: `role-${r}`, label: roleLabel(r), clear: (x) => ({ ...x, roles: x.roles.filter((y) => y !== r) }) }));
  if (f.statut !== 'all') chips.push({ key: 'statut', label: f.statut === 'actif' ? 'Actifs' : 'Inactifs', clear: (x) => ({ ...x, statut: 'all' }) });
  f.directions.forEach((d) => chips.push({ key: `dir-${d}`, label: d || 'Sans direction', clear: (x) => ({ ...x, directions: x.directions.filter((y) => y !== d) }) }));
  if (f.service) chips.push({ key: 'service', label: f.service, clear: (x) => ({ ...x, service: '' }) });
  if (f.affectation !== 'all') chips.push({ key: 'aff', label: f.affectation === 'affecte' ? 'Affectés' : 'Non affectés', clear: (x) => ({ ...x, affectation: 'all' }) });
  if (f.secretaireDG) chips.push({ key: 'sdg', label: 'Secrétaire du DG', clear: (x) => ({ ...x, secretaireDG: false }) });
  if (f.suivi !== 'all') chips.push({ key: 'suivi', label: SUIVI_LABELS[f.suivi], clear: (x) => ({ ...x, suivi: 'all' }) });
  if (f.comptesTest !== 'all') chips.push({ key: 'test', label: f.comptesTest === 'exclure' ? 'Sans comptes de test' : 'Comptes de test', clear: (x) => ({ ...x, comptesTest: 'all' }) });
  if (f.creeDepuis) chips.push({ key: 'cree', label: `Créés depuis ${f.creeDepuis} j`, clear: (x) => ({ ...x, creeDepuis: '' }) });
  return chips;
}
