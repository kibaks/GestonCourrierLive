import React, { useState, useEffect, useId, useMemo, useRef } from 'react';
import ExcelJS from 'exceljs';
import { adminService } from '../../services/adminService';
import { userService } from '../../services/userService';
import { laravelApiService } from '../../services/laravelApiService';
import { entiteOrganisationnelleService } from '../../services/entiteOrganisationnelleService';
import { useAuth } from '../../context/AuthContext';
import AccessibleDialog from '../../components/ui/AccessibleDialog';
import ImportEmployesDialog from './ImportEmployesDialog';
import FiltersDrawer from './employes/FiltersDrawer';
import CleanupDrawer from './employes/CleanupDrawer';
import ConfirmDialog, { ConfirmOptions } from './employes/ConfirmDialog';
import PerformanceReport, { LiveBadge, PersonPerformance, useNow } from './employes/PerformanceReport';
import { PerfBar, TrendMeter } from './employes/charts';
import { useLiveTasks, relativeTime } from './employes/useLiveTasks';
import { EMPTY_FILTERS, EmployeeFilters, countActiveFilters, filterChips, isTestAccount, matchesFilters } from './employes/filters';
import { byPerson, formatDelay, trendByPerson } from '../../services/performanceService';
import './gestion-utilisateurs.css';
import { Utilisateur, Role, EntiteOrganisationnelle } from '../../types';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faEdit,
  faTrash,
  faChevronLeft,
  faChevronRight,
  faChevronDown,
  faSearch,
  faTimes,
  faUser,
  faBriefcase,
  faCheck,
  faUsers,
  faShieldAlt,
  faFileExport,
  faUserPlus,
  faCircleXmark,
  faArrowRight,
  faToggleOn,
  faToggleOff,
  faInfoCircle,
  faSpinner,
  faTriangleExclamation,
  faFlask,
  faFileImport,
  faTableList,
  faGrip,
  faSliders,
  faEllipsis,
  faBroom,
  faEye,
  faUserCheck,
  faUserSlash,
  faHourglassHalf,
  faGaugeHigh,
  faChartLine,
  faAddressBook,
  faEnvelope,
  faSitemap,
  faCalendarDays,
} from '@fortawesome/free-solid-svg-icons';

/** Libellés et descriptions des rôles (affichage uniquement : les valeurs envoyées à l'API restent les codes). */
const ROLE_META: Record<Role, { label: string; description: string }> = {
  [Role.COORDONNATEUR]: {label:'Coordonnateur',description:'Examen, transmission des instructions du DG et contrôle des réponses.'},
  [Role.SUPER_ADMIN]: { label: 'Super administrateur', description: 'Administre la plateforme : comptes, rôles et paramétrage.' },
  [Role.SECRETAIRE]: { label: 'Secrétaire', description: 'Enregistre les courriers et tient le registre.' },
  [Role.DIRECTEUR_GENERAL]: { label: 'Directeur général', description: 'Reçoit les courriers orientés vers lui et décide de leur suite.' },
  [Role.DIRECTEUR]: { label: 'Directeur', description: 'Traite et répartit les courriers orientés vers sa direction.' },
  [Role.CHEF_SERVICE]: { label: 'Chef de service', description: 'Suit et répartit les courriers de son service.' },
  [Role.AGENT]: { label: 'Agent', description: 'Traite les courriers et dossiers qui lui sont confiés.' },
};
const roleLabel = (role: Role) => ROLE_META[role]?.label ?? String(role).replace(/_/g, ' ');
const ROLE_LABELS = Object.fromEntries(Object.entries(ROLE_META).map(([k, v]) => [k, v.label])) as Record<Role, string>;
const ROLE_ORDER: Role[] = [Role.SUPER_ADMIN, Role.DIRECTEUR_GENERAL, Role.SECRETAIRE, Role.DIRECTEUR, Role.CHEF_SERVICE, Role.AGENT];
type ViewMode = 'list' | 'cards';
type SortKey = 'nom-asc' | 'nom-desc' | 'recent' | 'role' | 'perf-desc' | 'perf-asc' | 'alertes';
type Tab = 'annuaire' | 'performance';
/** Fenêtre de comparaison de la barre d'évolution des cartes (mois en cours + précédents vs même durée avant). */
const TREND_MONTHS = 3;
const PREFS_KEY = 'armp.employes.affichage';
const readPrefs = (): { view: ViewMode; perPage: number; sort: SortKey; tab: Tab } => {
  const fallback = { view: 'list' as ViewMode, perPage: 25, sort: 'nom-asc' as SortKey, tab: 'annuaire' as Tab };
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
    return {
      view: raw.view === 'cards' ? 'cards' : 'list',
      perPage: [10, 25, 50, 100].includes(raw.perPage) ? raw.perPage : fallback.perPage,
      sort: ['nom-asc', 'nom-desc', 'recent', 'role', 'perf-desc', 'perf-asc', 'alertes'].includes(raw.sort) ? raw.sort : fallback.sort,
      tab: raw.tab === 'performance' ? 'performance' : 'annuaire',
    };
  } catch {
    return fallback;
  }
};
const initials = (nom: string) =>
  nom.trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0).toUpperCase()).join('') || '?';

// Définition des étapes du formulaire
const formSteps = [
  { id: 1, title: 'Identité', description: 'Informations personnelles', icon: faUser },
  { id: 2, title: 'Affectation', description: 'Rôle et département', icon: faBriefcase },
  { id: 3, title: 'Confirmation', description: 'Vérification finale', icon: faCheck }
];

/** Menu déroulant accessible (bouton + liste d'actions, Échap / clic extérieur pour fermer). */
interface MenuItem { label: string; icon?: typeof faEdit; onSelect: () => void; danger?: boolean; disabled?: boolean; separatorBefore?: boolean }
function MenuButton({ label, items, icon = faEllipsis, text, className = 'ui-icon-btn', align = 'end' }: { label: string; items: MenuItem[]; icon?: typeof faEdit; text?: string; className?: string; align?: 'start' | 'end' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); (ref.current?.querySelector('button') as HTMLButtonElement | null)?.focus(); } };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey, true);
    (ref.current?.querySelector('[role="menuitem"]:not([disabled])') as HTMLElement | null)?.focus();
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey, true); };
  }, [open]);
  const move = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const list = Array.from(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? []);
    const i = list.indexOf(document.activeElement as HTMLElement);
    list[(i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus();
  };
  return (
    <div className="ui-menu" ref={ref} onClick={(e) => e.stopPropagation()}>
      <button type="button" className={className} aria-haspopup="menu" aria-expanded={open} aria-controls={id} aria-label={text ? undefined : label} title={text ? undefined : label} onClick={() => setOpen((o) => !o)}>
        <FontAwesomeIcon icon={icon} aria-hidden="true" />
        {text && <span>{text}</span>}
        {text && <FontAwesomeIcon icon={faChevronDown} className="ui-menu-caret" aria-hidden="true" />}
      </button>
      {open && (
        <div id={id} role="menu" aria-label={label} className={`ui-menu-list ui-menu-list--${align}`} onKeyDown={move}>
          {items.map((it) => (
            <React.Fragment key={it.label}>
              {it.separatorBefore && <div className="ui-menu-sep" role="separator" />}
              <button type="button" role="menuitem" disabled={it.disabled} className={it.danger ? 'is-danger' : undefined} onClick={() => { setOpen(false); it.onSelect(); }}>
                {it.icon && <FontAwesomeIcon icon={it.icon} aria-hidden="true" />}
                {it.label}
              </button>
            </React.Fragment>
          ))}
        </div>
      )}
    </div>
  );
}

