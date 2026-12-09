import React, { useState, useEffect, useId } from 'react';
import ExcelJS from 'exceljs';
import { adminService } from '../../services/adminService';
import { userService } from '../../services/userService';
import { laravelApiService } from '../../services/laravelApiService';
import { entiteOrganisationnelleService } from '../../services/entiteOrganisationnelleService';
import { useAuth } from '../../context/AuthContext';
import AccessibleDialog from '../../components/ui/AccessibleDialog';
import ImportEmployesDialog from './ImportEmployesDialog';
import { organisationProgressService, DOSSIER_STATE_LABELS, PersonProgress, PersonDossiers } from '../../services/organisationProgressService';
import './gestion-utilisateurs.css';
import { Utilisateur, Role, EntiteOrganisationnelle } from '../../types';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {  
  faEdit, 
  faTrash, 
  faChevronLeft, 
  faChevronRight, 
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
  faChartLine,
  faTriangleExclamation,
  faFlask,
  faFileImport,
  faTableList,
  faGrip
} from '@fortawesome/free-solid-svg-icons';

/** Libellés et descriptions des rôles (affichage uniquement : les valeurs envoyées à l'API restent les codes). */
const ROLE_META: Record<Role, { label: string; description: string }> = {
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
const PREFS_KEY = 'armp.employes.affichage';
const readPrefs = (): { view: ViewMode; perPage: number; sort: SortKey } => {
  const fallback = { view: 'list' as ViewMode, perPage: 10, sort: 'nom-asc' as SortKey };
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
    return {
      view: raw.view === 'cards' ? 'cards' : 'list',
      perPage: [10, 25, 50, 100].includes(raw.perPage) ? raw.perPage : fallback.perPage,
      sort: ['nom-asc', 'nom-desc', 'recent', 'role', 'perf-desc', 'perf-asc', 'alertes'].includes(raw.sort) ? raw.sort : fallback.sort,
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
  const [currentPage, setCurrentPage] = useState(1);
  const [prefs] = useState(readPrefs);
  const [itemsPerPage, setItemsPerPage] = useState(prefs.perPage);
  const [viewMode, setViewMode] = useState<ViewMode>(prefs.view);
  const [sortBy, setSortBy] = useState<SortKey>(prefs.sort);
  const [showImport, setShowImport] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterRole, setFilterRole] = useState<Role | ''>('');
  const [filterStatut, setFilterStatut] = useState<'all' | 'actif' | 'inactif'>('all');
  const [filterDirection, setFilterDirection] = useState('');
  const [exporting, setExporting] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [generateCount, setGenerateCount] = useState(300);
  const [loading, setLoading] = useState(true);
  const [showBulkRoleModal, setShowBulkRoleModal] = useState(false);
  const [bulkNewRole, setBulkNewRole] = useState<Role | ''>('');
  const [bulkActionLoading, setBulkActionLoading] = useState(false);
  const [generateAck, setGenerateAck] = useState(false);
  // Suivi de la performance (lecture seule, même source que l'organigramme)
  const [progressByUser, setProgressByUser] = useState<Map<string, PersonProgress>>(new Map());
  const [progressState, setProgressState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [filterSuivi, setFilterSuivi] = useState<'all' | 'alert' | 'none'>('all');
  const [personDossiers, setPersonDossiers] = useState<PersonDossiers | null>(null);
  const [dossiersPage, setDossiersPage] = useState(1);
  const [dossiersError, setDossiersError] = useState('');

  useEffect(() => {
    loadUsers();
  }, [user]);

  useEffect(() => {
    if (!user || !laravelApiService.isConfigured()) return;
    const controller = new AbortController();
    setProgressState('loading');
    organisationProgressService
      .getSummary(controller.signal)
      .then((summary) => {
        setProgressByUser(new Map((summary?.people || []).map((p) => [p.userId, p])));
        setProgressState('ready');
      })
      .catch((e) => {
        if ((e as Error).name !== 'AbortError') setProgressState('error');
      });
    return () => controller.abort();
  }, [user]);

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

  const handleExportIdentifiants = async () => {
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
        ...(progressState === 'ready'
          ? [
              { header: 'Dossiers confiés', key: 'suiviConfies', width: 16 },
              { header: 'Dossiers traités', key: 'suiviTraites', width: 16 },
              { header: 'En retard', key: 'suiviRetard', width: 12 },
              { header: 'Bloqués', key: 'suiviBloques', width: 12 },
              { header: 'Taux de traitement (%)', key: 'suiviTaux', width: 22 }
            ]
          : [])
      ];

      users.forEach((u) => {
        worksheet.addRow({
          nom: u.nom,
          email: u.email,
          role: u.role.replace('_', ' '),
          direction: u.direction || '',
          service: u.service || '',
          statut: u.actif ? 'Actif' : 'Inactif',
          dateCreation: u.dateCreation
            ? new Date(u.dateCreation).toLocaleString()
            : '',
          ...(progressState === 'ready'
            ? {
                suiviConfies: progressByUser.get(u.id)?.assigned ?? 0,
                suiviTraites: progressByUser.get(u.id)?.processed ?? 0,
                suiviRetard: progressByUser.get(u.id)?.late ?? 0,
                suiviBloques: progressByUser.get(u.id)?.blocked ?? 0,
                suiviTaux: progressByUser.get(u.id)?.performance ?? ''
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
      alert('Erreur lors de la génération du fichier des identifiants.');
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

  const handleDelete = async (id: string, nom?: string): Promise<boolean> => {
    const cible = nom ? `le compte de ${nom}` : 'ce compte';
    if (window.confirm(`Supprimer définitivement ${cible} ? Cette action est irréversible.`)) {
      try {
        await adminService.deleteUser(id);
        await loadUsers();
        setSelectedUsers(new Set());
        return true;
      } catch (e) {
        alert((e as Error)?.message || 'Erreur lors de la suppression');
      }
    }
    return false;
  };

  const handleToggleActive = async (id: string, currentStatus: boolean) => {
    const userToUpdate = users.find(u => u.id === id);
    if (userToUpdate) {
      try {
        await adminService.updateUser(id, { ...userToUpdate, actif: !currentStatus });
        await loadUsers();
      } catch (e) {
        alert((e as Error)?.message || 'Erreur lors de la mise à jour');
      }
    }
  };

  const handleSelectAll = () => {
    if (selectedUsers.size === paginatedUsers.length) {
      setSelectedUsers(new Set());
    } else {
      setSelectedUsers(new Set(paginatedUsers.map(u => u.id)));
    }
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
      alert(`${done} utilisateur(s) mis à jour avec le rôle ${bulkNewRole.replace('_', ' ')}.`);
    } catch (e) {
      alert((e as Error)?.message || 'Erreur lors de la mise à jour des rôles.');
    } finally {
      setBulkActionLoading(false);
    }
  };

  const handleBulkSetActif = async (actif: boolean) => {
    if (selectedUsers.size === 0) return;
    const toUpdate = selectedUsersList.filter(u => u.actif !== actif && u.role !== Role.SUPER_ADMIN && u.id !== user?.id);
    if (toUpdate.length === 0) {
      alert(actif ? 'Aucun utilisateur inactif dans la sélection.' : 'Aucun utilisateur actif à désactiver (ou sélection protégée).');
      return;
    }
    if (!window.confirm(`${actif ? 'Activer' : 'Désactiver'} ${toUpdate.length} utilisateur(s) ?`)) return;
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
      alert(`${done} utilisateur(s) ${actif ? 'activé(s)' : 'désactivé(s)'}.`);
    } catch (e) {
      alert((e as Error)?.message || 'Erreur.');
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

  // Filtrage et recherche
  const filteredUsers = users.filter(user => {
    const matchesSearch = searchTerm === '' || 
      user.nom.toLowerCase().includes(searchTerm.toLowerCase()) ||
      user.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (user.direction && user.direction.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (user.service && user.service.toLowerCase().includes(searchTerm.toLowerCase()));

    const matchesRole = filterRole === '' || user.role === filterRole;
    const matchesStatut = filterStatut === 'all' || 
      (filterStatut === 'actif' && user.actif) ||
      (filterStatut === 'inactif' && !user.actif);
    const matchesDirection = filterDirection === '' || user.direction === filterDirection;
    const suivi = progressByUser.get(user.id);
    const matchesSuivi = filterSuivi === 'all' ||
      (filterSuivi === 'alert' && !!suivi && (suivi.late > 0 || suivi.blocked > 0)) ||
      (filterSuivi === 'none' && (!suivi || suivi.assigned === 0));

    return matchesSearch && matchesRole && matchesStatut && matchesDirection && matchesSuivi;
  });

  // Pagination
  const collator = new Intl.Collator('fr', { sensitivity: 'base' });
  const perf = (id: string) => progressByUser.get(id)?.performance ?? -1;
  const alerts = (id: string) => { const p = progressByUser.get(id); return p ? p.late + p.blocked : 0; };
  filteredUsers.sort((a, b) => {
    switch (sortBy) {
      case 'nom-desc': return collator.compare(b.nom, a.nom);
      case 'recent': return new Date(b.dateCreation || 0).getTime() - new Date(a.dateCreation || 0).getTime();
      case 'role': return ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) || collator.compare(a.nom, b.nom);
      case 'perf-desc': return perf(b.id) - perf(a.id) || collator.compare(a.nom, b.nom);
      case 'perf-asc': return (perf(a.id) < 0 ? 101 : perf(a.id)) - (perf(b.id) < 0 ? 101 : perf(b.id)) || collator.compare(a.nom, b.nom);
      case 'alertes': return alerts(b.id) - alerts(a.id) || collator.compare(a.nom, b.nom);
      default: return collator.compare(a.nom, b.nom);
    }
  });

  useEffect(() => {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify({ view: viewMode, perPage: itemsPerPage, sort: sortBy })); } catch { /* stockage indisponible */ }
  }, [viewMode, itemsPerPage, sortBy]);

  const totalPages = Math.ceil(filteredUsers.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const paginatedUsers = filteredUsers.slice(startIndex, endIndex);

  const goToPage = (page: number) => {
    setCurrentPage(Math.max(1, Math.min(page, totalPages)));
  };

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, filterRole, filterStatut, filterDirection, filterSuivi, sortBy, itemsPerPage]);

  const uniqueDirections = Array.from(new Set(users.map(u => u.direction).filter(Boolean))) as string[];

  // Stats rapides
  const activeUsers = users.filter(u => u.actif).length;
  const inactiveUsers = users.filter(u => !u.actif).length;

  /** Un seul Directeur général autorisé : on masque le rôle DG en création si un DG existe, et en édition sauf pour l'utilisateur DG actuel. */
  const existingDG = users.find(u => u.role === Role.DIRECTEUR_GENERAL);
  const canChooseDirecteurGeneral = !existingDG || (editingUser?.id === existingDG.id);

  const uid = useId();
  const noun = employeeDirectory ? 'employé' : 'utilisateur';
  const Noun = employeeDirectory ? 'Employé' : 'Utilisateur';
  const plural = (n: number, word: string) => `${word}${n > 1 ? 's' : ''}`;
  const emailInvalid = !!formData.email && !formData.email.includes('@');
  const progressAvailable = progressState === 'ready';
  const pageIds = paginatedUsers.map((u) => u.id);
  const selectedOnPage = pageIds.filter((id) => selectedUsers.has(id)).length;
  const hasActiveFilters = !!(searchTerm || filterRole || filterStatut !== 'all' || filterDirection || filterSuivi !== 'all');

  const openResume = (u: Utilisateur) => {
    setSelectedUserForResume(u);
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

  // Dossiers de la personne ouverte dans la fiche (suivi de la performance)
  const resumeUserId = showResumeModal ? selectedUserForResume?.id : undefined;
  useEffect(() => {
    setDossiersPage(1);
  }, [resumeUserId]);
  useEffect(() => {
    if (!resumeUserId || !laravelApiService.isConfigured()) {
      setPersonDossiers(null);
      return;
    }
    const controller = new AbortController();
    setPersonDossiers(null);
    setDossiersError('');
    organisationProgressService
      .getPersonDossiers(resumeUserId, dossiersPage, controller.signal)
      .then(setPersonDossiers)
      .catch((e) => {
        if ((e as Error).name !== 'AbortError') setDossiersError((e as Error).message);
      });
    return () => controller.abort();
  }, [resumeUserId, dossiersPage]);

  const formatDate = (value?: string | Date) => {
    if (!value) return '—';
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  };

  const renderRoleBadge = (role: Role) => (
    <span className="staff-role" data-role={role}>{roleLabel(role)}</span>
  );

  const renderStatus = (actif: boolean) => (
    <span className={`staff-status ${actif ? 'is-active' : ''}`}>
      <span className={`staff-dot ${actif ? 'staff-dot--active' : ''}`} aria-hidden="true" />
      {actif ? 'Actif' : 'Inactif'}
    </span>
  );

  const renderSuivi = (userId: string) => {
    if (!progressAvailable) {
      return <span className="staff-empty-value">{progressState === 'loading' ? 'Chargement…' : '—'}</span>;
    }
    const p = progressByUser.get(userId);
    if (!p || p.assigned === 0) return <span className="staff-empty-value">Aucun dossier confié</span>;
    return (
      <div className="staff-suivi">
        <div className="staff-suivi-head">
          <strong>{p.performance != null ? `${p.performance} %` : '—'}</strong>
          <span>{p.processed}/{p.assigned} traités</span>
        </div>
        <progress value={p.performance || 0} max={100} aria-label={`Taux de traitement : ${p.performance ?? 0} %`} />
        {(p.late > 0 || p.blocked > 0) && (
          <div className="staff-meta">
            {p.late > 0 && <span className="staff-alert staff-alert--late">{p.late} en retard</span>}
            {p.blocked > 0 && <span className="staff-alert staff-alert--blocked">{p.blocked} {plural(p.blocked, 'bloqué')}</span>}
          </div>
        )}
      </div>
    );
  };

  const stepFooter = (
    <>
      <button
        type="button"
        onClick={currentStep === 1 ? resetForm : prevStep}
        className="workspace-button secondary"
      >
        <FontAwesomeIcon icon={faChevronLeft} aria-hidden="true" />
        {currentStep === 1 ? 'Annuler' : 'Précédent'}
      </button>
      <div className="workspace-actions">
        {currentStep < formSteps.length ? (
          <button type="button" onClick={nextStep} disabled={!canGoToNextStep()} className="workspace-button">
            Suivant
            <FontAwesomeIcon icon={faArrowRight} aria-hidden="true" />
          </button>
        ) : (
          <button type="button" onClick={handleSubmit} className="workspace-button staff-btn-success">
            <FontAwesomeIcon icon={faCheck} aria-hidden="true" />
            {editingUser ? 'Enregistrer' : 'Créer'}
          </button>
        )}
      </div>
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

  const resumeProgress = selectedUserForResume ? progressByUser.get(selectedUserForResume.id) : undefined;

  return (
    <div className="workspace-page staff-page">
      {/* En-tête — langage « workspace » */}
      <header className="workspace-heading">
        <div>
          <p className="workspace-eyebrow">Administration</p>
          <h1>{employeeDirectory ? 'Employés de l’ARMP' : 'Gestion des utilisateurs'}</h1>
          <p className="workspace-description">
            {employeeDirectory
              ? 'Annuaire des agents : comptes, rôles, place dans l’organigramme et suivi du traitement des dossiers.'
              : 'Comptes, rôles et accès — vue centralisée.'}
          </p>
        </div>
        <dl className="staff-stats" aria-label="Synthèse des comptes">
          <div className="staff-stat">
            <dt>{plural(activeUsers, 'actif')}</dt>
            <dd><span className="staff-dot staff-dot--active" aria-hidden="true" /> {activeUsers}</dd>
          </div>
          <div className="staff-stat">
            <dt>{plural(inactiveUsers, 'inactif')}</dt>
            <dd><span className="staff-dot" aria-hidden="true" /> {inactiveUsers}</dd>
          </div>
          {progressAvailable && (
            <div className="staff-stat">
              <dt>avec retard ou blocage</dt>
              <dd>{users.filter((u) => { const p = progressByUser.get(u.id); return !!p && (p.late > 0 || p.blocked > 0); }).length}</dd>
            </div>
          )}
        </dl>
      </header>

      {/* Actions principales */}
      <div className="staff-toolbar">
        <div className="workspace-actions">
          <button
            type="button"
            onClick={() => {
              resetForm();
              setShowForm(true);
            }}
            className="workspace-button"
          >
            <FontAwesomeIcon icon={faUserPlus} aria-hidden="true" />
            {employeeDirectory ? 'Ajouter un employé' : 'Nouvel utilisateur'}
          </button>
          <button type="button" onClick={() => setShowImport(true)} className="workspace-button secondary">
            <FontAwesomeIcon icon={faFileImport} aria-hidden="true" />
            Importer
          </button>
          <button
            type="button"
            onClick={handleExportIdentifiants}
            disabled={users.length === 0 || exporting}
            className="workspace-button secondary"
          >
            <FontAwesomeIcon icon={exporting ? faSpinner : faFileExport} spin={exporting} aria-hidden="true" />
            {exporting ? 'Export…' : 'Exporter (Excel)'}
          </button>
        </div>
        <button type="button" onClick={() => setShowGenerateModal(true)} className="staff-quiet-button">
          <FontAwesomeIcon icon={faFlask} aria-hidden="true" />
          Générer des comptes de test
        </button>
      </div>

      <section className="workspace-surface" aria-label={employeeDirectory ? 'Liste des employés' : 'Liste des utilisateurs'}>
        {/* Recherche et filtres */}
        <div className="staff-filters" role="search">
          <div className="staff-field">
            <label className="staff-label" htmlFor={`${uid}-q`}>Rechercher</label>
            <div className="staff-search">
              <FontAwesomeIcon icon={faSearch} aria-hidden="true" />
              <input
                id={`${uid}-q`}
                type="search"
                placeholder="Nom, e-mail, direction, service…"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="staff-input"
              />
              {searchTerm && (
                <button type="button" onClick={() => setSearchTerm('')} className="staff-search-clear" aria-label="Effacer la recherche">
                  <FontAwesomeIcon icon={faTimes} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
          <div className="staff-field">
            <label className="staff-label" htmlFor={`${uid}-frole`}>Rôle</label>
            <select id={`${uid}-frole`} value={filterRole} onChange={(e) => setFilterRole(e.target.value as Role | '')} className="staff-select">
              <option value="">Tous les rôles</option>
              {Object.values(Role).map(role => (
                <option key={role} value={role}>{roleLabel(role)}</option>
              ))}
            </select>
          </div>
          <div className="staff-field">
            <label className="staff-label" htmlFor={`${uid}-fstat`}>Statut</label>
            <select id={`${uid}-fstat`} value={filterStatut} onChange={(e) => setFilterStatut(e.target.value as 'all' | 'actif' | 'inactif')} className="staff-select">
              <option value="all">Tous les statuts</option>
              <option value="actif">Actifs</option>
              <option value="inactif">Inactifs</option>
            </select>
          </div>
          <div className="staff-field">
            <label className="staff-label" htmlFor={`${uid}-fdir`}>Direction</label>
            <select id={`${uid}-fdir`} value={filterDirection} onChange={(e) => setFilterDirection(e.target.value)} className="staff-select">
              <option value="">Toutes les directions</option>
              {uniqueDirections.map(dir => (
                <option key={dir} value={dir}>{dir}</option>
              ))}
            </select>
          </div>
          <div className="staff-field">
            <label className="staff-label" htmlFor={`${uid}-fsuivi`}>Suivi des dossiers</label>
            <select
              id={`${uid}-fsuivi`}
              value={filterSuivi}
              onChange={(e) => setFilterSuivi(e.target.value as 'all' | 'alert' | 'none')}
              className="staff-select"
              disabled={!progressAvailable}
            >
              <option value="all">Tous</option>
              <option value="alert">Avec retard ou blocage</option>
              <option value="none">Aucun dossier confié</option>
            </select>
          </div>
        </div>
        <div className="staff-results">
          <div className="staff-results-count">
          <p aria-live="polite">
            <strong>{filteredUsers.length}</strong> {plural(filteredUsers.length, noun)} {plural(filteredUsers.length, 'trouvé')}
            {progressState === 'error' && <span> · suivi des dossiers indisponible</span>}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setFilterRole('');
                setFilterStatut('all');
                setFilterDirection('');
                setFilterSuivi('all');
              }}
              className="staff-link-button"
            >
              <FontAwesomeIcon icon={faTimes} aria-hidden="true" />
              Réinitialiser les filtres
            </button>
          )}
          </div>
          <div className="staff-view-controls">
            <label className="staff-inline-field">
              <span>Trier par</span>
              <select value={sortBy} onChange={(e) => setSortBy(e.target.value as SortKey)} className="staff-select staff-select--compact">
                <option value="nom-asc">Nom (A → Z)</option>
                <option value="nom-desc">Nom (Z → A)</option>
                <option value="recent">Plus récents</option>
                <option value="role">Rôle (hiérarchie)</option>
                {progressAvailable && <option value="perf-desc">Taux de traitement (meilleur)</option>}
                {progressAvailable && <option value="perf-asc">Taux de traitement (à suivre)</option>}
                {progressAvailable && <option value="alertes">Retards et blocages</option>}
              </select>
            </label>
            <label className="staff-inline-field">
              <span>Par page</span>
              <select value={itemsPerPage} onChange={(e) => setItemsPerPage(Number(e.target.value))} className="staff-select staff-select--compact">
                {[10, 25, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <div className="staff-segmented" role="group" aria-label="Mode d’affichage">
              <button type="button" aria-pressed={viewMode === 'list'} onClick={() => setViewMode('list')} title="Affichage en liste">
                <FontAwesomeIcon icon={faTableList} aria-hidden="true" />
                <span>Liste</span>
              </button>
              <button type="button" aria-pressed={viewMode === 'cards'} onClick={() => setViewMode('cards')} title="Affichage en cartes">
                <FontAwesomeIcon icon={faGrip} aria-hidden="true" />
                <span>Cartes</span>
              </button>
            </div>
          </div>
        </div>

        {/* Actions groupées */}
        {selectedUsers.size > 0 && (
          <div className="staff-bulkbar" role="region" aria-label="Actions sur la sélection">
            <p aria-live="polite">
              {selectedUsers.size} {plural(selectedUsers.size, noun)} {plural(selectedUsers.size, 'sélectionné')}
            </p>
            <div className="workspace-actions">
              <button type="button" onClick={() => { setBulkNewRole(''); setShowBulkRoleModal(true); }} disabled={bulkActionLoading} className="workspace-button">
                <FontAwesomeIcon icon={faShieldAlt} aria-hidden="true" />
                Changer le rôle
              </button>
              <button type="button" onClick={() => handleBulkSetActif(true)} disabled={bulkActionLoading} className="workspace-button secondary">
                <FontAwesomeIcon icon={faToggleOn} aria-hidden="true" />
                Activer
              </button>
              <button type="button" onClick={() => handleBulkSetActif(false)} disabled={bulkActionLoading} className="workspace-button secondary">
                <FontAwesomeIcon icon={faToggleOff} aria-hidden="true" />
                Désactiver
              </button>
              <button type="button" onClick={() => setSelectedUsers(new Set())} className="staff-link-button">
                Désélectionner tout
              </button>
            </div>
          </div>
        )}

        {/* Tableau */}
        <div className="staff-table-wrap" aria-busy={loading}>
          {loading && (
            <div className="staff-loading" role="status">
              <FontAwesomeIcon icon={faSpinner} spin aria-hidden="true" />
              Chargement des {noun}s…
            </div>
          )}
          {viewMode === 'cards' ? (
            <>
              <div className="staff-cards-head">
                <label className="staff-check-hit staff-check-hit--wide">
                  <input
                    type="checkbox"
                    className="staff-checkbox"
                    ref={(el) => { if (el) el.indeterminate = selectedOnPage > 0 && selectedOnPage < pageIds.length; }}
                    checked={selectedUsers.size === paginatedUsers.length && paginatedUsers.length > 0}
                    onChange={handleSelectAll}
                  />
                  <span>Sélectionner tous les comptes de cette page</span>
                </label>
              </div>
              {paginatedUsers.length > 0 ? (
                <ul className="staff-cards" aria-label={employeeDirectory ? 'Employés' : 'Utilisateurs'}>
                  {paginatedUsers.map((u) => (
                    <li key={u.id} className={`staff-card ${selectedUsers.has(u.id) ? 'is-selected' : ''} ${u.actif ? '' : 'is-inactive'}`}>
                      <div className="staff-card-top">
                        <label className="staff-check-hit">
                          <input
                            type="checkbox"
                            className="staff-checkbox"
                            checked={selectedUsers.has(u.id)}
                            onChange={() => handleSelectUser(u.id)}
                            aria-label={`Sélectionner ${u.nom}`}
                          />
                        </label>
                        {renderStatus(u.actif)}
                        <button
                          type="button"
                          className="staff-icon-button"
                          onClick={() => handleEdit(u)}
                          aria-label={`Modifier ${u.nom}`}
                          title="Modifier"
                        >
                          <FontAwesomeIcon icon={faEdit} aria-hidden="true" />
                        </button>
                      </div>
                      <div className="staff-card-identity">
                        <span className="staff-avatar staff-avatar--lg" data-role={u.role} aria-hidden="true">{initials(u.nom)}</span>
                        <div className="min-w-0">
                          <h3 className="staff-card-name">
                            <button type="button" className="staff-name" onClick={() => openResume(u)}>
                              {u.nom}
                            </button>
                          </h3>
                          <p className="staff-email">{u.email}</p>
                        </div>
                      </div>
                      <div className="staff-meta">
                        {renderRoleBadge(u.role)}
                        {u.estSecrétaireDG && <span className="staff-flag">Secrétaire du DG</span>}
                      </div>
                      <dl className="staff-card-facts">
                        <div>
                          <dt>Direction</dt>
                          <dd>{u.direction || <span className="staff-empty-value">Non affecté</span>}</dd>
                        </div>
                        <div>
                          <dt>Service</dt>
                          <dd>{u.service || <span className="staff-empty-value">—</span>}</dd>
                        </div>
                      </dl>
                      <div className="staff-card-suivi">
                        <span className="staff-card-suivi-label">Suivi des dossiers</span>
                        {renderSuivi(u.id)}
                      </div>
                      <button type="button" className="staff-card-open" onClick={() => openResume(u)} aria-label={`Ouvrir la fiche de ${u.nom}`}>
                        Voir la fiche
                        <FontAwesomeIcon icon={faArrowRight} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="staff-empty">
                  <FontAwesomeIcon icon={faUsers} aria-hidden="true" />
                  <strong>{loading ? 'Chargement…' : `Aucun ${noun} trouvé`}</strong>
                  {!loading && (hasActiveFilters ? 'Modifiez ou réinitialisez les filtres.' : `Ajoutez un premier ${noun}.`)}
                </div>
              )}
            </>
          ) : (
          <table className="staff-table">
            <caption className="sr-only">
              {employeeDirectory ? 'Employés de l’ARMP' : 'Utilisateurs'} — page {currentPage} sur {Math.max(totalPages, 1)}. Ouvrez une fiche en activant le nom.
            </caption>
            <thead>
              <tr>
                <th scope="col" className="staff-check-cell">
                  <label className="staff-check-hit">
                    <input
                      type="checkbox"
                      className="staff-checkbox"
                      ref={(el) => { if (el) el.indeterminate = selectedOnPage > 0 && selectedOnPage < pageIds.length; }}
                      checked={selectedUsers.size === paginatedUsers.length && paginatedUsers.length > 0}
                      onChange={handleSelectAll}
                      aria-label="Sélectionner tous les comptes de cette page"
                    />
                  </label>
                </th>
                <th scope="col">{Noun}</th>
                <th scope="col" className="hidden lg:table-cell">Affectation</th>
                <th scope="col" className="hidden md:table-cell">Suivi des dossiers</th>
                <th scope="col">Statut</th>
                <th scope="col" className="staff-row-actions"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {paginatedUsers.length > 0 ? (
                paginatedUsers.map((u) => (
                  <tr
                    key={u.id}
                    className={selectedUsers.has(u.id) ? 'is-selected' : undefined}
                    onClick={() => openResume(u)}
                  >
                    <td className="staff-check-cell" onClick={(e) => e.stopPropagation()}>
                      <label className="staff-check-hit">
                        <input
                          type="checkbox"
                          className="staff-checkbox"
                          checked={selectedUsers.has(u.id)}
                          onChange={() => handleSelectUser(u.id)}
                          aria-label={`Sélectionner ${u.nom}`}
                        />
                      </label>
                    </td>
                    <td>
                      <div className="staff-person">
                        <span className="staff-avatar" data-role={u.role} aria-hidden="true">{initials(u.nom)}</span>
                        <div className="min-w-0">
                          <button
                            type="button"
                            className="staff-name"
                            onClick={(e) => { e.stopPropagation(); openResume(u); }}
                          >
                            {u.nom}
                          </button>
                          <p className="staff-email">{u.email}</p>
                          <div className="staff-meta">
                            {renderRoleBadge(u.role)}
                            {u.estSecrétaireDG && <span className="staff-flag">Secrétaire du DG</span>}
                          </div>
                          {(u.direction || u.service) && (
                            <p className="staff-assign-inline lg:hidden">{[u.direction, u.service].filter(Boolean).join(' · ')}</p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="hidden lg:table-cell">
                      {u.direction || u.service ? (
                        <div className="staff-assign">
                          {u.direction && <div className="staff-assign-direction">{u.direction}</div>}
                          {u.service && <div className="staff-assign-service">{u.service}</div>}
                        </div>
                      ) : (
                        <span className="staff-empty-value">Non affecté</span>
                      )}
                    </td>
                    <td className="hidden md:table-cell">{renderSuivi(u.id)}</td>
                    <td>{renderStatus(u.actif)}</td>
                    <td className="staff-row-actions" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="staff-icon-button"
                        onClick={() => handleEdit(u)}
                        aria-label={`Modifier ${u.nom}`}
                        title="Modifier"
                      >
                        <FontAwesomeIcon icon={faEdit} aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="staff-empty">
                    <FontAwesomeIcon icon={faUsers} aria-hidden="true" />
                    <strong>{loading ? 'Chargement…' : `Aucun ${noun} trouvé`}</strong>
                    {!loading && (hasActiveFilters ? 'Modifiez ou réinitialisez les filtres.' : `Ajoutez un premier ${noun}.`)}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          )}
        </div>

        {/* Pagination — composant partagé de la liste des courriers */}
        {totalPages > 1 && (
          <nav className="courrier-pagination staff-pagination" aria-label="Pagination">
            <p className="courrier-page-summary">
              <strong>{startIndex + 1}</strong>–<strong>{Math.min(endIndex, filteredUsers.length)}</strong> sur {filteredUsers.length}
            </p>
            <div className="courrier-page-buttons">
              <button type="button" onClick={() => goToPage(currentPage - 1)} disabled={currentPage === 1} aria-label="Page précédente">
                <FontAwesomeIcon icon={faChevronLeft} aria-hidden="true" />
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => {
                if (page === 1 || page === totalPages || (page >= currentPage - 1 && page <= currentPage + 1)) {
                  return (
                    <button
                      type="button"
                      key={page}
                      onClick={() => goToPage(page)}
                      aria-current={currentPage === page ? 'page' : undefined}
                      aria-label={`Page ${page}`}
                    >
                      {page}
                    </button>
                  );
                } else if (page === currentPage - 2 || page === currentPage + 2) {
                  return <span key={page} className="courrier-page-ellipsis" aria-hidden="true">…</span>;
                }
                return null;
              })}
              <button type="button" onClick={() => goToPage(currentPage + 1)} disabled={currentPage === totalPages} aria-label="Page suivante">
                <FontAwesomeIcon icon={faChevronRight} aria-hidden="true" />
              </button>
            </div>
          </nav>
        )}
      </section>

      {/* Fenêtre création / modification (assistant en 3 étapes) */}
      {showForm && (
        <AccessibleDialog
          onClose={resetForm}
          icon={<FontAwesomeIcon icon={editingUser ? faEdit : faUserPlus} />}
          title={editingUser ? `Modifier ${editingUser.nom}` : (employeeDirectory ? 'Ajouter un employé' : 'Nouvel utilisateur')}
          description={`Étape ${currentStep} sur ${formSteps.length} · ${formSteps[currentStep - 1].description}`}
          closeOnBackdrop={false}
          headerExtra={
            <ol className="staff-steps" aria-label="Étapes">
              {formSteps.map((step) => (
                <li
                  key={step.id}
                  className={`staff-step ${currentStep === step.id ? 'is-current' : ''} ${currentStep > step.id ? 'is-done' : ''}`}
                  aria-current={currentStep === step.id ? 'step' : undefined}
                >
                  <span className="staff-step-index" aria-hidden="true">
                    {currentStep > step.id ? <FontAwesomeIcon icon={faCheck} /> : step.id}
                  </span>
                  <span className="staff-step-label">{step.title}</span>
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
            <p role="alert" className="staff-callout staff-callout--warning mt-4">
              <FontAwesomeIcon icon={faTriangleExclamation} aria-hidden="true" />
              <span>{submitError}</span>
            </p>
          )}
        </AccessibleDialog>
      )}

      {/* Fenêtre d'import Excel / CSV */}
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

      {/* Fenêtre action groupée : changer le rôle */}
      {showBulkRoleModal && (
        <AccessibleDialog
          size="md"
          onClose={closeBulkRole}
          closeDisabled={bulkActionLoading}
          icon={<FontAwesomeIcon icon={faShieldAlt} />}
          title="Changer le rôle"
          description={`${selectedUsers.size} ${plural(selectedUsers.size, noun)} ${plural(selectedUsers.size, 'sélectionné')}.`}
          footer={
            <div className="workspace-actions">
              <button type="button" onClick={closeBulkRole} disabled={bulkActionLoading} className="workspace-button secondary">
                Annuler
              </button>
              <button type="button" onClick={handleBulkChangeRole} disabled={!bulkNewRole || bulkActionLoading} className="workspace-button">
                {bulkActionLoading ? <><FontAwesomeIcon icon={faSpinner} spin aria-hidden="true" /> Application…</> : 'Appliquer'}
              </button>
            </div>
          }
        >
          <div className="staff-field">
            <label className="staff-label" htmlFor={`${uid}-bulkrole`}>Nouveau rôle</label>
            <select
              id={`${uid}-bulkrole`}
              data-autofocus
              value={bulkNewRole}
              onChange={(e) => setBulkNewRole((e.target.value || '') as Role | '')}
              className="staff-select"
            >
              <option value="">Sélectionner un rôle</option>
              {Object.values(Role)
                .filter(r => r !== Role.SUPER_ADMIN && (r !== Role.DIRECTEUR_GENERAL || !existingDG))
                .map(role => (
                  <option key={role} value={role}>{roleLabel(role)}</option>
                ))}
            </select>
            {bulkNewRole && <p className="staff-hint">{ROLE_META[bulkNewRole].description}</p>}
          </div>
        </AccessibleDialog>
      )}

      {/* Fiche détaillée */}
      {showResumeModal && selectedUserForResume && (
        <AccessibleDialog
          onClose={closeResume}
          icon={<FontAwesomeIcon icon={faUser} />}
          title={selectedUserForResume.nom}
          description={selectedUserForResume.email}
          footer={
            <>
              <button
                type="button"
                onClick={async () => {
                  const deleted = await handleDelete(selectedUserForResume.id, selectedUserForResume.nom);
                  if (deleted) closeResume();
                }}
                className="workspace-button staff-btn-danger"
              >
                <FontAwesomeIcon icon={faTrash} aria-hidden="true" />
                Supprimer
              </button>
              <div className="workspace-actions">
                <button
                  type="button"
                  onClick={() => { handleToggleActive(selectedUserForResume.id, selectedUserForResume.actif); closeResume(); }}
                  className="workspace-button secondary"
                >
                  <FontAwesomeIcon icon={selectedUserForResume.actif ? faToggleOff : faToggleOn} aria-hidden="true" />
                  {selectedUserForResume.actif ? 'Désactiver' : 'Activer'}
                </button>
                <button
                  type="button"
                  data-autofocus
                  onClick={() => { handleEdit(selectedUserForResume); closeResume(); }}
                  className="workspace-button"
                >
                  <FontAwesomeIcon icon={faEdit} aria-hidden="true" />
                  Modifier
                </button>
              </div>
            </>
          }
        >
          <div className="staff-form">
            <div className="staff-person">
              <span className="staff-avatar staff-avatar--lg" data-role={selectedUserForResume.role} aria-hidden="true">
                {initials(selectedUserForResume.nom)}
              </span>
              <div className="staff-meta">
                {renderRoleBadge(selectedUserForResume.role)}
                {renderStatus(selectedUserForResume.actif)}
                {selectedUserForResume.estSecrétaireDG && <span className="staff-flag">Secrétaire du DG</span>}
              </div>
            </div>

            <dl className="staff-detail-grid">
              <div>
                <dt>Direction</dt>
                <dd>{selectedUserForResume.direction || '—'}</dd>
              </div>
              <div>
                <dt>Service</dt>
                <dd>{selectedUserForResume.service || '—'}</dd>
              </div>
              {selectedUserForResume.entiteId && (
                <div className="is-wide">
                  <dt>Place dans l’organigramme</dt>
                  <dd>
                    {entiteOrganisationnelleService
                      .getEntityHierarchy(selectedUserForResume.entiteId)
                      .map((e) => e.nom)
                      .join(' → ') || '—'}
                  </dd>
                </div>
              )}
              <div>
                <dt>Statut</dt>
                <dd>{selectedUserForResume.actif ? 'Actif' : 'Inactif'}</dd>
              </div>
              <div>
                <dt>Créé le</dt>
                <dd>{formatDate(selectedUserForResume.dateCreation)}</dd>
              </div>
            </dl>

            {/* Suivi de la performance */}
            <section aria-labelledby={`${uid}-perf`}>
              <h3 id={`${uid}-perf`} className="staff-section-title">
                <FontAwesomeIcon icon={faChartLine} aria-hidden="true" /> Suivi du traitement des dossiers
              </h3>
              {!laravelApiService.isConfigured() ? (
                <p className="staff-hint">Le suivi nécessite la connexion à l’API.</p>
              ) : progressState === 'error' ? (
                <p className="staff-hint">Le suivi des dossiers est indisponible pour le moment.</p>
              ) : !resumeProgress || resumeProgress.assigned === 0 ? (
                <p className="staff-hint">{progressState === 'loading' ? 'Chargement du suivi…' : 'Aucun dossier confié dans votre périmètre.'}</p>
              ) : (
                <>
                  <div className="staff-perf">
                    <div className="staff-perf-rate">
                      <strong>{resumeProgress.performance != null ? `${resumeProgress.performance} %` : '—'}</strong>
                      <span>taux de traitement</span>
                      <progress value={resumeProgress.performance || 0} max={100} aria-label="Taux de traitement" />
                      <small>Dossiers traités ou archivés ÷ dossiers confiés</small>
                    </div>
                    <dl className="staff-perf-grid">
                      <div><dt>Confiés</dt><dd>{resumeProgress.assigned}</dd></div>
                      <div><dt>Traités</dt><dd>{resumeProgress.processed}</dd></div>
                      <div><dt>À terminer</dt><dd>{resumeProgress.remaining}</dd></div>
                      <div><dt>En cours</dt><dd>{resumeProgress.current}</dd></div>
                      <div className={resumeProgress.late > 0 ? 'is-late' : undefined}><dt>En retard</dt><dd>{resumeProgress.late}</dd></div>
                      <div className={resumeProgress.blocked > 0 ? 'is-blocked' : undefined}><dt>Bloqués</dt><dd>{resumeProgress.blocked}</dd></div>
                    </dl>
                  </div>

                  <h4 className="staff-subtitle">Dossiers</h4>
                  {dossiersError ? (
                    <p className="staff-hint">{dossiersError}</p>
                  ) : !personDossiers ? (
                    <p className="staff-hint" role="status">Chargement des dossiers…</p>
                  ) : personDossiers.items.length === 0 ? (
                    <p className="staff-hint">Aucun dossier à afficher.</p>
                  ) : (
                    <>
                      <ul className="staff-dossiers">
                        {personDossiers.items.map((d) => (
                          <li key={`${d.courrierId}-${d.step ?? ''}`} className={d.isBlocked ? 'is-blocked' : d.isLate ? 'is-late' : undefined}>
                            <div className="staff-dossier-head">
                              <span className="staff-dossier-ref">{d.reference || '—'}</span>
                              {d.isBlocked && <span className="staff-alert staff-alert--blocked">Bloqué</span>}
                              {!d.isBlocked && d.isLate && <span className="staff-alert staff-alert--late">En retard</span>}
                            </div>
                            <p className="staff-dossier-subject">{d.objet || 'Sans objet'}</p>
                            <p className="staff-dossier-meta">
                              {DOSSIER_STATE_LABELS[d.state] || d.state}
                              {d.step ? ` · ${d.step}` : ''}
                              {d.deadline ? ` · échéance ${formatDate(d.deadline)}` : ''}
                              {d.totalSteps > 0 ? ` · ${d.completedSteps}/${d.totalSteps} étapes` : ''}
                            </p>
                            {d.isBlocked && d.reason && <p className="staff-dossier-reason">Motif : {d.reason}</p>}
                          </li>
                        ))}
                      </ul>
                      {personDossiers.pagination.pages > 1 && (
                        <div className="staff-dossiers-nav">
                          <button type="button" className="workspace-button secondary" disabled={dossiersPage <= 1} onClick={() => setDossiersPage((p) => Math.max(1, p - 1))}>
                            <FontAwesomeIcon icon={faChevronLeft} aria-hidden="true" /> Précédents
                          </button>
                          <span>Page {personDossiers.pagination.page} sur {personDossiers.pagination.pages} · {personDossiers.pagination.total} dossiers</span>
                          <button type="button" className="workspace-button secondary" disabled={dossiersPage >= personDossiers.pagination.pages} onClick={() => setDossiersPage((p) => p + 1)}>
                            Suivants <FontAwesomeIcon icon={faChevronRight} aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </>
              )}
            </section>
          </div>
        </AccessibleDialog>
      )}

      {/* Fenêtre de génération de comptes de test */}
      {showGenerateModal && (
        <AccessibleDialog
          size="md"
          onClose={closeGenerate}
          closeDisabled={generating}
          icon={<FontAwesomeIcon icon={faFlask} />}
          title="Générer des comptes de test"
          description="Répartition automatique sur les entités de l’organigramme."
          footer={
            <div className="workspace-actions">
              <button type="button" onClick={closeGenerate} disabled={generating} className="workspace-button secondary">
                Annuler
              </button>
              <button
                type="button"
                onClick={async () => {
                  setGenerating(true);
                  try {
                    const result = await adminService.generateTestUsers(generateCount);
                    alert(`✅ ${result.created} utilisateurs créés${result.errors > 0 ? `\n⚠️ ${result.errors} erreurs` : ''}`);
                    loadUsers();
                    setShowGenerateModal(false);
                    setGenerateAck(false);
                    setGenerateCount(300);
                  } catch (e) {
                    console.error(e);
                    alert('Erreur lors de la génération');
                  } finally {
                    setGenerating(false);
                  }
                }}
                disabled={generating || !generateAck}
                className="workspace-button"
              >
                {generating
                  ? <><FontAwesomeIcon icon={faSpinner} spin aria-hidden="true" /> Génération…</>
                  : <><FontAwesomeIcon icon={faUserPlus} aria-hidden="true" /> Générer {generateCount}</>}
              </button>
            </div>
          }
        >
          <div className="staff-form">
            <p className="staff-callout staff-callout--warning">
              <FontAwesomeIcon icon={faTriangleExclamation} aria-hidden="true" />
              <span>
                Les comptes sont créés dans la <strong>base de données réelle</strong> de l’application : ils apparaîtront dans l’annuaire et l’organigramme. À réserver aux environnements de test.
              </span>
            </p>
            <div className="staff-field">
              <label className="staff-label" htmlFor={`${uid}-gencount`}>Nombre de comptes (1 à 1 000)</label>
              <input
                id={`${uid}-gencount`}
                type="number"
                min={1}
                max={1000}
                value={generateCount}
                onChange={(e) => setGenerateCount(Math.max(1, Math.min(1000, parseInt(e.target.value) || 1)))}
                disabled={generating}
                className="staff-input"
              />
              <p className="staff-hint">Répartition automatique sur directions, services, divisions, bureaux et cellules.</p>
            </div>
            <div className="staff-callout staff-callout--info">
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
            <label className="staff-toggle" htmlFor={`${uid}-genack`}>
              <span>
                <strong>Je confirme vouloir créer {generateCount} comptes</strong>
                <span className="staff-hint">Cette confirmation active le bouton « Générer ».</span>
              </span>
              <input
                id={`${uid}-genack`}
                type="checkbox"
                checked={generateAck}
                onChange={(e) => setGenerateAck(e.target.checked)}
                disabled={generating}
                className="staff-checkbox"
              />
            </label>
          </div>
        </AccessibleDialog>
      )}
    </div>
  );
};

export default GestionUtilisateurs;