const GestionUtilisateurs: React.FC<{ employeeDirectory?: boolean }> = ({ employeeDirectory = false }) => {
  const { user } = useAuth();
  const [users, setUsers] = useState<Utilisateur[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [editingUser, setEditingUser] = useState<Utilisateur | null>(null);
  const [currentStep, setCurrentStep] = useState(1);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [formData, setFormData] = useState<{
    nom: string;
    email: string;
    role: Role;
    direction: string;
    service: string;
    entiteId?: string;
    actif: boolean;
    estSecrétaireDG: boolean;
  }>({
    nom: '',
    email: '',
    role: Role.AGENT,
    direction: '',
    service: '',
    entiteId: undefined,
    actif: true,
    estSecrétaireDG: false
  });
  const [entities, setEntities] = useState<EntiteOrganisationnelle[]>([]);
  const [selectedDirectionId, setSelectedDirectionId] = useState<string>('');
  const [selectedDivisionId, setSelectedDivisionId] = useState<string>('');
  const [selectedUsers, setSelectedUsers] = useState<Set<string>>(new Set());
  const [showResumeModal, setShowResumeModal] = useState(false);
  const [selectedUserForResume, setSelectedUserForResume] = useState<Utilisateur | null>(null);
  const [resumeTab, setResumeTab] = useState<'profil' | 'performance'>('profil');
  const [currentPage, setCurrentPage] = useState(1);
  const [prefs] = useState(readPrefs);
  const [itemsPerPage, setItemsPerPage] = useState(prefs.perPage);
  const [viewMode, setViewMode] = useState<ViewMode>(prefs.view);
  const [sortBy, setSortBy] = useState<SortKey>(prefs.sort);
  const [tab, setTab] = useState<Tab>(employeeDirectory ? prefs.tab : 'annuaire');
  const [showImport, setShowImport] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [filters, setFilters] = useState<EmployeeFilters>(EMPTY_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const [showCleanup, setShowCleanup] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmOptions | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);
  const [deleteProgress, setDeleteProgress] = useState<{ done: number; total: number } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [generateCount, setGenerateCount] = useState(300);
  const [loading, setLoading] = useState(true);
  const [showBulkRoleModal, setShowBulkRoleModal] = useState(false);
  const [bulkNewRole, setBulkNewRole] = useState<Role | ''>('');
  const [bulkActionLoading, setBulkActionLoading] = useState(false);
  const [generateAck, setGenerateAck] = useState(false);

  // Suivi en direct des tâches assignées (source de la performance)
  const live = useLiveTasks(!!user && laravelApiService.isConfigured());
  const perfByUser = useMemo(() => byPerson(live.tasks), [live.tasks]);
  const trendByUser = useMemo(() => trendByPerson(live.tasks, TREND_MONTHS), [live.tasks]);
  const progressAvailable = live.state === 'ready';
  const now = useNow();

  useEffect(() => {
    loadUsers();
  }, [user]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  const notify = (text: string, tone: 'ok' | 'error' = 'ok') => setNotice({ text, tone });
  const askConfirm = (options: ConfirmOptions) => setConfirm(options);

  const loadUsers = async () => {
    if (!user) return;
    setLoading(true);
    try {
      if (laravelApiService.isConfigured()) {
        await Promise.all([
          adminService.refreshUsersFromApi(),
          entiteOrganisationnelleService.refreshFromApi()
        ]);
      } else {
        entiteOrganisationnelleService.initializeDemoData();
      }
      setEntities(entiteOrganisationnelleService.getAllEntities().filter(e => e.actif !== false));
      // SUPER_ADMIN et DIRECTEUR_GENERAL voient tous les utilisateurs (sauf les SUPER_ADMIN pour le DG)
      if (user.role === Role.SUPER_ADMIN) {
        const allUsers = adminService.getAllUsers().filter(u => u.role !== Role.SUPER_ADMIN);
        setUsers(allUsers);
      } else if (user.role === Role.DIRECTEUR_GENERAL) {
        const allUsers = adminService.getAllUsers().filter(u => u.role !== Role.SUPER_ADMIN);
        setUsers(allUsers);
      } else {
        const visibleUsers = userService.getVisibleUsers(user.id);
        setUsers(visibleUsers);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleExportIdentifiants = async (list: Utilisateur[] = users) => {
    try {
      setExporting(true);

      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet('Identifiants Utilisateurs');

      worksheet.columns = [
        { header: 'Nom complet', key: 'nom', width: 30 },
        { header: 'Email (identifiant)', key: 'email', width: 35 },
        { header: 'Rôle', key: 'role', width: 20 },
        { header: 'Direction', key: 'direction', width: 25 },
        { header: 'Service', key: 'service', width: 25 },
        { header: 'Statut', key: 'statut', width: 15 },
        { header: 'Date de création', key: 'dateCreation', width: 22 },
        ...(progressAvailable
          ? [
              { header: 'Tâches reçues', key: 'suiviRecues', width: 14 },
              { header: 'Réponses', key: 'suiviReponses', width: 12 },
              { header: 'Taux de réponse (%)', key: 'suiviTaux', width: 18 },
              { header: 'Délai médian', key: 'suiviDelai', width: 14 },
              { header: 'En retard', key: 'suiviRetard', width: 12 }
            ]
          : [])
      ];

      list.forEach((u) => {
        worksheet.addRow({
          nom: u.nom,
          email: u.email,
          role: roleLabel(u.role),
          direction: u.direction || '',
          service: u.service || '',
          statut: u.actif ? 'Actif' : 'Inactif',
          dateCreation: u.dateCreation
            ? new Date(u.dateCreation).toLocaleString()
            : '',
          ...(progressAvailable
            ? {
                suiviRecues: perfByUser.get(u.id)?.assigned ?? 0,
                suiviReponses: perfByUser.get(u.id)?.answered ?? 0,
                suiviTaux: perfByUser.get(u.id)?.responseRate ?? '',
                suiviDelai: formatDelay(perfByUser.get(u.id)?.medianResponseHours ?? null),
                suiviRetard: perfByUser.get(u.id)?.late ?? 0
              }
            : {})
        });
      });

      const headerRow = worksheet.getRow(1);
      headerRow.font = { bold: true };
      headerRow.alignment = { vertical: 'middle', horizontal: 'center' };

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      });
      const url = URL.createObjectURL(blob);

      const a = document.createElement('a');
      a.href = url;
      a.download = 'identifiants-utilisateurs.xlsx';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Erreur lors de l\'export des identifiants utilisateurs :', error);
      notify('Erreur lors de la génération du fichier des identifiants.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleSubmit = async () => {
    setSubmitError(null);
    try {
      if (editingUser) {
        await adminService.updateUser(editingUser.id, formData);
      } else {
        await adminService.createUser(formData);
      }
      resetForm();
      await loadUsers();
    } catch (e) {
      setSubmitError(e instanceof Error && e.message ? e.message : 'Erreur lors de la sauvegarde');
    }
  };

  const resetForm = () => {
    setSubmitError(null);
    setFormData({
      nom: '',
      email: '',
      role: Role.AGENT,
      direction: '',
      service: '',
      entiteId: undefined,
      actif: true,
      estSecrétaireDG: false
    });
    setSelectedDirectionId('');
    setSelectedDivisionId('');
    setEditingUser(null);
    setShowForm(false);
    setCurrentStep(1);
  };

  const handleEdit = (user: Utilisateur) => {
    setEditingUser(user);
    const nextForm = {
      nom: user.nom,
      email: user.email,
      role: user.role,
      direction: user.direction || '',
      service: user.service || '',
      entiteId: user.entiteId,
      actif: user.actif,
      estSecrétaireDG: !!user.estSecrétaireDG
    };
    setFormData(nextForm);
    if (user.entiteId) {
      const hierarchy = entiteOrganisationnelleService.getEntityHierarchy(user.entiteId);
      const dir = hierarchy.find((e) => e.type === 'direction');
      const div = hierarchy.find((e) => e.type === 'division');
      setSelectedDirectionId(dir?.id ?? '');
      setSelectedDivisionId(div?.id ?? '');
    } else {
      setSelectedDirectionId('');
      setSelectedDivisionId('');
    }
    setCurrentStep(1);
    setShowForm(true);
  };

  /** Suppression d'une liste de comptes (4 en parallèle), sans jamais toucher à son propre compte ni aux super administrateurs. */
  const deleteAccounts = async (list: Utilisateur[]) => {
    const targets = list.filter((u) => u.id !== user?.id && u.role !== Role.SUPER_ADMIN);
    if (targets.length === 0) return;
    const queue = [...targets];
    const failed: string[] = [];
    let processed = 0;
    setDeleteProgress({ done: 0, total: targets.length });
    const worker = async () => {
      while (queue.length) {
        const u = queue.shift()!;
        try {
          if (laravelApiService.isConfigured()) await laravelApiService.deleteUser(u.id);
          else await adminService.deleteUser(u.id);
        } catch {
          failed.push(u.nom);
        }
        processed += 1;
        setDeleteProgress({ done: processed, total: targets.length });
      }
    };
    try {
      await Promise.all(Array.from({ length: Math.min(4, targets.length) }, worker));
    } finally {
      setDeleteProgress(null);
      setSelectedUsers(new Set());
      await loadUsers();
    }
    const ok = targets.length - failed.length;
    if (failed.length) notify(`${ok} compte${ok > 1 ? 's' : ''} supprimé${ok > 1 ? 's' : ''}, ${failed.length} en échec (${failed.slice(0, 3).join(', ')}${failed.length > 3 ? '…' : ''}).`, 'error');
    else notify(`${ok} compte${ok > 1 ? 's' : ''} supprimé${ok > 1 ? 's' : ''}.`);
  };

  const requestDelete = (list: Utilisateur[], scope: 'selection' | 'cleanup' | 'all' | 'single' = 'selection', after?: () => void) => {
    const targets = list.filter((u) => u.id !== user?.id && u.role !== Role.SUPER_ADMIN);
    const skipped = list.length - targets.length;
    if (targets.length === 0) {
      notify('Aucun compte supprimable : votre compte et les super administrateurs sont protégés.', 'error');
      return;
    }
    const many = targets.length > 1;
    askConfirm({
      title: scope === 'all' ? `Supprimer tous les ${noun}s ?` : many ? `Supprimer ${targets.length} comptes ?` : `Supprimer le compte de ${targets[0].nom} ?`,
      message: (
        <>
          <p>{many ? <>Les <strong>{targets.length} comptes</strong> seront supprimés définitivement.</> : <>Le compte <strong>{targets[0].email}</strong> sera supprimé définitivement.</>} Cette action est irréversible.</p>
          {skipped > 0 && <p className="ui-hint">{skipped} compte{skipped > 1 ? 's' : ''} protégé{skipped > 1 ? 's' : ''} (le vôtre ou super administrateur) ignoré{skipped > 1 ? 's' : ''}.</p>}
        </>
      ),
      confirmLabel: many ? `Supprimer ${targets.length} comptes` : 'Supprimer',
      requireText: scope === 'all' ? 'TOUT SUPPRIMER' : targets.length >= 5 ? 'SUPPRIMER' : undefined,
      onConfirm: async () => {
        await deleteAccounts(targets);
        after?.();
      },
    });
  };

  const handleDelete = (target: Utilisateur, after?: () => void) => requestDelete([target], 'single', after);

  const handleToggleActive = async (id: string, currentStatus: boolean) => {
    const userToUpdate = users.find(u => u.id === id);
    if (userToUpdate) {
      try {
        await adminService.updateUser(id, { ...userToUpdate, actif: !currentStatus });
        await loadUsers();
      } catch (e) {
        notify((e as Error)?.message || 'Erreur lors de la mise à jour', 'error');
      }
    }
  };

  /** Case « tout » de l'en-tête : coche ou décoche la page courante, sans toucher aux autres pages. */
  const handleSelectAll = () => {
    const ids = paginatedUsers.map((u) => u.id);
    const allOnPage = ids.length > 0 && ids.every((id) => selectedUsers.has(id));
    const next = new Set(selectedUsers);
    ids.forEach((id) => (allOnPage ? next.delete(id) : next.add(id)));
    setSelectedUsers(next);
  };

  const handleSelectUser = (userId: string) => {
    const newSelected = new Set(selectedUsers);
    if (newSelected.has(userId)) {
      newSelected.delete(userId);
    } else {
      newSelected.add(userId);
    }
    setSelectedUsers(newSelected);
  };

  const selectedUsersList = users.filter(u => selectedUsers.has(u.id));

  const handleBulkChangeRole = async () => {
    if (selectedUsers.size === 0 || !bulkNewRole) return;
    setBulkActionLoading(true);
    try {
      let done = 0;
      for (const u of selectedUsersList) {
        try {
          await adminService.updateUser(u.id, { role: bulkNewRole });
          done++;
        } catch (_) { /* ignorer erreur par utilisateur */ }
      }
      setSelectedUsers(new Set());
      setShowBulkRoleModal(false);
      setBulkNewRole('');
      await loadUsers();
      notify(`${done} compte${done > 1 ? 's' : ''} passé${done > 1 ? 's' : ''} au rôle ${roleLabel(bulkNewRole)}.`);
    } catch (e) {
      notify((e as Error)?.message || 'Erreur lors de la mise à jour des rôles.', 'error');
    } finally {
      setBulkActionLoading(false);
    }
  };

  const handleBulkSetActif = async (actif: boolean) => {
    if (selectedUsers.size === 0) return;
    const toUpdate = selectedUsersList.filter(u => u.actif !== actif && u.role !== Role.SUPER_ADMIN && u.id !== user?.id);
    if (toUpdate.length === 0) {
      notify(actif ? 'Aucun compte inactif dans la sélection.' : 'Aucun compte actif à désactiver (ou sélection protégée).', 'error');
      return;
    }
    askConfirm({
      title: `${actif ? 'Activer' : 'Désactiver'} ${toUpdate.length} compte${toUpdate.length > 1 ? 's' : ''} ?`,
      message: <p>{actif ? 'Ces personnes pourront de nouveau se connecter.' : 'Ces personnes ne pourront plus se connecter. Leurs tâches et leur historique sont conservés.'}</p>,
      confirmLabel: actif ? 'Activer' : 'Désactiver',
      tone: actif ? 'primary' : 'danger',
      onConfirm: () => runBulkSetActif(toUpdate, actif),
    });
  };

  const runBulkSetActif = async (toUpdate: Utilisateur[], actif: boolean) => {
    setBulkActionLoading(true);
    try {
      let done = 0;
      for (const u of toUpdate) {
        try {
          await adminService.updateUser(u.id, { actif });
          done++;
        } catch (_) { /* compte ignoré : on continue avec les suivants */ }
      }
      setSelectedUsers(new Set());
      await loadUsers();
      notify(`${done} compte${done > 1 ? 's' : ''} ${actif ? 'activé' : 'désactivé'}${done > 1 ? 's' : ''}.`);
    } catch (e) {
      notify((e as Error)?.message || 'Erreur.', 'error');
    } finally {
      setBulkActionLoading(false);
    }
  };

  const canGoToNextStep = () => {
    switch (currentStep) {
      case 1:
        return formData.nom.trim() !== '' && formData.email.trim() !== '' && formData.email.includes('@');
      case 2:
        return formData.role !== undefined;
      default:
        return true;
    }
  };

  const nextStep = () => {
    if (currentStep < formSteps.length && canGoToNextStep()) {
      setCurrentStep(currentStep + 1);
    }
  };

  const prevStep = () => {
    setSubmitError(null);
    if (currentStep > 1) {
      setCurrentStep(currentStep - 1);
    }
  };

  // Filtrage (recherche + filtres du drawer, partagés avec le rapport de performances)
  const filteredUsers = users.filter((u) => matchesFilters(u, filters, perfByUser, searchTerm));
  const countFor = (f: EmployeeFilters) => users.filter((u) => matchesFilters(u, f, perfByUser, searchTerm)).length;

  // Tri
  const collator = new Intl.Collator('fr', { sensitivity: 'base' });
  const rate = (id: string) => perfByUser.get(id)?.responseRate ?? -1;
  const alerts = (id: string) => { const p = perfByUser.get(id); return p ? p.late + p.rejected : 0; };
  filteredUsers.sort((a, b) => {
    switch (sortBy) {
      case 'nom-desc': return collator.compare(b.nom, a.nom);
      case 'recent': return new Date(b.dateCreation || 0).getTime() - new Date(a.dateCreation || 0).getTime();
      case 'role': return ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) || collator.compare(a.nom, b.nom);
      case 'perf-desc': return rate(b.id) - rate(a.id) || collator.compare(a.nom, b.nom);
      case 'perf-asc': return (rate(a.id) < 0 ? 101 : rate(a.id)) - (rate(b.id) < 0 ? 101 : rate(b.id)) || collator.compare(a.nom, b.nom);
      case 'alertes': return alerts(b.id) - alerts(a.id) || collator.compare(a.nom, b.nom);
      default: return collator.compare(a.nom, b.nom);
    }
  });

  useEffect(() => {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify({ view: viewMode, perPage: itemsPerPage, sort: sortBy, tab })); } catch { /* stockage indisponible */ }
  }, [viewMode, itemsPerPage, sortBy, tab]);

  // Pagination
  const totalPages = Math.ceil(filteredUsers.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const paginatedUsers = filteredUsers.slice(startIndex, endIndex);

  const goToPage = (page: number) => {
    setCurrentPage(Math.max(1, Math.min(page, totalPages)));
  };

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, filters, sortBy, itemsPerPage]);

  const uniqueDirections = Array.from(new Set(users.map(u => u.direction).filter(Boolean))) as string[];
  const uniqueServices = (Array.from(new Set(users.map(u => u.service).filter(Boolean))) as string[]).sort((a, b) => collator.compare(a, b));
  uniqueDirections.sort((a, b) => collator.compare(a, b));

  // Stats rapides
  const activeUsers = users.filter(u => u.actif).length;
  const inactiveUsers = users.filter(u => !u.actif).length;
  const usersWithPending = users.filter((u) => (perfByUser.get(u.id)?.pending ?? 0) > 0).length;
  const teamRate = (() => {
    const own = users.map((u) => perfByUser.get(u.id)).filter(Boolean);
    const assigned = own.reduce((n, p) => n + (p?.assigned ?? 0), 0);
    const answered = own.reduce((n, p) => n + (p?.answered ?? 0), 0);
    return assigned ? Math.round((answered / assigned) * 100) : null;
  })();

  /** Un seul Directeur général autorisé : on masque le rôle DG en création si un DG existe, et en édition sauf pour l'utilisateur DG actuel. */
  const existingDG = users.find(u => u.role === Role.DIRECTEUR_GENERAL);
  const canChooseDirecteurGeneral = !existingDG || (editingUser?.id === existingDG.id);

  const uid = useId();
  const noun = employeeDirectory ? 'employé' : 'utilisateur';
  const Noun = employeeDirectory ? 'Employé' : 'Utilisateur';
  const plural = (n: number, word: string) => `${word}${n > 1 ? 's' : ''}`;
  const emailInvalid = !!formData.email && !formData.email.includes('@');
  const pageIds = paginatedUsers.map((u) => u.id);
  const selectedOnPage = pageIds.filter((id) => selectedUsers.has(id)).length;
  const allFilteredSelected = filteredUsers.length > 0 && filteredUsers.every((u) => selectedUsers.has(u.id));
  const activeFilterCount = countActiveFilters(filters);
  const chips = filterChips(filters, roleLabel);
  const hasActiveFilters = !!searchTerm || activeFilterCount > 0;
  const canDeleteAll = user?.role === Role.SUPER_ADMIN;

  const selectWhere = (pred: (u: Utilisateur) => boolean) => setSelectedUsers(new Set(filteredUsers.filter(pred).map((u) => u.id)));
  const selectionItems: MenuItem[] = [
    { label: `Cette page (${paginatedUsers.length})`, icon: faCheck, onSelect: () => setSelectedUsers(new Set([...selectedUsers, ...pageIds])) },
    { label: `Tous les résultats (${filteredUsers.length})`, icon: faUsers, onSelect: () => selectWhere(() => true) },
    { label: 'Les comptes actifs', icon: faUserCheck, onSelect: () => selectWhere((u) => u.actif) },
    { label: 'Les comptes inactifs', icon: faUserSlash, onSelect: () => selectWhere((u) => !u.actif) },
    { label: 'Les comptes de test', icon: faFlask, onSelect: () => selectWhere(isTestAccount) },
    ...(progressAvailable ? [{ label: 'Avec des tâches en retard', icon: faHourglassHalf, onSelect: () => selectWhere((u) => (perfByUser.get(u.id)?.late ?? 0) > 0) }] : []),
    { label: 'Inverser sur cette page', icon: faArrowRight, onSelect: () => { const n = new Set(selectedUsers); pageIds.forEach((id) => (n.has(id) ? n.delete(id) : n.add(id))); setSelectedUsers(n); }, separatorBefore: true },
    { label: 'Tout désélectionner', icon: faTimes, onSelect: () => setSelectedUsers(new Set()), disabled: selectedUsers.size === 0 },
  ];

  const openResume = (u: Utilisateur, tabName: 'profil' | 'performance' = 'profil') => {
    setSelectedUserForResume(u);
    setResumeTab(tabName);
    setShowResumeModal(true);
  };
  const closeResume = () => {
    setShowResumeModal(false);
    setSelectedUserForResume(null);
  };
  const closeGenerate = () => {
    if (generating) return;
    setShowGenerateModal(false);
    setGenerateAck(false);
  };
  const closeBulkRole = () => {
    setShowBulkRoleModal(false);
    setBulkNewRole('');
  };
  const startCreate = () => {
    resetForm();
    setShowForm(true);
  };

  const formatDate = (value?: string | Date) => {
    if (!value) return '—';
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  const avatar = (u: Utilisateur, size: 'sm' | 'md' | 'lg' = 'md') => (
    <span className={`ui-avatar ui-avatar--${size} ${u.actif ? '' : 'is-inactive'}`} data-role={u.role} aria-hidden="true">
      {u.photoUrl ? <img src={u.photoUrl} alt="" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} /> : null}
      <span>{initials(u.nom)}</span>
    </span>
  );

  const renderRoleBadge = (role: Role) => (
    <span className="ui-role" data-role={role}>{roleLabel(role)}</span>
  );

  const renderStatus = (actif: boolean) => (
    <span className={`ui-status ${actif ? 'is-active' : ''}`}>
      <span className="ui-status-dot" aria-hidden="true" />
      {actif ? 'Actif' : 'Inactif'}
    </span>
  );

  const userName = (id: string) => users.find((x) => x.id === id)?.nom ?? 'cet employé';
  const renderSuivi = (userId: string) => {
    if (!progressAvailable) {
      return <span className="ui-muted">{live.state === 'loading' ? 'Chargement…' : '—'}</span>;
    }
    const p = perfByUser.get(userId);
    if (!p || p.assigned === 0) return <span className="ui-muted">Aucune tâche</span>;
    return (
      <div className="emp-suivi">
        <PerfBar perf={p} name={userName(userId)} compact />
        <div className="emp-suivi-meta">
          <span>{p.answered}/{p.assigned} répondues</span>
          {p.late > 0 && <span className="ui-badge ui-badge--warn">{p.late} en retard</span>}
          {p.late === 0 && p.pending > 0 && <span className="ui-badge">{p.pending} en attente</span>}
        </div>
      </div>
    );
  };

  const rowMenu = (u: Utilisateur): MenuItem[] => [
    { label: 'Voir la fiche', icon: faEye, onSelect: () => openResume(u) },
    ...(progressAvailable ? [{ label: 'Voir la performance', icon: faChartLine, onSelect: () => openResume(u, 'performance') }] : []),
    { label: 'Modifier', icon: faEdit, onSelect: () => handleEdit(u) },
    { label: u.actif ? 'Désactiver' : 'Activer', icon: u.actif ? faToggleOff : faToggleOn, onSelect: () => handleToggleActive(u.id, u.actif), disabled: u.id === user?.id },
    { label: 'Supprimer', icon: faTrash, danger: true, onSelect: () => handleDelete(u), disabled: u.id === user?.id, separatorBefore: true },
  ];

  const stepFooter = (
    <>
      <button
        type="button"
        onClick={currentStep === 1 ? resetForm : prevStep}
        className="ui-btn ui-btn--secondary"
      >
        {currentStep > 1 && <FontAwesomeIcon icon={faChevronLeft} aria-hidden="true" />}
        {currentStep === 1 ? 'Annuler' : 'Précédent'}
      </button>
      {currentStep < formSteps.length ? (
        <button type="button" onClick={nextStep} disabled={!canGoToNextStep()} className="ui-btn ui-btn--primary">
          Continuer
          <FontAwesomeIcon icon={faArrowRight} aria-hidden="true" />
        </button>
      ) : (
        <button type="button" onClick={handleSubmit} className="ui-btn ui-btn--primary">
          <FontAwesomeIcon icon={faCheck} aria-hidden="true" />
          {editingUser ? 'Enregistrer les modifications' : `Créer le compte`}
        </button>
      )}
    </>
  );

  const renderStepContent = () => {
    switch (currentStep) {
      case 1:
        return (
          <fieldset className="staff-form-section">
            <legend>Identité</legend>
            <div className="staff-field">
              <label className="staff-label" htmlFor={`${uid}-nom`}>
                Nom complet<span className="staff-required" aria-hidden="true">*</span>
              </label>
              <input
                id={`${uid}-nom`}
                data-autofocus
                type="text"
                autoComplete="name"
                required
                aria-required="true"
                value={formData.nom}
                onChange={(e) => setFormData({ ...formData, nom: e.target.value })}
                placeholder="Ex. : Jean Mukendi"
                className="staff-input"
              />
            </div>
            <div className="staff-field">
              <label className="staff-label" htmlFor={`${uid}-email`}>
                Adresse e-mail (identifiant de connexion)<span className="staff-required" aria-hidden="true">*</span>
              </label>
              <input
                id={`${uid}-email`}
                type="email"
                autoComplete="email"
                required
                aria-required="true"
                aria-invalid={emailInvalid}
                aria-describedby={emailInvalid ? `${uid}-email-error` : undefined}
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                placeholder="Ex. : jean.mukendi@armp.cd"
                className="staff-input"
              />
              {emailInvalid && (
                <p id={`${uid}-email-error`} className="staff-error">
                  <FontAwesomeIcon icon={faCircleXmark} aria-hidden="true" />
                  Veuillez entrer une adresse e-mail valide.
                </p>
              )}
            </div>
            <p className="staff-hint">Les champs marqués d’un astérisque (*) sont obligatoires.</p>
          </fieldset>
        );

      case 2:
        return (
          <div className="staff-form">
            <fieldset className="staff-form-section">
              <legend>Rôle<span className="staff-required" aria-hidden="true">*</span></legend>
              <div className="staff-role-options">
                {Object.values(Role)
                  .filter((role) => role !== Role.DIRECTEUR_GENERAL || canChooseDirecteurGeneral)
                  .map((role, index) => (
                    <label key={role} className="staff-role-option">
                      <input
                        type="radio"
                        name={`${uid}-role`}
                        value={role}
                        checked={formData.role === role}
                        onChange={() => setFormData({ ...formData, role })}
                        data-autofocus={formData.role === role || (index === 0 && !formData.role) ? true : undefined}
                      />
                      <span>
                        <strong>{ROLE_META[role].label}</strong>
                        <span>{ROLE_META[role].description}</span>
                      </span>
                    </label>
                  ))}
              </div>
              {!canChooseDirecteurGeneral && (
                <p className="staff-hint">
                  <FontAwesomeIcon icon={faInfoCircle} aria-hidden="true" /> Un seul Directeur général est autorisé. Un compte possède déjà ce rôle.
                </p>
              )}
            </fieldset>

            <fieldset className="staff-form-section">
              <legend>Place dans l’organigramme</legend>
              <p className="staff-hint">
                Choisissez d’abord une direction, puis une division, puis un bureau (ou service / sous-service) pour aligner précisément la personne dans l’organigramme.
              </p>
              <div className="staff-grid-3">
                <div className="staff-field">
                  <label className="staff-label" htmlFor={`${uid}-dir`}>Direction</label>
                  <select
                    id={`${uid}-dir`}
                    value={selectedDirectionId}
                    onChange={(e) => {
                      const dirId = e.target.value;
                      setSelectedDirectionId(dirId);
                      setSelectedDivisionId('');
                      setFormData((prev) => ({
                        ...prev,
                        entiteId: undefined,
                        direction:
                          entiteOrganisationnelleService.getEntityById(dirId)?.nom || prev.direction
                      }));
                    }}
                    className="staff-select"
                  >
                    <option value="">Aucune</option>
                    {entiteOrganisationnelleService
                      .getDirectionsForFilters()
                      .filter((e) => e.actif !== false)
                      .map((dir) => (
                        <option key={dir.id} value={dir.id}>
                          {dir.nom}
                        </option>
                      ))}
                  </select>
                </div>
                <div className="staff-field">
                  <label className="staff-label" htmlFor={`${uid}-div`}>Division</label>
                  <select
                    id={`${uid}-div`}
                    value={selectedDivisionId}
                    onChange={(e) => {
                      const divId = e.target.value;
                      setSelectedDivisionId(divId);
                      setFormData((prev) => ({
                        ...prev,
                        entiteId: undefined
                      }));
                    }}
                    disabled={!selectedDirectionId}
                    className="staff-select"
                  >
                    <option value="">Aucune</option>
                    {selectedDirectionId &&
                      entiteOrganisationnelleService
                        .getDivisionsByDirection(selectedDirectionId)
                        .filter((e) => e.actif !== false)
                        .map((div) => (
                          <option key={div.id} value={div.id}>
                            {div.nom}
                          </option>
                        ))}
                  </select>
                </div>
                <div className="staff-field">
                  <label className="staff-label" htmlFor={`${uid}-ent`}>Bureau / entité détaillée</label>
                  <select
                    id={`${uid}-ent`}
                    value={formData.entiteId || ''}
                    onChange={(e) => {
                      const entiteId = e.target.value || undefined;
                      if (!entiteId) {
                        setFormData((prev) => ({ ...prev, entiteId: undefined }));
                        return;
                      }
                      const hierarchy = entiteOrganisationnelleService.getEntityHierarchy(entiteId);
                      let direction = '';
                      let service = '';
                      hierarchy.forEach((entite) => {
                        if (entite.type === 'direction') {
                          direction = entite.nom;
                        }
                        if (entite.type === 'service') {
                          service = entite.nom;
                        }
                      });
                      setFormData((prev) => ({
                        ...prev,
                        entiteId,
                        direction: direction || prev.direction,
                        service: service || prev.service
                      }));
                    }}
                    disabled={!selectedDivisionId}
                    className="staff-select"
                  >
                    <option value="">Aucun</option>
                    {selectedDivisionId &&
                      (() => {
                        const descendantIds =
                          entiteOrganisationnelleService.getDescendantEntityIds(
                            selectedDivisionId
                          );
                        return entities
                          .filter(
                            (e) =>
                              e.actif !== false &&
                              descendantIds.includes(e.id) &&
                              (e.type === 'bureau' ||
                                e.type === 'service' ||
                                e.type === 'sous-service')
                          )
                          .map((entite) => {
                            const hierarchy =
                              entiteOrganisationnelleService.getEntityHierarchy(entite.id);
                            const label = hierarchy.map((e) => e.nom).join(' → ');
                            return (
                              <option key={entite.id} value={entite.id}>
                                {label}
                              </option>
                            );
                          });
                      })()}
                  </select>
                </div>
              </div>
            </fieldset>

            <fieldset className="staff-form-section">
              <legend>Direction et service (texte libre, facultatif)</legend>
              <div className="staff-grid-2">
                <div className="staff-field">
                  <label className="staff-label" htmlFor={`${uid}-dirtxt`}>Direction</label>
                  <input
                    id={`${uid}-dirtxt`}
                    type="text"
                    value={formData.direction}
                    onChange={(e) => setFormData({ ...formData, direction: e.target.value })}
                    placeholder="Ex. : Direction Administrative et Financière"
                    className="staff-input"
                  />
                </div>
                <div className="staff-field">
                  <label className="staff-label" htmlFor={`${uid}-srvtxt`}>Service</label>
                  <input
                    id={`${uid}-srvtxt`}
                    type="text"
                    value={formData.service}
                    onChange={(e) => setFormData({ ...formData, service: e.target.value })}
                    placeholder="Ex. : Service Comptabilité Générale"
                    className="staff-input"
                  />
                </div>
              </div>
              <p className="staff-hint">Rempli automatiquement quand vous choisissez une entité dans l’organigramme ; modifiable si besoin.</p>
            </fieldset>
          </div>
        );

      case 3:
        return (
          <div className="staff-form">
            <section aria-labelledby={`${uid}-recap`}>
              <h3 id={`${uid}-recap`} className="staff-section-title">Vérifiez les informations</h3>
              <dl className="staff-summary">
                <dt>Nom</dt>
                <dd>{formData.nom}</dd>
                <dt>E-mail</dt>
                <dd>{formData.email}</dd>
                <dt>Rôle</dt>
                <dd>{renderRoleBadge(formData.role)}</dd>
                <dt>Direction</dt>
                <dd>{formData.direction || '—'}</dd>
                <dt>Service</dt>
                <dd>{formData.service || '—'}</dd>
                {formData.entiteId && (
                  <>
                    <dt>Entité</dt>
                    <dd>
                      {entiteOrganisationnelleService
                        .getEntityHierarchy(formData.entiteId)
                        .map((e) => e.nom)
                        .join(' → ')}
                    </dd>
                  </>
                )}
              </dl>
            </section>

            <label className="staff-toggle" htmlFor={`${uid}-actif`}>
              <span>
                <strong>Compte actif</strong>
                <span className="staff-hint">La personne pourra se connecter immédiatement.</span>
              </span>
              <input
                id={`${uid}-actif`}
                type="checkbox"
                role="switch"
                aria-checked={formData.actif}
                checked={formData.actif}
                onChange={(e) => setFormData({ ...formData, actif: e.target.checked })}
                className="staff-switch"
                data-autofocus
              />
            </label>

            {/* P11 — Secrétaire du DG (autorise l'orientation des courriers) */}
            <label className="staff-toggle" htmlFor={`${uid}-secdg`}>
              <span>
                <strong>Secrétaire du DG</strong>
                <span className="staff-hint">Autorise l’orientation des courriers (vers le DG ou les directeurs de directions).</span>
              </span>
              <input
                id={`${uid}-secdg`}
                type="checkbox"
                role="switch"
                aria-checked={formData.estSecrétaireDG}
                checked={formData.estSecrétaireDG}
                onChange={(e) => setFormData({ ...formData, estSecrétaireDG: e.target.checked })}
                className="staff-switch"
              />
            </label>
          </div>
        );

      default:
        return null;
    }
  };

  const resumeUser = selectedUserForResume ? users.find((u) => u.id === selectedUserForResume.id) ?? selectedUserForResume : null;
  const resumePerf = resumeUser ? perfByUser.get(resumeUser.id) : undefined;
  const pageAllChecked = pageIds.length > 0 && selectedOnPage === pageIds.length;

  const kpi = (icon: typeof faUsers, label: string, value: React.ReactNode, hint: React.ReactNode, onClick?: () => void, active?: boolean) => {
    const content = (
      <>
        <span className="emp-kpi-icon" aria-hidden="true"><FontAwesomeIcon icon={icon} /></span>
        <span className="emp-kpi-text">
          <span className="emp-kpi-label">{label}</span>
          <strong className="emp-kpi-value">{value}</strong>
          <span className="emp-kpi-hint">{hint}</span>
        </span>
      </>
    );
    return onClick
      ? <button type="button" className={`emp-kpi ${active ? 'is-active' : ''}`} onClick={onClick} aria-pressed={active}>{content}</button>
      : <div className="emp-kpi">{content}</div>;
  };

  return (
    <div className="emp-page">
      {/* En-tête */}
      <header className="emp-header">
        <div className="emp-title">
          <p className="emp-eyebrow"><FontAwesomeIcon icon={faAddressBook} aria-hidden="true" /> Administration</p>
          <h1>{employeeDirectory ? 'Employés de l’ARMP' : 'Gestion des utilisateurs'}</h1>
          <p>
            {employeeDirectory
              ? 'Annuaire, comptes et suivi en temps réel du traitement des tâches assignées.'
              : 'Comptes, rôles et accès — vue centralisée.'}
          </p>
        </div>
        <div className="emp-header-actions">
          <MenuButton
            label="Plus d’actions"
            className="ui-btn ui-btn--secondary"
            text="Plus"
            items={[
              { label: 'Importer (Excel, CSV)', icon: faFileImport, onSelect: () => setShowImport(true) },
              { label: exporting ? 'Export en cours…' : 'Exporter tous les comptes', icon: faFileExport, onSelect: () => handleExportIdentifiants(), disabled: users.length === 0 || exporting },
              { label: 'Exporter les résultats filtrés', icon: faFileExport, onSelect: () => handleExportIdentifiants(filteredUsers), disabled: filteredUsers.length === 0 || exporting },
              { label: 'Nettoyage des comptes…', icon: faBroom, onSelect: () => setShowCleanup(true), separatorBefore: true },
              { label: 'Générer des comptes de test…', icon: faFlask, onSelect: () => setShowGenerateModal(true) },
            ]}
          />
          <button type="button" onClick={() => setShowImport(true)} className="ui-btn ui-btn--secondary emp-hide-sm">
            <FontAwesomeIcon icon={faFileImport} aria-hidden="true" /> Importer
          </button>
          <button type="button" onClick={startCreate} className="ui-btn ui-btn--primary">
            <FontAwesomeIcon icon={faUserPlus} aria-hidden="true" />
            {employeeDirectory ? 'Ajouter un employé' : 'Nouvel utilisateur'}
          </button>
        </div>
      </header>

      {employeeDirectory && (
        <div className="emp-tabs" role="tablist" aria-label="Vues du module">
          <button type="button" role="tab" id={`${uid}-tab-a`} aria-controls={`${uid}-panel-a`} aria-selected={tab === 'annuaire'} onClick={() => setTab('annuaire')}>
            <FontAwesomeIcon icon={faUsers} aria-hidden="true" /> Annuaire <span className="ui-count ui-count--muted">{users.length}</span>
          </button>
          <button type="button" role="tab" id={`${uid}-tab-p`} aria-controls={`${uid}-panel-p`} aria-selected={tab === 'performance'} onClick={() => setTab('performance')}>
            <FontAwesomeIcon icon={faChartLine} aria-hidden="true" /> <span>Rapport<span className="emp-hide-sm"> de performances</span></span>
            {progressAvailable && usersWithPending > 0 && <span className="ui-count">{usersWithPending}</span>}
          </button>
          <div className="emp-tabs-end">{laravelApiService.isConfigured() && tab !== 'performance' && <LiveBadge live={live} now={now} />}</div>
        </div>
      )}

      {tab === 'performance' && employeeDirectory ? (
        <div role="tabpanel" id={`${uid}-panel-p`} aria-labelledby={`${uid}-tab-p`}>
          {chips.length > 0 && (
            <div className="emp-chips" aria-label="Filtres actifs">
              {chips.map((c) => (
                <button key={c.key} type="button" className="ui-chip" onClick={() => setFilters(c.clear(filters))} aria-label={`Retirer le filtre ${c.label}`}>
                  {c.label} <FontAwesomeIcon icon={faTimes} aria-hidden="true" />
                </button>
              ))}
              <button type="button" className="ui-link" onClick={() => setFilters(EMPTY_FILTERS)}>Tout effacer</button>
            </div>
          )}
          <PerformanceReport
            users={filteredUsers}
            live={live}
            roleLabel={roleLabel}
            onOpenUser={(u) => openResume(u, 'performance')}
            onOpenFilters={() => setShowFilters(true)}
            activeFilters={activeFilterCount}
            avatar={avatar}
          />
        </div>
      ) : (
      <div role={employeeDirectory ? 'tabpanel' : undefined} id={`${uid}-panel-a`} aria-labelledby={employeeDirectory ? `${uid}-tab-a` : undefined} className="emp-directory">
        {/* Chiffres clés (cliquables = raccourcis de filtre) */}
        <section className="emp-kpis" aria-label="Synthèse des comptes">
          {kpi(faUsers, 'Comptes', users.length, `${plural(users.length, noun)} au total`)}
          {kpi(faUserCheck, 'Actifs', activeUsers, users.length ? `${Math.round((activeUsers / users.length) * 100)} % des comptes` : '—', () => setFilters({ ...filters, statut: filters.statut === 'actif' ? 'all' : 'actif' }), filters.statut === 'actif')}
          {kpi(faUserSlash, 'Inactifs', inactiveUsers, 'Ne peuvent pas se connecter', () => setFilters({ ...filters, statut: filters.statut === 'inactif' ? 'all' : 'inactif' }), filters.statut === 'inactif')}
          {kpi(faHourglassHalf, 'Tâches en attente', progressAvailable ? usersWithPending : '—', progressAvailable ? `${plural(usersWithPending, noun)} concerné${usersWithPending > 1 ? 's' : ''}` : 'Suivi en chargement', progressAvailable ? () => setFilters({ ...filters, suivi: filters.suivi === 'attente' ? 'all' : 'attente' }) : undefined, filters.suivi === 'attente')}
          {kpi(faGaugeHigh, 'Taux de réponse', teamRate == null ? '—' : `${teamRate} %`, 'Toutes tâches confondues', employeeDirectory ? () => setTab('performance') : undefined)}
        </section>

        <section className="emp-surface" aria-label={employeeDirectory ? 'Liste des employés' : 'Liste des utilisateurs'}>
          {/* Barre d'outils */}
          <div className="emp-toolbar" role="search">
            <div className="ui-search">
              <FontAwesomeIcon icon={faSearch} aria-hidden="true" />
              <label htmlFor={`${uid}-q`} className="sr-only">Rechercher</label>
              <input
                id={`${uid}-q`}
                type="search"
                placeholder="Rechercher un nom, un e-mail, une direction…"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="ui-input"
              />
              {searchTerm && (
                <button type="button" onClick={() => setSearchTerm('')} className="ui-search-clear" aria-label="Effacer la recherche">
                  <FontAwesomeIcon icon={faTimes} aria-hidden="true" />
                </button>
              )}
            </div>
            <button type="button" className={`ui-btn ui-btn--secondary ${activeFilterCount ? 'is-active' : ''}`} onClick={() => setShowFilters(true)} aria-haspopup="dialog">
              <FontAwesomeIcon icon={faSliders} aria-hidden="true" /> Filtres
              {activeFilterCount > 0 && <span className="ui-count">{activeFilterCount}</span>}
            </button>
            <div className="emp-toolbar-end">
              <label className="ui-inline-select">
                <span className="sr-only">Trier par</span>
                <select value={sortBy} onChange={(e) => setSortBy(e.target.value as SortKey)} className="ui-select ui-select--sm">
                  <option value="nom-asc">Nom (A → Z)</option>
                  <option value="nom-desc">Nom (Z → A)</option>
                  <option value="recent">Plus récents</option>
                  <option value="role">Rôle (hiérarchie)</option>
                  {progressAvailable && <option value="perf-desc">Taux de réponse (meilleur)</option>}
                  {progressAvailable && <option value="perf-asc">Taux de réponse (à suivre)</option>}
                  {progressAvailable && <option value="alertes">Retards et rejets</option>}
                </select>
              </label>
              <div className="ui-segmented" role="group" aria-label="Mode d’affichage">
                <button type="button" aria-pressed={viewMode === 'list'} onClick={() => setViewMode('list')} title="Liste">
                  <FontAwesomeIcon icon={faTableList} aria-hidden="true" /><span className="sr-only">Liste</span>
                </button>
                <button type="button" aria-pressed={viewMode === 'cards'} onClick={() => setViewMode('cards')} title="Cartes">
                  <FontAwesomeIcon icon={faGrip} aria-hidden="true" /><span className="sr-only">Cartes</span>
                </button>
              </div>
            </div>
          </div>

          {(chips.length > 0 || hasActiveFilters) && (
            <div className="emp-chips" aria-label="Filtres actifs">
              <span className="emp-chips-count" aria-live="polite"><strong>{filteredUsers.length}</strong> {plural(filteredUsers.length, 'résultat')}</span>
              {chips.map((c) => (
                <button key={c.key} type="button" className="ui-chip" onClick={() => setFilters(c.clear(filters))} aria-label={`Retirer le filtre ${c.label}`}>
                  {c.label} <FontAwesomeIcon icon={faTimes} aria-hidden="true" />
                </button>
              ))}
              {hasActiveFilters && (
                <button type="button" className="ui-link" onClick={() => { setFilters(EMPTY_FILTERS); setSearchTerm(''); }}>Tout effacer</button>
              )}
            </div>
          )}

          {/* En-tête de sélection */}
          <div className="emp-selectbar">
            <label className="ui-check ui-check--plain">
              <input
                type="checkbox"
                ref={(el) => { if (el) el.indeterminate = selectedOnPage > 0 && !pageAllChecked; }}
                checked={pageAllChecked}
                onChange={handleSelectAll}
                aria-label="Sélectionner tous les comptes de cette page"
              />
            </label>
            <MenuButton label="Options de sélection" icon={faChevronDown} className="ui-icon-btn ui-icon-btn--sm" items={selectionItems} align="start" />
            <span className="emp-selectbar-text">
              {selectedUsers.size > 0
                ? <><strong>{selectedUsers.size}</strong> {plural(selectedUsers.size, 'sélectionné')}{!allFilteredSelected && filteredUsers.length > selectedUsers.size && (
                    <> · <button type="button" className="ui-link" onClick={() => selectWhere(() => true)}>Sélectionner les {filteredUsers.length} résultats</button></>
                  )}</>
                : <>{filteredUsers.length > 0 ? `${startIndex + 1}–${Math.min(endIndex, filteredUsers.length)} sur ${filteredUsers.length}` : 'Aucun résultat'}</>}
            </span>
          </div>

          {/* Liste ou cartes */}
          <div className="emp-results" aria-busy={loading}>
            {loading && (
              <div className="ui-loading" role="status">
                <FontAwesomeIcon icon={faSpinner} spin aria-hidden="true" /> Chargement des {noun}s…
              </div>
            )}
            {paginatedUsers.length === 0 ? (
              !loading && (
                <div className="ui-empty">
                  <span className="ui-empty-icon" aria-hidden="true"><FontAwesomeIcon icon={hasActiveFilters ? faSearch : faUsers} /></span>
                  <strong>{hasActiveFilters ? 'Aucun résultat' : `Aucun ${noun} pour l’instant`}</strong>
                  <p>{hasActiveFilters ? 'Essayez d’autres mots-clés ou retirez des filtres.' : `Ajoutez un ${noun} ou importez une liste.`}</p>
                  {hasActiveFilters
                    ? <button type="button" className="ui-btn ui-btn--secondary" onClick={() => { setFilters(EMPTY_FILTERS); setSearchTerm(''); }}>Effacer les filtres</button>
                    : <button type="button" className="ui-btn ui-btn--primary" onClick={startCreate}><FontAwesomeIcon icon={faUserPlus} aria-hidden="true" /> Ajouter</button>}
                </div>
              )
            ) : viewMode === 'cards' ? (
              <ul className="emp-cards" aria-label={employeeDirectory ? 'Employés' : 'Utilisateurs'}>
                {paginatedUsers.map((u) => {
                  const p = perfByUser.get(u.id);
                  return (
                    <li key={u.id} className={`emp-card ${selectedUsers.has(u.id) ? 'is-selected' : ''} ${u.actif ? '' : 'is-inactive'}`}>
                      <div className="emp-card-top">
                        <label className="ui-check ui-check--plain">
                          <input type="checkbox" checked={selectedUsers.has(u.id)} onChange={() => handleSelectUser(u.id)} aria-label={`Sélectionner ${u.nom}`} />
                        </label>
                        {renderStatus(u.actif)}
                        <MenuButton label={`Actions pour ${u.nom}`} items={rowMenu(u)} />
                      </div>
                      <button type="button" className="emp-card-identity" onClick={() => openResume(u)}>
                        {avatar(u, 'lg')}
                        <strong className="emp-card-name">{u.nom}</strong>
                        <span className="emp-card-email">{u.email}</span>
                      </button>
                      <div className="emp-card-tags">
                        {renderRoleBadge(u.role)}
                        {u.estSecrétaireDG && <span className="ui-badge ui-badge--accent">Secrétaire du DG</span>}
                        {isTestAccount(u) && <span className="ui-badge">Test</span>}
                      </div>
                      <ul className="emp-card-facts">
                        <li><FontAwesomeIcon icon={faSitemap} aria-hidden="true" /><span>{u.direction || <span className="ui-muted">Direction non renseignée</span>}</span></li>
                        <li><FontAwesomeIcon icon={faBriefcase} aria-hidden="true" /><span>{u.service || <span className="ui-muted">Service non renseigné</span>}</span></li>
                      </ul>
                      <div className="emp-card-stats">
                        <div><strong>{p?.assigned ?? (progressAvailable ? 0 : '—')}</strong><span>Tâches</span></div>
                        <div><strong>{p?.responseRate == null ? '—' : `${p.responseRate} %`}</strong><span>Réponse</span></div>
                        <div className={p?.late ? 'is-warn' : ''}><strong>{p?.late ?? (progressAvailable ? 0 : '—')}</strong><span>En retard</span></div>
                      </div>
                      {progressAvailable && <PerfBar perf={p} name={u.nom} />}
                      {progressAvailable && (() => {
                        const t = trendByUser.get(u.id);
                        return <TrendMeter current={t?.current ?? null} previous={t?.previous ?? null} delta={t?.delta ?? null} months={TREND_MONTHS} name={u.nom} />;
                      })()}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="ui-table-wrap">
                <table className="ui-table emp-table">
                  <caption className="sr-only">
                    {employeeDirectory ? 'Employés de l’ARMP' : 'Utilisateurs'} — page {currentPage} sur {Math.max(totalPages, 1)}.
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col" className="is-check"><span className="sr-only">Sélection</span></th>
                      <th scope="col">{Noun}</th>
                      <th scope="col" className="emp-col-role">Rôle</th>
                      <th scope="col" className="emp-col-assign">Affectation</th>
                      <th scope="col" className="emp-col-suivi">Réponse aux tâches</th>
                      <th scope="col">Statut</th>
                      <th scope="col" className="is-actions"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedUsers.map((u) => (
                      <tr key={u.id} className={selectedUsers.has(u.id) ? 'is-selected' : undefined} onClick={() => openResume(u)}>
                        <td className="is-check" onClick={(e) => e.stopPropagation()}>
                          <label className="ui-check ui-check--plain">
                            <input type="checkbox" checked={selectedUsers.has(u.id)} onChange={() => handleSelectUser(u.id)} aria-label={`Sélectionner ${u.nom}`} />
                          </label>
                        </td>
                        <td>
                          <div className="ui-person">
                            {avatar(u)}
                            <div className="ui-person-text">
                              <button type="button" className="ui-person-name" onClick={(e) => { e.stopPropagation(); openResume(u); }}>{u.nom}</button>
                              <span className="ui-person-sub">{u.email}</span>
                              <span className="emp-inline-role">{renderRoleBadge(u.role)}</span>
                              {progressAvailable && <span className="emp-inline-perf"><PerfBar perf={perfByUser.get(u.id)} name={u.nom} compact /></span>}
                            </div>
                            {u.estSecrétaireDG && <span className="ui-badge ui-badge--accent emp-hide-sm">Secrétaire du DG</span>}
                          </div>
                        </td>
                        <td className="emp-col-role">{renderRoleBadge(u.role)}</td>
                        <td className="emp-col-assign">
                          {u.direction || u.service ? (
                            <div className="emp-assign">
                              <span>{u.direction || '—'}</span>
                              {u.service && <span className="ui-muted">{u.service}</span>}
                            </div>
                          ) : <span className="ui-muted">Non affecté</span>}
                        </td>
                        <td className="emp-col-suivi">{renderSuivi(u.id)}</td>
                        <td>{renderStatus(u.actif)}</td>
                        <td className="is-actions" onClick={(e) => e.stopPropagation()}>
                          <div className="emp-row-actions">
                            <button type="button" className="ui-icon-btn emp-hover-action" onClick={() => handleEdit(u)} aria-label={`Modifier ${u.nom}`} title="Modifier">
                              <FontAwesomeIcon icon={faEdit} aria-hidden="true" />
                            </button>
                            <MenuButton label={`Actions pour ${u.nom}`} items={rowMenu(u)} />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Pagination */}
          {filteredUsers.length > 0 && (
            <nav className="emp-pagination" aria-label="Pagination">
              <label className="ui-inline-select">
                <span>Lignes par page</span>
                <select value={itemsPerPage} onChange={(e) => setItemsPerPage(Number(e.target.value))} className="ui-select ui-select--sm">
                  {[10, 25, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
              <span className="emp-page-summary">{startIndex + 1}–{Math.min(endIndex, filteredUsers.length)} sur {filteredUsers.length}</span>
              {totalPages > 1 && (
                <div className="emp-page-buttons">
                  <button type="button" className="ui-icon-btn" onClick={() => goToPage(currentPage - 1)} disabled={currentPage === 1} aria-label="Page précédente">
                    <FontAwesomeIcon icon={faChevronLeft} aria-hidden="true" />
                  </button>
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => {
                    if (page === 1 || page === totalPages || (page >= currentPage - 1 && page <= currentPage + 1)) {
                      return (
                        <button type="button" key={page} className="emp-page-btn" onClick={() => goToPage(page)} aria-current={currentPage === page ? 'page' : undefined} aria-label={`Page ${page}`}>
                          {page}
                        </button>
                      );
                    } else if (page === currentPage - 2 || page === currentPage + 2) {
                      return <span key={page} className="emp-page-ellipsis" aria-hidden="true">…</span>;
                    }
                    return null;
                  })}
                  <button type="button" className="ui-icon-btn" onClick={() => goToPage(currentPage + 1)} disabled={currentPage === totalPages} aria-label="Page suivante">
                    <FontAwesomeIcon icon={faChevronRight} aria-hidden="true" />
                  </button>
                </div>
              )}
            </nav>
          )}
        </section>
      </div>
      )}

      {/* Barre d'actions flottante sur la sélection */}
      {selectedUsers.size > 0 && tab === 'annuaire' && (
        <div className="emp-bulkbar" role="region" aria-label="Actions sur la sélection">
          <span className="emp-bulkbar-count"><strong>{selectedUsers.size}</strong> {plural(selectedUsers.size, 'sélectionné')}</span>
          <span className="emp-bulkbar-sep" aria-hidden="true" />
          <button type="button" onClick={() => { setBulkNewRole(''); setShowBulkRoleModal(true); }} disabled={bulkActionLoading}>
            <FontAwesomeIcon icon={faShieldAlt} aria-hidden="true" /> <span>Rôle</span>
          </button>
          <button type="button" onClick={() => handleBulkSetActif(true)} disabled={bulkActionLoading}>
            <FontAwesomeIcon icon={faToggleOn} aria-hidden="true" /> <span>Activer</span>
          </button>
          <button type="button" onClick={() => handleBulkSetActif(false)} disabled={bulkActionLoading}>
            <FontAwesomeIcon icon={faToggleOff} aria-hidden="true" /> <span>Désactiver</span>
          </button>
          <button type="button" onClick={() => handleExportIdentifiants(selectedUsersList)} disabled={exporting}>
            <FontAwesomeIcon icon={faFileExport} aria-hidden="true" /> <span>Exporter</span>
          </button>
          <button type="button" className="is-danger" onClick={() => requestDelete(selectedUsersList, 'selection')} disabled={bulkActionLoading || !!deleteProgress}>
            <FontAwesomeIcon icon={faTrash} aria-hidden="true" /> <span>Supprimer</span>
          </button>
          <span className="emp-bulkbar-sep" aria-hidden="true" />
          <button type="button" className="emp-bulkbar-close" onClick={() => setSelectedUsers(new Set())} aria-label="Tout désélectionner" title="Tout désélectionner">
            <FontAwesomeIcon icon={faTimes} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Progression d'une suppression en cours */}
      {deleteProgress && (
        <div className="emp-toast" role="status">
          <FontAwesomeIcon icon={faSpinner} spin aria-hidden="true" />
          Suppression {deleteProgress.done}/{deleteProgress.total}…
          <span className="emp-toast-bar"><span style={{ width: `${(deleteProgress.done / Math.max(1, deleteProgress.total)) * 100}%` }} /></span>
        </div>
      )}
      {!deleteProgress && notice && (
        <div className={`emp-toast ${notice.tone === 'error' ? 'is-error' : ''}`} role={notice.tone === 'error' ? 'alert' : 'status'}>
          <FontAwesomeIcon icon={notice.tone === 'error' ? faTriangleExclamation : faCheck} aria-hidden="true" />
          <span>{notice.text}</span>
          <button type="button" className="ui-icon-btn ui-icon-btn--sm" onClick={() => setNotice(null)} aria-label="Fermer le message"><FontAwesomeIcon icon={faTimes} aria-hidden="true" /></button>
        </div>
      )}

      {/* Drawer : filtres */}
      {showFilters && (
        <FiltersDrawer
          value={filters}
          directions={uniqueDirections}
          services={uniqueServices}
          roleLabel={roleLabel}
          roles={ROLE_ORDER.filter((r) => users.some((u) => u.role === r) || r !== Role.SUPER_ADMIN)}
          suiviAvailable={progressAvailable}
          countFor={countFor}
          noun={noun}
          onApply={setFilters}
          onClose={() => setShowFilters(false)}
        />
      )}

      {/* Drawer : nettoyage */}
      {showCleanup && (
        <CleanupDrawer
          users={users}
          currentUserId={user?.id}
          canDeleteAll={canDeleteAll}
          perf={perfByUser}
          perfReady={progressAvailable}
          noun={noun}
          onDelete={(list, scope) => requestDelete(list, scope, () => setShowCleanup(false))}
          onClose={() => setShowCleanup(false)}
        />
      )}

      {/* Drawer : création / modification (assistant en 3 étapes) */}
      {showForm && (
        <AccessibleDialog
          onClose={resetForm}
          size="md"
          icon={<FontAwesomeIcon icon={editingUser ? faEdit : faUserPlus} />}
          title={editingUser ? `Modifier ${editingUser.nom}` : (employeeDirectory ? 'Ajouter un employé' : 'Nouvel utilisateur')}
          description={`Étape ${currentStep} sur ${formSteps.length} · ${formSteps[currentStep - 1].description}`}
          closeOnBackdrop={false}
          headerExtra={
            <ol className="ui-steps" aria-label="Étapes">
              {formSteps.map((step) => (
                <li
                  key={step.id}
                  className={`${currentStep === step.id ? 'is-current' : ''} ${currentStep > step.id ? 'is-done' : ''}`}
                  aria-current={currentStep === step.id ? 'step' : undefined}
                >
                  <span className="ui-step-index" aria-hidden="true">
                    {currentStep > step.id ? <FontAwesomeIcon icon={faCheck} /> : step.id}
                  </span>
                  <span className="ui-step-label">{step.title}</span>
                  {currentStep > step.id && <span className="sr-only"> (terminée)</span>}
                </li>
              ))}
            </ol>
          }
          footer={stepFooter}
        >
          <form
            key={currentStep}
            onSubmit={(e) => {
              e.preventDefault();
              if (currentStep < formSteps.length) nextStep();
            }}
            noValidate
          >
            {renderStepContent()}
            {/* Entrée valide l'étape courante (sans créer le compte avant le récapitulatif) */}
            <button type="submit" hidden tabIndex={-1} aria-hidden="true" />
          </form>
          {submitError && (
            <p role="alert" className="ui-alert ui-alert--danger">
              <FontAwesomeIcon icon={faTriangleExclamation} aria-hidden="true" />
              <span>{submitError}</span>
            </p>
          )}
        </AccessibleDialog>
      )}

      {/* Drawer : import Excel / CSV */}
      {showImport && (
        <ImportEmployesDialog
          existingUsers={users}
          roleLabels={ROLE_LABELS}
          noun={noun}
          onClose={() => setShowImport(false)}
          createUser={(newUser) => adminService.createUser(newUser)}
          onDone={loadUsers}
        />
      )}

      {/* Drawer : changer le rôle de la sélection */}
      {showBulkRoleModal && (
        <AccessibleDialog
          size="sm"
          onClose={closeBulkRole}
          closeDisabled={bulkActionLoading}
          icon={<FontAwesomeIcon icon={faShieldAlt} />}
          title="Changer le rôle"
          description={`${selectedUsers.size} ${plural(selectedUsers.size, noun)} ${plural(selectedUsers.size, 'sélectionné')}.`}
          footer={
            <>
              <button type="button" onClick={closeBulkRole} disabled={bulkActionLoading} className="ui-btn ui-btn--secondary">
                Annuler
              </button>
              <button type="button" onClick={handleBulkChangeRole} disabled={!bulkNewRole || bulkActionLoading} className="ui-btn ui-btn--primary">
                {bulkActionLoading ? <><FontAwesomeIcon icon={faSpinner} spin aria-hidden="true" /> Application…</> : 'Appliquer le rôle'}
              </button>
            </>
          }
        >
          <fieldset className="staff-form-section">
            <legend>Nouveau rôle</legend>
            <div className="staff-role-options staff-role-options--single">
              {Object.values(Role)
                .filter(r => r !== Role.SUPER_ADMIN && (r !== Role.DIRECTEUR_GENERAL || !existingDG))
                .map((role, i) => (
                  <label key={role} className="staff-role-option">
                    <input type="radio" name={`${uid}-bulkrole`} value={role} checked={bulkNewRole === role} onChange={() => setBulkNewRole(role)} data-autofocus={i === 0 ? true : undefined} />
                    <span>
                      <strong>{ROLE_META[role].label}</strong>
                      <span>{ROLE_META[role].description}</span>
                    </span>
                  </label>
                ))}
            </div>
          </fieldset>
          <div className="emp-avatar-stack" aria-label="Comptes concernés">
            {selectedUsersList.slice(0, 8).map((u) => <span key={u.id} title={u.nom}>{avatar(u, 'sm')}</span>)}
            {selectedUsersList.length > 8 && <span className="ui-muted">+{selectedUsersList.length - 8}</span>}
          </div>
        </AccessibleDialog>
      )}

      {/* Drawer : fiche employé (profil + performance en direct) */}
      {showResumeModal && resumeUser && (
        <AccessibleDialog
          size="lg"
          onClose={closeResume}
          icon={avatar(resumeUser, 'md')}
          title={resumeUser.nom}
          description={<>{roleLabel(resumeUser.role)}{resumeUser.direction ? ` · ${resumeUser.direction}` : ''}</>}
          headerExtra={
            <div className="ui-drawer-tabs" role="tablist" aria-label="Sections de la fiche">
              <button type="button" role="tab" aria-selected={resumeTab === 'profil'} onClick={() => setResumeTab('profil')}>Profil</button>
              <button type="button" role="tab" aria-selected={resumeTab === 'performance'} onClick={() => setResumeTab('performance')}>
                Performance {resumePerf && resumePerf.pending > 0 && <span className="ui-count">{resumePerf.pending}</span>}
              </button>
            </div>
          }
          footer={
            <>
              <button
                type="button"
                onClick={() => handleDelete(resumeUser, closeResume)}
                className="ui-btn ui-btn--danger-ghost"
                disabled={resumeUser.id === user?.id}
              >
                <FontAwesomeIcon icon={faTrash} aria-hidden="true" />
                Supprimer
              </button>
              <div className="ui-btn-row">
                <button
                  type="button"
                  onClick={() => { handleToggleActive(resumeUser.id, resumeUser.actif); closeResume(); }}
                  className="ui-btn ui-btn--secondary"
                  disabled={resumeUser.id === user?.id}
                >
                  <FontAwesomeIcon icon={resumeUser.actif ? faToggleOff : faToggleOn} aria-hidden="true" />
                  {resumeUser.actif ? 'Désactiver' : 'Activer'}
                </button>
                <button
                  type="button"
                  data-autofocus
                  onClick={() => { handleEdit(resumeUser); closeResume(); }}
                  className="ui-btn ui-btn--primary"
                >
                  <FontAwesomeIcon icon={faEdit} aria-hidden="true" />
                  Modifier
                </button>
              </div>
            </>
          }
        >
          {resumeTab === 'profil' ? (
            <div className="ui-stack">
              <div className="emp-profile-tags">
                {renderRoleBadge(resumeUser.role)}
                {renderStatus(resumeUser.actif)}
                {resumeUser.estSecrétaireDG && <span className="ui-badge ui-badge--accent">Secrétaire du DG</span>}
                {isTestAccount(resumeUser) && <span className="ui-badge">Compte de test</span>}
              </div>
              <dl className="ui-desc">
                <div><dt><FontAwesomeIcon icon={faEnvelope} aria-hidden="true" /> E-mail</dt><dd>{resumeUser.email}</dd></div>
                <div><dt><FontAwesomeIcon icon={faSitemap} aria-hidden="true" /> Direction</dt><dd>{resumeUser.direction || '—'}</dd></div>
                <div><dt><FontAwesomeIcon icon={faBriefcase} aria-hidden="true" /> Service</dt><dd>{resumeUser.service || '—'}</dd></div>
                {resumeUser.entiteId && (
                  <div><dt><FontAwesomeIcon icon={faSitemap} aria-hidden="true" /> Organigramme</dt><dd>{entiteOrganisationnelleService.getEntityHierarchy(resumeUser.entiteId).map((e) => e.nom).join(' → ') || '—'}</dd></div>
                )}
                <div><dt><FontAwesomeIcon icon={faShieldAlt} aria-hidden="true" /> Rôle</dt><dd>{roleLabel(resumeUser.role)} <span className="ui-muted">— {ROLE_META[resumeUser.role]?.description}</span></dd></div>
                <div><dt><FontAwesomeIcon icon={faCalendarDays} aria-hidden="true" /> Créé le</dt><dd>{formatDate(resumeUser.dateCreation)}</dd></div>
              </dl>
              {progressAvailable && (
                <button type="button" className="emp-perf-teaser" onClick={() => setResumeTab('performance')}>
                  <span>
                    <strong>{resumePerf?.responseRate == null ? 'Aucune tâche' : `${resumePerf.responseRate} % de réponse`}</strong>
                    <span className="ui-muted">{resumePerf ? `${resumePerf.answered}/${resumePerf.assigned} tâches · délai médian ${formatDelay(resumePerf.medianResponseHours)} · dernière activité ${relativeTime(resumePerf.lastActivity, now)}` : 'Aucune tâche assignée pour le moment.'}</span>
                  </span>
                  <FontAwesomeIcon icon={faArrowRight} aria-hidden="true" />
                </button>
              )}
            </div>
          ) : (
            laravelApiService.isConfigured()
              ? <PersonPerformance userId={resumeUser.id} live={live} now={now} />
              : <p className="ui-hint">Le suivi nécessite la connexion à l’API.</p>
          )}
        </AccessibleDialog>
      )}

      {/* Drawer : génération de comptes de test */}
      {showGenerateModal && (
        <AccessibleDialog
          size="sm"
          onClose={closeGenerate}
          closeDisabled={generating}
          icon={<FontAwesomeIcon icon={faFlask} />}
          title="Générer des comptes de test"
          description="Répartition automatique sur les entités de l’organigramme."
          footer={
            <>
              <button type="button" onClick={closeGenerate} disabled={generating} className="ui-btn ui-btn--secondary">
                Annuler
              </button>
              <button
                type="button"
                onClick={async () => {
                  setGenerating(true);
                  try {
                    const result = await adminService.generateTestUsers(generateCount);
                    notify(`${result.created} comptes de test créés${result.errors > 0 ? `, ${result.errors} erreurs` : ''}.`, result.errors > 0 ? 'error' : 'ok');
                    loadUsers();
                    setShowGenerateModal(false);
                    setGenerateAck(false);
                    setGenerateCount(300);
                  } catch (e) {
                    console.error(e);
                    notify('Erreur lors de la génération', 'error');
                  } finally {
                    setGenerating(false);
                  }
                }}
                disabled={generating || !generateAck}
                className="ui-btn ui-btn--primary"
              >
                {generating
                  ? <><FontAwesomeIcon icon={faSpinner} spin aria-hidden="true" /> Génération…</>
                  : <><FontAwesomeIcon icon={faUserPlus} aria-hidden="true" /> Générer {generateCount}</>}
              </button>
            </>
          }
        >
          <div className="ui-stack">
            <p className="ui-alert ui-alert--warning">
              <FontAwesomeIcon icon={faTriangleExclamation} aria-hidden="true" />
              <span>
                Les comptes sont créés dans la <strong>base de données réelle</strong> de l’application : ils apparaîtront dans l’annuaire et l’organigramme. Supprimez-les ensuite avec « Nettoyage des comptes ».
              </span>
            </p>
            <div className="ui-field">
              <label className="ui-label" htmlFor={`${uid}-gencount`}>Nombre de comptes (1 à 1 000)</label>
              <input
                id={`${uid}-gencount`}
                type="number"
                min={1}
                max={1000}
                value={generateCount}
                onChange={(e) => setGenerateCount(Math.max(1, Math.min(1000, parseInt(e.target.value) || 1)))}
                disabled={generating}
                className="ui-input"
              />
            </div>
            <div className="ui-alert ui-alert--info">
              <FontAwesomeIcon icon={faInfoCircle} aria-hidden="true" />
              <div>
                <strong>Répartition des rôles</strong>
                <ul>
                  <li>20 % Directeur</li>
                  <li>30 % Chef de service</li>
                  <li>50 % Agent</li>
                </ul>
              </div>
            </div>
            <label className="ui-check ui-check--card">
              <input
                type="checkbox"
                checked={generateAck}
                onChange={(e) => setGenerateAck(e.target.checked)}
                disabled={generating}
              />
              <span><strong>Je confirme vouloir créer {generateCount} comptes</strong><span className="ui-hint">Cette confirmation active le bouton « Générer ».</span></span>
            </label>
          </div>
        </AccessibleDialog>
      )}

      {confirm && <ConfirmDialog options={confirm} onClose={() => setConfirm(null)} />}
    </div>
  );
};

export default GestionUtilisateurs;
