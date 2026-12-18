import {DurationPicker, type AnnotationClock} from '../components/AnnotationTimer';
import {annotationsForContext} from '../utils/annotationScope';
import {consultationDocument, selectCourrierDocument} from '../utils/courrierDocument';
import {courrierStatusGroup, courrierStatusLabel} from '../utils/courrierStatus';
import CourrierWorkflowPanel, { getCourrierAnnotationAccess, type AnnotationTargets } from '../components/courriers/CourrierWorkflowPanel';
import CourrierLifecycle from '../components/courriers/CourrierLifecycle';
import { unitName } from '../utils/courrierLifecycle';
import { UrgencyMeter } from '../components/courriers/CourrierQuickView';
import { formatFieldValue as formatPreviewValue, isUrgencyField, urgencyGauge } from '../utils/courrierPreview';
import { markCourrierRead } from '../services/courrierReadService';
import { courrierReferences, courrierSearchReferences } from '../utils/courrierReferences';
import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useParams, useNavigate, Link, useSearchParams, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { courrierService } from '../services/courrierService';
import { userService } from '../services/userService';
import { directionService } from '../services/directionService';
import { entiteOrganisationnelleService } from '../services/entiteOrganisationnelleService';
import { entiteTypeService } from '../services/entiteTypeService';
import { adminService } from '../services/adminService';

import { Courrier, Assignation, WorkflowEtape, WorkflowDecision, Role, Priorite, Utilisateur, CategorieFichier, TypeCourrier, SensCourrier, TypeEntiteOrganisationnelle, Annotation, StatutCourrier } from '../types';
import { categorieFichierService } from '../services/categorieFichierService';
import { laravelApiService } from '../services/laravelApiService';
import { formulaireCourrierService, FormStructure } from '../services/formulaireCourrierService';
import { taskCompletionService } from '../services/taskCompletionService';
import { realTimeTaskSyncService } from '../services/realTimeTaskSyncService';
import { generateAccusePdf } from '../services/accuseReceptionService';
import { notificationService } from '../services/notificationService';
import { simpleNotificationService } from '../services/simpleNotificationService';
import { store } from '../store/store';
import { fetchCourriers } from '../store/slices/courriersSlice';
import SearchableSelect from '../components/SearchableSelect';
import PdfAnnotator from '../components/PdfAnnotator';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

// Déclaration pour le gestionnaire de statut global
declare global {
  interface Window {
    courrierStatusManager?: {
      markAsOpened: (courrierId: string) => Promise<void>;
      markAsAnnotated: (courrierId: string) => Promise<void>;
      markAsInTreatment: (courrierId: string) => Promise<void>;
      markAsCompleted: (courrierId: string) => Promise<void>;
      updateStatus: (courrierId: string, action: 'OUVERTURE' | 'ANNOTATION' | 'TRAITEMENT' | 'TERMINE') => Promise<void>;
    };
  }
}
import { 
  faBuilding, 
  faUsers, 
  faLayerGroup,
  faFolder,
  faFolderOpen,
  faFolderPlus,
  faFile,
  faFileAlt,
  faFilePdf,
  faCommentDots,
  faFileWord,
  faFileExcel,
  faFilePowerpoint,
  faFileImage,
  faSearch,
  faPlus,
  faTimes,
  faEdit,
  faTrash,
  faDownload,
  faEye,
  faExternalLinkAlt,
  faList,
  faCheckDouble,
  faDiagramProject,
  faUserCheck,
  faClock,
  faXmark,
  faCheckCircle,
  faPlay,
  faTimesCircle,
  faCheck,
  faHourglassHalf,
  faArrowRight,
  faExclamationTriangle,
  faCircleCheck,
  faCodeBranch,
  faQuestion,
  faUpload,
  faCompass,
  faRoute,
  faChevronRight,
  faChevronDown,
  faEnvelope,
  faEnvelopeOpen,
  faInfoCircle,
  faUser,
  faLock,
  faCalendar,
  faTag,
  faAt,
  faPhone,
  faLink,
  faMapMarkerAlt,
  faGlobe,
  faExpand,
  faMagnifyingGlassMinus,
  faMagnifyingGlassPlus,
  faRotateLeft,
  faRotateRight,
  faSpinner,
  faFlag,
  faBolt,
  faSave,
  faCalendarAlt,
  faCrosshairs
} from '@fortawesome/free-solid-svg-icons';
import ReactQuill from 'react-quill';
import 'react-quill/dist/quill.snow.css';
import WordEditor from '../components/WordEditor';
import ExcelEditor from '../components/ExcelEditor';
import CustomDialog, { DialogOptions } from '../components/CustomDialog';
import { MaterialDateTimeField } from '../components/MaterialDateTimeField';

// Couleurs des statuts workflow (aligné Workflow.tsx)
const workflowStatusColors: Record<string, { bg: string; badge: string; icon: typeof faClock }> = {
  EN_ATTENTE: { bg: 'from-amber-400 to-amber-500', badge: 'bg-amber-100 text-amber-700', icon: faClock },
  EN_COURS: { bg: 'from-blue-500 to-blue-600', badge: 'bg-blue-100 text-blue-700', icon: faPlay },
  TERMINE: { bg: 'from-emerald-500 to-emerald-600', badge: 'bg-emerald-100 text-emerald-700', icon: faCheckCircle },
  REJETE: { bg: 'from-red-500 to-red-600', badge: 'bg-red-100 text-red-700', icon: faTimesCircle }
};

/** Formate une durée en heures en "X j Y h" ou "X h" ou "X min" */
function formatDureeHeures(heures: number): string {
  if (heures < 1/60) return '< 1 min';
  if (heures < 1) return `${Math.round(heures * 60)} min`;
  if (heures < 24) return `${Math.round(heures * 10) / 10} h`;
  const j = Math.floor(heures / 24);
  const h = Math.round((heures % 24) * 10) / 10;
  return h > 0 ? `${j} j ${h} h` : `${j} j`;
}

/** Pour une étape EN_COURS avec dateDebut + dureeEstimee : reste en ms (positif = dans le temps, négatif = retard) */
function getTempsRestantMs(etape: WorkflowEtape): number | null {
  if (etape.statut !== 'EN_COURS' || !etape.dateDebut || etape.dureeEstimee == null) return null;
  const debut = new Date(etape.dateDebut).getTime();
  const finPrevue = debut + etape.dureeEstimee * 60 * 60 * 1000;
  return finPrevue - Date.now();
}

/** Retourne "Dans le temps" | "En retard" pour une étape EN_COURS (ou null) */
function getDelaiLabel(etape: WorkflowEtape): 'Dans le temps' | 'En retard' | null {
  const restant = getTempsRestantMs(etape);
  if (restant === null) return null;
  return restant >= 0 ? 'Dans le temps' : 'En retard';
}

/** Libellé lisible du rôle */
function getRoleLabel(role: Role): string {
  const labels: Record<Role, string> = {
    [Role.COORDONNATEUR]: 'Coordonnateur',
    [Role.SUPER_ADMIN]: 'Super admin',
    [Role.SECRETAIRE]: 'Secrétaire',
    [Role.DIRECTEUR_GENERAL]: 'Directeur général',
    [Role.DIRECTEUR]: 'Directeur',
    [Role.CHEF_SERVICE]: 'Chef de service',
    [Role.AGENT]: 'Agent'
  };
  return labels[role] ?? role;
}

/** Direction, service ou sous-service de l'agent assigné (pour affichage) */
function getAgentEntiteLabel(u: Utilisateur): string | null {
  if (u.entiteId) {
    const entity = entiteOrganisationnelleService.getEntityById(u.entiteId);
    if (entity) {
      if (entity.type === 'sous-service') return `Sous-service : ${entity.nom}`;
      if (entity.type === 'service') return `Service : ${entity.nom}`;
      if (entity.type === 'direction_generale' || entity.type === 'direction') return `Direction : ${entity.nom}`;
      return entity.nom;
    }
  }
  if (u.direction && u.service) return `Direction : ${u.direction} — Service : ${u.service}`;
  if (u.service) return `Service : ${u.service}`;
  if (u.direction) return `Direction : ${u.direction}`;
  return null;
}

// ——— AR : idempotence au niveau session (module) ———
// Mémo des courriers pour lesquels un AR a été généré OU détecté durant la session.
// Empêche la régénération en boucle quand le composant est remonté (navigation
// aller/retour) avant que la détection des fichiers ne « rattrape » l'état.
const accuseGenSessionCache = new Set<string>();

type DetailCourrierProps = { previewOnly?: boolean };

const DetailCourrier: React.FC<DetailCourrierProps> = ({ previewOnly = false }) => {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const { key: navigationKey } = useLocation();
  const navigate = useNavigate();
  const { user, hasRole, authReady, locked } = useAuth();
  
  // États pour le courrier et les données associées
  const [courrier, setCourrier] = useState<Courrier | null>(null);
  const [workflows, setWorkflows] = useState<WorkflowEtape[]>([]);
  const [assignations, setAssignations] = useState<Assignation[]>([]);
  const [annotations, setAnnotations] = useState<Annotation[]>([]);

  // ——— P1 : Annotateur de documents (PDF, style Word/PDF) ———
  const [annotatorFile, setAnnotatorFile] = useState<CategorieFichier | null>(null);
  const [annotatorPage, setAnnotatorPage] = useState<number>(1);
  const [annotatorBlobUrl, setAnnotatorBlobUrl] = useState<string>('');
  const [annotatorLoading, setAnnotatorLoading] = useState<boolean>(false);
  const [annotatorError, setAnnotatorError] = useState<string | null>(null);
  const annotatorRequestRef = React.useRef(0);
  const openedAnnotationNavigationRef = React.useRef<string | null>(null);
  const [targets,setTargets] = useState<AnnotationTargets|null>(null);
  const [unitPath,setUnitPath] = useState<string[]>([]);
  const [agentId,setAgentId] = useState('');
  const [taskMinutes,setTaskMinutes]=useState(480);
  const [viewerStatus,setViewerStatus]=useState('');
  const [annotationClock,setAnnotationClock]=useState<AnnotationClock>();
  const [clockRevision,refreshClock]=React.useReducer((n:number)=>n+1,0);
  const [tracking,showTracking]=useState(searchParams.get('suivi')==='1');
  const [annTargetEntities, setAnnTargetEntities] = useState<Array<{ id: string; nom: string; type: string; responsableId?:string }>>([]);
  const [dossiersFichiers, setDossiersFichiers] = useState<CategorieFichier[]>([]);
  const [expandedDossiers, setExpandedDossiers] = useState<Set<string>>(new Set());
  const [showViewFileModal, setShowViewFileModal] = useState(false);
  const [viewFileData, setViewFileData] = useState<{ fichier: CategorieFichier; url: string; loadDone?: boolean } | null>(null);
  const [imagePreviewSize, setImagePreviewSize] = useState<{ w: number; h: number } | null>(null);
  const [imagePreviewZoom, setImagePreviewZoom] = useState(1);
  const [imagePreviewRotation, setImagePreviewRotation] = useState<0 | 90 | 180 | 270>(0);
  const [imagePreviewFit, setImagePreviewFit] = useState<'contain' | 'cover' | 'fill'>('contain');
  const [drawerFilterSelectionIds, setDrawerFilterSelectionIds] = useState<(string | null)[]>([]);
  const [currentStepIndex, setCurrentStepIndex] = useState(-1);
  const [showCurrentAnimation, setShowCurrentAnimation] = useState(false);
  const [loadingTasks, setLoadingTasks] = useState(false);
  const [loadingCourrier, setLoadingCourrier] = useState(true);
  const [tasksTimeline, setTasksTimeline] = useState<any[]>([]);
  const [drawerFilterEntityType, setDrawerFilterEntityType] = useState('ALL');
  const [drawerFilterEntityId, setDrawerFilterEntityId] = useState('ALL');
  const [services, setServices] = useState<any[]>([]);
  const [entities, setEntities] = useState<any[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editMode, setEditMode] = useState<'view' | 'edit' | false>(false);
  const [listCourriers, setListCourriers] = useState<any[]>([]);
  const [drawerSearch, setDrawerSearch] = useState('');
  const [extraFieldsConfig, setExtraFieldsConfig] = useState<any>(null);
  const [accuseGeneratedInSession, setAccuseGeneratedInSession] = useState(false);
  // Verrou anti-course : une seule génération d'AR à la fois pour ce courrier
  const accuseGenInFlight = React.useRef(false);
  const [isCourrierOrientedToDG, setIsCourrierOrientedToDG] = useState(false);
  const [isCourrierOrientedToDirector, setIsCourrierOrientedToDirector] = useState(false);
  // P11 — repli manuel du bouton d'orientation (destinataire non reconnu) : userId choisi

  const [showInlineAnnotation, setShowInlineAnnotation] = useState(false);
  const [newAnnotationContent, setNewAnnotationContent] = useState('');
  const [newAnnotationType, setNewAnnotationType] = useState<'MINUTE' | 'NOTE' | 'COMMENTAIRE'>('COMMENTAIRE');
  const [annotationAccess,setAnnotationAccess]=useState<{allowed:boolean;reason:string|null}>({allowed:false,reason:'Chargement des droits d’annotation…'});
  const [annotationSubmitting, setAnnotationSubmitting] = useState(false);
  const [annotationResponseDecision, setAnnotationResponseDecision] = useState<WorkflowDecision | undefined>(undefined);

  // ── États pour la création inline de workflow (pattern liste) ────────
  const [wfRows, setWfRows] = useState<any[]>([]);
  const [wfSaving, setWfSaving] = useState(false);
  const [wfAssignFilterIds, setWfAssignFilterIds] = useState<(string | null)[]>([]);

  // Verrouillage des filtres selon le rôle de l'utilisateur
  const wfIsDirecteur = user?.role === Role.DIRECTEUR;
  const wfIsDirecteurGeneral = user?.role === Role.DIRECTEUR_GENERAL;
  const wfIsChefService = user?.role === Role.CHEF_SERVICE;
  const wfIsSuperAdmin = user?.role === Role.SUPER_ADMIN;

  const wfShouldLockFilterLevel = (levelIndex: number, levelCode: string): boolean => {
    if (wfIsSuperAdmin) return false;
    if (wfIsDirecteurGeneral) return false;
    if (wfIsDirecteur) {
      // Le directeur a sa direction verrouillée
      return levelCode === 'direction';
    }
    if (wfIsChefService) {
      // Le chef de service/bureau a sa direction et division verrouillées
      return levelCode === 'direction' || levelCode === 'division' || levelCode === 'service';
    }
    return false;
  };

  const wfHandleFilterChange = (id: string, index: number, isLocked: boolean) => {
    if (isLocked) return;
    setWfAssignFilterIds(prev => {
      const next = [...prev];
      while (next.length <= index) next.push(null);
      next[index] = id || null;
      for (let j = index + 1; j < next.length; j++) next[j] = null;
      return next;
    });
  };

  // Initialiser les filtres selon la portée de l'utilisateur
  useEffect(() => {
    if (!user || wfIsSuperAdmin) return;
    const levels = entiteTypeService.getActiveTypesForFilters();
    if ((wfIsDirecteur || wfIsDirecteurGeneral) && user.direction) {
      const directions = entiteOrganisationnelleService.getDirectionsForFilters();
      const userDir = directions.find(d => d.nom === user.direction);
      if (userDir) {
        setWfAssignFilterIds(prev => {
          const next = [...prev];
          if (!next[0]) next[0] = userDir.id;
          return next;
        });
      }
    }
    if (wfIsChefService && user.entiteId) {
      const entite = entiteOrganisationnelleService.getEntityById(user.entiteId);
      if (entite) {
        // Trouver la direction parente et la division parente
        const ancestors = entiteOrganisationnelleService.getEntityHierarchy(entite.id);
        const dirAncestor = ancestors.find(a => a.type === 'direction');
        const divAncestor = ancestors.find(a => a.type === 'division' || a.type === 'service');
        setWfAssignFilterIds(prev => {
          const next = [...prev];
          if (dirAncestor && !next[0]) next[0] = dirAncestor.id;
          const dirIdx = levels.findIndex(l => l.code === 'direction');
          const divIdx = levels.findIndex(l => l.code === 'division' || l.code === 'service');
          if (divAncestor && divIdx >= 0) { while (next.length <= divIdx) next.push(null); next[divIdx] = divAncestor.id; }
          // Pré-remplir le niveau de l'entité de l'utilisateur
          const entiteIdx = levels.findIndex(l => l.code === entite.type);
          if (entiteIdx >= 0) { while (next.length <= entiteIdx) next.push(null); next[entiteIdx] = entite.id; }
          return next;
        });
      }
    }
  }, [user, wfIsDirecteur, wfIsDirecteurGeneral, wfIsChefService, wfIsSuperAdmin]);

  // Utilisateurs assignables filtrés par entités organisationnelles
  const wfFilteredAssignableUsers = React.useMemo(() => {
    let result = adminService.getAllUsers().filter(u => u.actif !== false);
    const lastSelectedId = [...wfAssignFilterIds].reverse().find(id => !!id) || null;

    // Pour les directeurs, toujours filtrer selon leur direction
    if (!lastSelectedId && (wfIsDirecteur || wfIsDirecteurGeneral) && user?.direction) {
      const directions = entiteOrganisationnelleService.getDirectionsForFilters();
      const userDir = directions.find(d => d.nom === user.direction);
      if (userDir) {
        const allowedIds = new Set(entiteOrganisationnelleService.getDescendantEntityIds(userDir.id));
        result = result.filter(u => {
          if (u.entiteId && allowedIds.has(u.entiteId)) return true;
          if (!u.entiteId) {
            const rootName = userDir.nom?.trim().toLowerCase() || '';
            if (u.service?.trim().toLowerCase() === rootName) return true;
            if (u.direction?.trim().toLowerCase() === rootName) return true;
          }
          return false;
        });
      }
    }

    if (lastSelectedId) {
      const rootEntity = entiteOrganisationnelleService.getEntityById(lastSelectedId);
      if (rootEntity) {
        const allowedIds = new Set(entiteOrganisationnelleService.getDescendantEntityIds(rootEntity.id));
        result = result.filter(u => {
          if (u.entiteId && allowedIds.has(u.entiteId)) return true;
          if (!u.entiteId) {
            const rootName = rootEntity.nom?.trim().toLowerCase() || '';
            if (u.service?.trim().toLowerCase() === rootName) return true;
            if (u.direction?.trim().toLowerCase() === rootName) return true;
          }
          return false;
        });

        // Filtrage par rôle selon le type d'entité (sauf pour directeurs et DG)
        if (!wfIsDirecteur && !wfIsDirecteurGeneral && !wfIsSuperAdmin) {
          const rolesParType: Record<string, Role[]> = {
            direction_generale: [Role.DIRECTEUR_GENERAL, Role.SECRETAIRE, Role.DIRECTEUR, Role.CHEF_SERVICE, Role.AGENT],
            direction: [Role.DIRECTEUR, Role.SECRETAIRE, Role.CHEF_SERVICE, Role.AGENT],
            division: [Role.CHEF_SERVICE, Role.AGENT],
            service: [Role.CHEF_SERVICE, Role.AGENT],
            'sous-service': [Role.CHEF_SERVICE, Role.AGENT],
            bureau: [Role.CHEF_SERVICE, Role.AGENT],
          };
          const rolesCibles = rolesParType[rootEntity.type as keyof typeof rolesParType];
          if (rolesCibles?.length) result = result.filter(u => rolesCibles.includes(u.role));
        }
      }
    }
    return result;
  }, [wfAssignFilterIds, user, wfIsDirecteur, wfIsDirecteurGeneral, wfIsSuperAdmin]);

  // État pour le dialog personnalisé
  const [dialog, setDialog] = useState<DialogOptions & { isOpen: boolean }>({
    isOpen: false,
    message: '',
    type: 'info',
    title: '',
    confirmText: 'OK',
    cancelText: 'Annuler',
    onConfirm: undefined,
    onCancel: undefined
  });

  // Fonctions pour gérer le dialog
  const closeDialog = () => {
    setDialog(prev => ({ ...prev, isOpen: false }));
  };

  const showAlert = (message: string, type: 'info' | 'success' | 'warning' | 'error' = 'info', title?: string) => {
    setDialog({
      isOpen: true,
      message,
      type,
      title: title || (type === 'error' ? 'Erreur' : type === 'success' ? 'Succès' : type === 'warning' ? 'Attention' : 'Information'),
      confirmText: 'OK',
      cancelText: '',
      onConfirm: () => closeDialog(),
      onCancel: undefined
    });
  };

  const showConfirm = (
    message: string,
    type: 'info' | 'success' | 'warning' | 'error' = 'warning',
    title?: string
  ): Promise<boolean> => {
    return new Promise((resolve) => {
      setDialog({
        isOpen: true,
        message,
        type,
        title: title || 'Confirmation',
        confirmText: 'Confirmer',
        cancelText: 'Annuler',
        onConfirm: () => {
          closeDialog();
          resolve(true);
        },
        onCancel: () => {
          closeDialog();
          resolve(false);
        }
      });
    });
  };

  /**
   * Détermine si l'utilisateur connecté peut terminer une assignation,
   * et fournit un message d'aide selon son rôle.
   */
  const getAssignationTerminationStatus = (_assignation: Assignation): {
    canTerminate: boolean;
    hint: string;
    buttonLabel: string;
  } => {
    if (!user) return { canTerminate: false, hint: '', buttonLabel: 'Terminer' };
    const role = user.role;

    if (role === Role.SECRETAIRE) {
      // Vérification 1 : états UI mis à jour par les useEffects
      const orientedByState = isCourrierOrientedToDG || isCourrierOrientedToDirector;
      // Vérification 2 : le secrétaire a créé au moins une assignation vers quelqu'un d'autre
      const orientedByAssignation = assignations.some(
        a => String(a.assignePar) === String(user.id) && String(a.assigneA) !== String(user.id)
      );
      // Vérification 3 : statut du courrier indique une orientation déjà faite
      const orientedByStatut = !!courrier && ['DG', 'DIRECTION', 'ORIENTE', 'ORIENTE_DG', 'ORIENTE_DIRECTEUR', 'ASSIGNE', 'EN_COURS_TRAITEMENT', 'EN_TRAITEMENT', 'TRAITE'].includes(courrier.statut);
      const oriented = orientedByState || orientedByAssignation || orientedByStatut;
      return {
        canTerminate: oriented,
        hint: oriented ? 'Courrier orienté ✓' : 'Orientez d\'abord le courrier vers le DG ou un Directeur',
        buttonLabel: 'Terminer'
      };
    }

    if (role === Role.DIRECTEUR_GENERAL) {
      const hasCreatedSteps = workflows.some(w => w.creePar === user.id);
      return {
        canTerminate: hasCreatedSteps,
        hint: hasCreatedSteps
          ? 'Étapes de workflow créées ✓'
          : 'Créez au moins une étape de workflow pour les agents',
        buttonLabel: 'Terminer'
      };
    }

    if (role === Role.DIRECTEUR || role === Role.CHEF_SERVICE) {
      const hasCreatedSteps = workflows.some(w => w.creePar === user.id);
      const hasAnnotations = annotations.some(
        a => (a as any).auteur === user.id || (a as any).creePar === user.id
      );
      const ok = hasCreatedSteps || hasAnnotations;
      return {
        canTerminate: ok,
        hint: ok
          ? 'Tâches assignées / annotation créée ✓'
          : 'Créez des étapes de workflow ou ajoutez une annotation',
        buttonLabel: 'Terminer'
      };
    }

    if (role === Role.AGENT) {
      const mySteps = workflows.filter(w => w.assigneA === user.id);
      const allDone = mySteps.length === 0 || mySteps.every(w => w.statut === 'TERMINE');
      const remaining = mySteps.filter(w => w.statut !== 'TERMINE').length;
      return {
        canTerminate: allDone,
        hint: allDone
          ? (mySteps.length === 0 ? 'Aucune étape assignée' : 'Toutes vos étapes sont terminées ✓')
          : `Terminez d'abord vos ${remaining} étape(s) assignée(s)`,
        buttonLabel: 'Terminer'
      };
    }

    // SUPER_ADMIN et autres rôles : toujours autorisé
    return { canTerminate: true, hint: '', buttonLabel: 'Terminer' };
  };

  const loadWorkflows = async (): Promise<WorkflowEtape[]> => {
    if (!id) return [];
    try {
      const workflowsData = await (courrierService as any).getWorkflowsByCourrierAsync?.(id);
      const result = Array.isArray(workflowsData) ? workflowsData : courrierService.getWorkflowsByCourrier(id);
      setWorkflows(result);
      return result;
    } catch (error) {
      console.error('Erreur lors du rechargement des workflows:', error);
      const result = courrierService.getWorkflowsByCourrier(id);
      setWorkflows(result);
      return result;
    }
  };

  // Synchroniser types d'entités et entités organisationnelles depuis l'API
  useEffect(() => {
    const loadOrgData = async () => {
      if (laravelApiService.isConfigured()) {
        await entiteTypeService.syncFromApi();
        await entiteOrganisationnelleService.refreshFromApi();
      } else {
        directionService.initializeDemoData();
        entiteOrganisationnelleService.initializeDemoData();
      }
      setServices(directionService.getAllServices());
      setEntities(entiteOrganisationnelleService.getAllEntities().filter(e => e.actif !== false));
    };
    void loadOrgData();
  }, []);

  /** Niveaux de filtre dynamiques pour le tiroir : types d'entités actifs uniquement (recalculés à chaque rendu pour libellés à jour après sync) */
  const drawerFilterLevels = entiteTypeService.getActiveTypesForFilters();
  const drawerFilterLevelCodes = drawerFilterLevels.map(t => t.code).join(',');

  /** Synchroniser les filtres du tiroir à partir des sélections par niveau */
  useEffect(() => {
    let direction = '';
    let service = '';
    let sousService = '';
    const levels = entiteTypeService.getActiveTypesForFilters();
    for (let i = 0; i < drawerFilterSelectionIds.length; i++) {
      const id = drawerFilterSelectionIds[i];
      if (!id) continue;
      const entity = entiteOrganisationnelleService.getEntityById(id);
      if (!entity) continue;
      const code = (levels[i]?.code) as TypeEntiteOrganisationnelle | undefined;
      if (code === 'direction') direction = entity.nom;
      if (code === 'division' || code === 'service') service = entity.nom;
      if (code === 'sous-service') sousService = entity.nom;
    }
    // Utiliser le type d'entité et l'ID de l'entité pour le filtrage
    if (direction) {
      setDrawerFilterEntityType('direction');
      const dirEntity = entiteOrganisationnelleService.getAllEntities().find(e => e.nom === direction);
      setDrawerFilterEntityId(dirEntity?.id || 'ALL');
    } else if (service) {
      setDrawerFilterEntityType('service');
      const srvEntity = entiteOrganisationnelleService.getAllEntities().find(e => e.nom === service);
      setDrawerFilterEntityId(srvEntity?.id || 'ALL');
    } else if (sousService) {
      setDrawerFilterEntityType('sous-service');
      const ssEntity = entiteOrganisationnelleService.getAllEntities().find(e => e.nom === sousService);
      setDrawerFilterEntityId(ssEntity?.id || 'ALL');
    } else {
      setDrawerFilterEntityType('ALL');
      setDrawerFilterEntityId('ALL');
    }
  }, [drawerFilterSelectionIds, drawerFilterLevelCodes]);

  // Détecter si le courrier est déjà orienté vers le DG (identique à ListeCourriers)
  useEffect(() => {
    if (!id) { setIsCourrierOrientedToDG(false); return; }
    const dgUser = adminService.getDirecteurGeneral();
    if (!dgUser) { setIsCourrierOrientedToDG(false); return; }
    courrierService.getAssignationsByCourrier(id).then(assignations => {
      const oriented = assignations.some(a => String(a.assigneA) === String(dgUser.id));
      setIsCourrierOrientedToDG(oriented);
    }).catch(() => setIsCourrierOrientedToDG(false));
  }, [id, assignations.length]);

  // Détecter si le courrier est déjà orienté vers un directeur (identique à ListeCourriers)
  useEffect(() => {
    if (!id || !user || user.role !== Role.SECRETAIRE || !user.direction || user.direction === 'Direction Générale') {
      setIsCourrierOrientedToDirector(false);
      return;
    }
    const director = getAppropriateDirector(user);
    if (!director) { setIsCourrierOrientedToDirector(false); return; }
    courrierService.getAssignationsByCourrier(id).then(assignations => {
      const oriented = assignations.some(a => String(a.assigneA) === String(director.id));
      setIsCourrierOrientedToDirector(oriented);
    }).catch(() => setIsCourrierOrientedToDirector(false));
  }, [id, user?.id, user?.direction, assignations.length]);

  useEffect(() => {
    if (courrier) {
      const sens = (courrier as Courrier & { sens?: SensCourrier }).sens ?? SensCourrier.ENTRANT;
      const config = formulaireCourrierService.getConfig();
      const fieldsForType = config[sens]?.[courrier.type] || [];
      setExtraFieldsConfig(fieldsForType);

      formulaireCourrierService.getConfigAsync().then(updatedConfig => {
        const updatedFieldsForType = updatedConfig[sens]?.[courrier.type] || [];
        if (JSON.stringify(updatedFieldsForType) !== JSON.stringify(fieldsForType)) {
          setExtraFieldsConfig(updatedFieldsForType);
        }
      }).catch(() => {
        setExtraFieldsConfig(formulaireCourrierService.getConfig()[sens]?.[courrier.type] || []);
      });
    }
  }, [courrier]);

  const loadCourrier = async () => {
    if (!id || !user) {
      setLoadingCourrier(false);
      return;
    }

    setLoadingCourrier(true);

    // The authenticated API owns both freshness and access scope for deep links.
    let courrierData: Courrier | undefined;
    if (laravelApiService.isConfigured()) {
      try { courrierData=(await laravelApiService.getCourrierById(id))??undefined; }
      catch (error) { console.error('Chargement du courrier impossible',error); }
    } else courrierData=courrierService.getCourrierById(id);

    // Vérifier l'accès APRÈS avoir chargé le courrier (évite les faux refus après refresh)
    // SUPER_ADMIN, DG et SECRETAIRE ont accès à tous les courriers (aligné avec le backend CourrierAccessService)
    if (courrierData && !laravelApiService.isConfigured() && user.role !== Role.SUPER_ADMIN && user.role !== Role.DIRECTEUR_GENERAL && user.role !== Role.SECRETAIRE) {
      // L'expéditeur (enregistrePar) a toujours accès à son propre courrier
      const isExpéditeur = courrierData.enregistrePar === user.id;
      // Un utilisateur ayant une notification liée à ce courrier a toujours accès
      const notifLocales = simpleNotificationService.getByUserId(user.id, { limit: 200 });
      const hasNotifForCourrier = notifLocales.some(n => n.relatedId === id);

      if (!isExpéditeur && !hasNotifForCourrier) {
        const accessibles = await courrierService.getAccessibleCourriers(user.id, user);
        const isAccessible = accessibles.some(c => String(c.id) === String(id));
        if (!isAccessible) {
          setLoadingCourrier(false);
          navigate('/courriers');
          return;
        }
      }
    }
    
    if (courrierData) {
      setCourrier({ ...courrierData });
      if (!courrierData.isRead) void markCourrierRead(courrierData.id, user.id).catch(error => console.warn('Lecture non enregistrée', error));
      // Charger les assignations de manière asynchrone
      let assignationsData: Assignation[] = [];
      try {
        assignationsData = await courrierService.getAssignationsByCourrier(id);
        // Nettoyer le mot "undefined" présent dans les instructions des anciennes assignations
        assignationsData = assignationsData.map(a =>
          a.instructions && a.instructions.includes('undefined')
            ? { ...a, instructions: a.instructions.replace(/\s*undefined\s*/g, ' ').replace(/\s{2,}/g, ' ').trim() }
            : a
        );
        setAssignations(assignationsData);
      } catch (error) {
        console.error('Erreur lors du chargement des assignations:', error);
        setAssignations([]);
      }
      // Charger les étapes workflow depuis Firestore (créées dans l'onglet Annotations/Workflow)
      let workflowsLoaded: WorkflowEtape[] = [];
      try {
        const workflowsData = await (courrierService as any).getWorkflowsByCourrierAsync?.(id);
        workflowsLoaded = Array.isArray(workflowsData) ? workflowsData : courrierService.getWorkflowsByCourrier(id);
        setWorkflows(workflowsLoaded);
      } catch (error) {
        console.error('Erreur lors du chargement des étapes workflow:', error);
        // Utiliser les données locales en cas d'erreur API
        try {
          const localWorkflows = courrierService.getWorkflowsByCourrier(id);
          workflowsLoaded = localWorkflows;
          setWorkflows(localWorkflows);
          console.log('🔄 [DetailCourrier] Utilisation des données workflow locales suite à l\'erreur API');
        } catch (localError) {
          console.error('Erreur même avec les données locales:', localError);
          setWorkflows([]); // Tableau vide en dernier recours
        }
      }
      // Charger les annotations
      let annotationsData: Annotation[] = [];
      try {
        annotationsData = await courrierService.getAnnotationsByCourrier(id);
        setAnnotations(annotationsData);
      } catch (error) {
        console.error('Erreur lors du chargement des annotations:', error);
        setAnnotations([]);
      }

      // Charger les fichiers avec attente et gestion d'erreur
      try {
        await loadDossiersFichiers(id);
      } catch (err) {
        console.error('[DetailCourrier] Erreur lors du chargement des fichiers:', err);
      }
    } else {
      console.warn('[DetailCourrier] Courrier non trouvé après tentative de chargement');
    }
    setLoadingCourrier(false);
  };

  const loadDossiersFichiers = async (courrierId: string | undefined) => {
    if (!courrierId) return;
    const df = await categorieFichierService.getCategoriesFichiersByCourrier(courrierId);
    setDossiersFichiers(df);
  };

  // Charger le courrier au montage et quand l'ID change
  useEffect(() => {
    if (!id || !user?.id || !authReady || locked) return;
    if (!previewOnly) {
      void loadCourrier();
      return;
    }

    // Comme dans CourrierQuickView, les pièces sont servies indépendamment de la fiche.
    let active = true;
    setLoadingCourrier(true);
    setAnnotatorError(null);
    void categorieFichierService.getCategoriesFichiersByCourrier(id)
      .then(items => {
        if (!active) return;
        if (!searchParams.get('fichier') && !consultationDocument(items)) {
          navigate('/courriers/' + encodeURIComponent(id), {replace:true});
          return;
        }
        setDossiersFichiers(items);
        if (items.length) {
          void courrierService.getAnnotationsByCourrier(id)
            .then(notes => { if (active) setAnnotations(notes); })
            .catch(() => { /* La lecture du document reste disponible. */ });
        }
      })
      .catch(error => {
        if (!active) return;
        const message = error instanceof Error ? error.message : '';
        setAnnotatorError(/^(Non authentifié|Accès non autorisé)/.test(message)
          ? message : 'Impossible de charger les pièces jointes du courrier. Réessayez dans un instant.');
      })
      .finally(() => { if (active) setLoadingCourrier(false); });
    return () => { active = false; };
  }, [id, user?.id, authReady, locked, previewOnly]);

  // Fonction pour détecter les actions automatiques basées sur le statut
  const detectActionsFromStatus = (statut: string, courrier: Courrier): Array<{
    type: string;
    title: string;
    description: string;
    date?: Date;
  }> => {
    const actions: Array<{
      type: string;
      title: string;
      description: string;
      date?: Date;
    }> = [];

    // Détecter les actions selon le statut
    if (statut === 'ORIENTE_DG') {
      actions.push({
        type: 'orientation',
        title: 'Orientation vers le DG',
        description: 'Le courrier a été orienté vers le Directeur Général',
        date: courrier.dateReception
      });
    } else if (statut === 'ORIENTE_DIRECTEUR') {
      actions.push({
        type: 'orientation',
        title: 'Orientation vers le Directeur',
        description: 'Le courrier a été orienté vers un Directeur',
        date: courrier.dateReception
      });
    } else if (statut.includes('ORIENTE') || statut.includes('ASSIGNE')) {
      actions.push({
        type: 'orientation',
        title: 'Orientation automatique détectée',
        description: 'Le courrier a été orienté vers une direction',
        date: courrier.dateReception
      });
    }

    if (statut.includes('OUVERT')) {
      actions.push({
        type: 'ouverture',
        title: 'Ouverture automatique détectée',
        description: 'Le courrier a été ouvert par un utilisateur',
        date: courrier.dateReception
      });
    }

    if (statut.includes('ANNOTATION')) {
      actions.push({
        type: 'annotation',
        title: 'Annotation automatique détectée',
        description: 'Une annotation a été ajoutée au courrier',
        date: courrier.dateReception
      });
    }

    if (statut.includes('EN_COURS_TRAITEMENT') || statut === 'EN_TRAITEMENT') {
      actions.push({
        type: 'traitement',
        title: 'Traitement automatique détecté',
        description: 'Le courrier est en cours de traitement',
        date: courrier.dateReception
      });
    }

    if (statut === 'TRAITE' || statut === 'CLOTURE' || statut === 'ARCHIVE') {
      actions.push({
        type: 'finalisation',
        title: 'Finalisation automatique détectée',
        description: 'Le courrier a été traité et finalisé',
        date: courrier.dateReception
      });
    }

    console.log(`🔍 [Timeline] Actions détectées pour statut "${statut}":`, actions);
    return actions;
  };

  // Fonction pour charger la timeline des tâches
  const loadTasksTimeline = async (workflowsOverride?: WorkflowEtape[]) => {
    if (!id || !courrier) return;
    
    setLoadingTasks(true);
    try {
      const timeline: any[] = [];
      // Utiliser les workflows fournis ou ceux du state
      const workflowsToUse = workflowsOverride || workflows;
      
      // Ajouter l'étape d'enregistrement du courrier comme première étape
      if (courrier) {
        const createdByUser = userService.getUserById((courrier as any).createdBy || (courrier as any).creePar);
        timeline.push({
          id: 'enregistrement-courrier',
          type: 'enregistrement',
          date: (courrier as any).dateCreation || (courrier as any).dateCreation || new Date(),
          title: 'Enregistrement du courrier',
          description: `Courrier ${courrierReferences(courrier)} enregistré${courrier.objet ? ` - ${courrier.objet}` : ''}`,
          status: 'TERMINE',
          user: createdByUser,
          isLoading: false,
          priority: 'high'
        });
      }
      
      // Détecter et ajouter les actions automatiques basées sur le statut du courrier
      if (courrier.statut) {
        const detectedActions = detectActionsFromStatus(courrier.statut, courrier);
        detectedActions.forEach(action => {
          timeline.push({
            id: `auto-${action.type}-${courrier.id}`,
            type: 'action_auto',
            date: action.date || new Date(),
            title: action.title,
            description: action.description,
            status: 'TERMINE',
            user: null, // Action système automatique
            isLoading: false,
            priority: 'medium',
            isAutomatic: true,
            actionType: action.type
          });
        });
      }
      
      // Ajouter les assignations comme tâches
      assignations.forEach((assignation, index) => {
        const assignedUser = userService.getUserById(assignation.assigneA);
        const assignedByUser = userService.getUserById(assignation.assignePar);
        
        if (!assignedUser || !assignedByUser) {
          console.warn('Utilisateur non trouvé pour l\'assignation:', assignation.id);
          return;
        }
        
        // Déterminer l'action requise selon le rôle
        const userRole = assignedUser.role;
        let actionRequise = 'Consulter et traiter ce courrier';
        
        if (taskCompletionService.completesByAnnotationOrStep(userRole)) {
          actionRequise = 'Créer annotation ou étape';
        } else if (taskCompletionService.completesByOrientation(userRole)) {
          actionRequise = 'Orientation';
        } else if (taskCompletionService.completesByStepCompletion(userRole)) {
          actionRequise = 'Terminer étapes assignées';
        }
        
        timeline.push({
          id: `assign-${assignation.id}`,
          type: 'assignation',
          date: assignation.dateAssignation,
          title: 'Tâche assignée',
          description: assignation.instructions || 'Nouvelle assignation',
          status: assignation.statut,
          user: assignedUser,
          assignedBy: assignedByUser,
          isLoading: assignation.statut === 'EN_ATTENTE',
          priority: 'medium',
          actionRequise: actionRequise
        });
        
        // Ajouter les rappels associés
        if (assignation.rappels && Array.isArray(assignation.rappels)) {
          assignation.rappels.forEach((rappel: any) => {
            if (!rappel || !rappel.id) return;
            
            timeline.push({
              id: `rappel-${rappel.id}`,
              type: 'rappel',
              date: rappel.dateRappel,
              title: 'Rappel créé',
              description: rappel.message || 'Rappel automatique',
              status: rappel.envoye ? 'envoyé' : 'en attente',
              user: assignedUser,
              isLoading: !rappel.envoye,
              priority: 'high'
            });
          });
        }
      });
      
      // Ajouter les étapes de workflow
      workflowsToUse.forEach((etape) => {
        if (!etape || !etape.id) {
          console.warn('Étape de workflow invalide:', etape);
          return;
        }
        
        const assignedUser = etape.assigneA ? userService.getUserById(etape.assigneA) : null;
        const creatorUser = etape.creePar ? userService.getUserById(etape.creePar) : null;
        
        // Déterminer le statut d'affichage
        let displayStatus = etape.statut;
        let statusLabel = etape.statut === 'EN_ATTENTE' ? 'En attente' :
                         etape.statut === 'EN_COURS' ? 'En cours' :
                         etape.statut === 'TERMINE' ? 'Terminé' :
                         etape.statut === 'REJETE' ? 'Rejeté' : etape.statut;
        
        // Si l'étape vient d'être créée (moins de 5 minutes), afficher "CRÉÉE"
        const createdAt = etape.createdAt ? new Date(etape.createdAt) : null;
        const now = new Date();
        const isRecentlyCreated = createdAt && (now.getTime() - createdAt.getTime()) < 5 * 60 * 1000;
        
        if (isRecentlyCreated && etape.statut === 'EN_ATTENTE') {
          statusLabel = 'CRÉÉE';
        }
        
        timeline.push({
          id: `workflow-${etape.id}`,
          type: 'workflow',
          date: etape.dateDebut || etape.createdAt || new Date(),
          title: `Étape : ${etape.etape || 'Sans titre'}`,
          description: etape.commentaire || `Étape créée par ${creatorUser?.nom || 'Directeur'}`,
          status: displayStatus,
          statusLabel: statusLabel,
          user: assignedUser,
          creator: creatorUser,
          isLoading: etape.statut === 'EN_ATTENTE',
          priority: 'medium',
          createdAt: etape.createdAt
        });
      });
      
      // Ajouter les événements de fichiers
      dossiersFichiers.forEach((fichier) => {
        if (fichier.type === 'fichier' && !fichier.estAccuseReception) {
          const createdBy = userService.getUserById((fichier as any).createdBy || (fichier as any).creePar);
          let eventType = 'upload';
          let title = 'Fichier uploade';
          let description = fichier.nom + ' (' + (((fichier as any).taille || 0) / 1024).toFixed(1) + ' KB)';
          
          if (fichier.nom.startsWith('annote_')) {
            eventType = 'annotation';
            title = 'Fichier annote';
            description = fichier.nom + ' - Annotation physique du document';
          }
          
          if (fichier.nom.includes('traite_') || fichier.nom.includes('final_')) {
            eventType = 'traitement';
            title = 'Fichier traite';
            description = fichier.nom + ' - Document finalise';
          }
          
          timeline.push({
            id: 'fichier-' + fichier.id,
            type: eventType,
            date: (fichier as any).createdAt || new Date(),
            title,
            description,
            status: 'TERMINE',
            user: createdBy,
            isLoading: false,
            priority: 'low',
            file: fichier
          });
        }
      });
      
      // Ajouter les annotations à la timeline
      annotations.forEach((annotation) => {
        if (!annotation || !annotation.id) {
          console.warn('Annotation invalide:', annotation);
          return;
        }
        
        const authorUser = userService.getUserById(annotation.auteur);
        
        timeline.push({
          id: 'annotation-' + annotation.id,
          type: 'annotation',
          date: annotation.dateCreation || new Date(),
          title: 'Annotation ' + (annotation.type || 'COMMENTAIRE'),
          description: annotation.contenu || 'Annotation ajoutee',
          status: 'TERMINE',
          user: authorUser,
          isLoading: false,
          priority: 'medium',
          annotationType: annotation.type,
          annotation // P1 : référence pour le lien « PDF — page X »
        });
      });
      
      // Trier par date
      try {
        timeline.sort((a, b) => {
          const dateA = new Date(a.date).getTime();
          const dateB = new Date(b.date).getTime();
          return dateA - dateB;
        });
      } catch (error) {
        console.error('Erreur lors du tri de la timeline:', error);
      }
      
      setTasksTimeline(timeline);
    } catch (error) {
      console.error('Erreur lors du chargement de la timeline:', error);
    } finally {
      setLoadingTasks(false);
    }
  };

  const getFileIcon = (extension?: string) => {
    if (!extension) return faFileAlt;
    switch (extension.toLowerCase()) {
      case 'pdf': return faFilePdf;
      case 'doc':
      case 'docx': return faFileWord;
      case 'xls':
      case 'xlsx': return faFileExcel;
      case 'jpg':
      case 'jpeg':
      case 'png':
      case 'gif': return faFileImage;
      default: return faFileAlt;
    }
  };

  const getFileIconColor = (extension?: string) => {
    if (!extension) return 'text-gray-600';
    switch (extension.toLowerCase()) {
      case 'pdf': return 'text-red-600';
      case 'doc':
      case 'docx': return 'text-blue-600';
      case 'xls':
      case 'xlsx': return 'text-green-600';
      case 'jpg':
      case 'jpeg':
      case 'png':
      case 'gif': return 'text-purple-600';
      default: return 'text-gray-600';
    }
  };

  const openViewFileModal = async (fichier: CategorieFichier) => {
    setViewFileData({ fichier, url: '', loadDone: false });
    setImagePreviewSize(null);
    setImagePreviewZoom(1);
    setImagePreviewRotation(0);
    setImagePreviewFit('contain');
    setEditMode(false);
    setShowViewFileModal(true);
    try {
      const url = await categorieFichierService.getFileDisplayUrl(fichier);
      setViewFileData(prev => (prev ? { ...prev, url: url || '', loadDone: true } : prev));
    } catch {
      setViewFileData(prev => (prev ? { ...prev, url: '', loadDone: true } : prev));
    }
  };

  const handleDownloadFile = async (fichier: CategorieFichier) => {
    try {
      const blob = await laravelApiService.fetchFichierBlob(fichier.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fichier.nom;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      showAlert('Impossible de télécharger : ' + msg, 'error', 'Téléchargement');
    }
  };

  const handleDownloadViewedFile = async () => {
    if (!viewFileData?.fichier) return;
    if (viewFileData.url?.startsWith('blob:')) {
      const a = document.createElement('a');
      a.href = viewFileData.url;
      a.download = viewFileData.fichier.nom;
      a.click();
      return;
    }
    try {
      const blob = await laravelApiService.fetchFichierBlob(viewFileData.fichier.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = viewFileData.fichier.nom;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      showAlert('Impossible de telecharger : ' + msg, 'error', 'Telechargement');
    }
  };

  const handleOpenViewedFileInNewTab = async () => {
    if (!viewFileData?.fichier) return;
    if (viewFileData.url?.startsWith('blob:')) {
      window.open(viewFileData.url, '_blank', 'noopener,noreferrer');
      return;
    }
    try {
      const blob = await laravelApiService.fetchFichierBlob(viewFileData.fichier.id);
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank', 'noopener,noreferrer');
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      showAlert("Impossible d'ouvrir : " + msg, 'error', 'Ouvrir');
    }
  };

  const closeViewFileModal = () => {
    setShowViewFileModal(false);
    setViewFileData(null);
    setImagePreviewSize(null);
    setImagePreviewZoom(1);
    setImagePreviewRotation(0);
    setImagePreviewFit('contain');
    setEditMode(false);
  };

  const handleDeleteFile = async (fichierId: string) => {
    if (!id) return;
    const confirmed = await showConfirm(
      'Êtes-vous sûr de vouloir supprimer ce fichier ?',
      'warning',
      'Confirmation de suppression'
    );
    if (confirmed) {
      categorieFichierService.deleteCategorieFichier(fichierId);
      loadDossiersFichiers(id);
      if (viewFileData?.fichier.id === fichierId) {
        closeViewFileModal();
      }
      showAlert('Fichier supprimé avec succès', 'success');
    }
  };

  // Fonction utilitaire pour trouver le directeur approprié (identique à ListeCourriers)
  const getAppropriateDirector = (u: Utilisateur | null) => {
    if (!u) return null;
    const isDG = Boolean(
      u.role === Role.SECRETAIRE && (
        u.direction === 'Direction Générale' ||
        u.direction === 'Direction Generale' ||
        u.direction?.toLowerCase().includes('général') ||
        (u.email === 'secretaire@example.com' && u.nom === 'Marie Dupont')
      )
    );
    if (isDG) return adminService.getDirecteurGeneral();
    if (u.role === Role.SECRETAIRE && u.direction && u.direction !== 'Direction Générale') {
      return adminService.getAllUsers().find(x =>
        x.role === Role.DIRECTEUR && x.direction === u.direction && x.actif
      ) ?? null;
    }
    return adminService.getDirecteurGeneral();
  };

  // Fonction pour annoter un fichier
  // ——— P1 : Annotations sur le document (PDF, style Word/PDF) ———
  // Le serveur décide selon le circuit et l’étape active.
  const canAnnotateDocument =
    !['EN_TRAITEMENT','TRAITE','ARCHIVE'].includes(viewerStatus) &&
    annotationAccess.allowed && (previewOnly || courrierStatusGroup(courrier?.statut ?? '')==='ASSIGNE')
    && !/^Fiche du courrier /i.test(annotatorFile?.nom ?? '');

  // En lecture seule, une affectation directe ne nécessite pas l’annuaire du personnel.
  const needsTargetUsers = canAnnotateDocument || annotations.some(
    note => Boolean(note.workflowEtapeId || ('targetUserId' in note && note.targetUserId))
  );
  useEffect(() => {
    if (!annotatorFile) return;
    let alive = true;
    laravelApiService
      .getEntitesOrganisationnelles()
      .then((list: any[]) => {
        if (!alive) return;
        setAnnTargetEntities(
          (Array.isArray(list) ? list : [])
            .filter((e: any) => e?.id && e?.nom && e?.type && e.type !== 'direction_generale')
            .map((e: any) => ({ id: String(e.id), nom: String(e.nom), type: String(e.type), responsableId:e.responsableId }))
        );
      })
      .catch(() => {});
    if (needsTargetUsers && annotations.length) void adminService.refreshUsersFromApi().catch(() => {});
    return () => { alive = false; };
  }, [annotatorFile, needsTargetUsers, user?.id, annotations.length > 0]);

  // Une annotation conserve sa propre affectation quand le sélecteur change.
  const organisationForAnnotation = (note: Annotation & { targetEntityId?: string | null; targetUserId?: string | null }) => {
    const assignee = note.targetUserId || (note.workflowEtapeId
      ? workflows.find(step => step.id === note.workflowEtapeId)?.assigneA
      : undefined);
    const entityId = note.targetEntityId || (assignee && adminService.getUserById(assignee)?.entiteId);
    return entityId ? annTargetEntities.find(entity => entity.id === entityId)?.nom : undefined;
  };

  const chooseUnit = (path:string[]) => {
    setUnitPath(path);
    setAgentId('');
  };

  useEffect(() => () => {
    annotatorRequestRef.current += 1;
    openedAnnotationNavigationRef.current = null;
  }, []);

  useEffect(() => () => {
    if (annotatorBlobUrl) URL.revokeObjectURL(annotatorBlobUrl);
  }, [annotatorBlobUrl]);

  const openDocumentAnnotator = async (fichier: CategorieFichier, page = 1) => {
    const request = ++annotatorRequestRef.current;
    setAnnotatorError(null);
    chooseUnit([]);
    setAnnotatorFile(fichier);
    setAnnotatorPage(page);
    setAnnotatorLoading(true);
    setAnnotatorBlobUrl('');
    try {
      const blob = await laravelApiService.fetchFichierBlob(fichier.id);
      if (request === annotatorRequestRef.current) setAnnotatorBlobUrl(URL.createObjectURL(blob));
    } catch (error) {
      if (request !== annotatorRequestRef.current) return;
      console.error('[DetailCourrier] Chargement du document à annoter :', error);
      setAnnotatorFile(null);
      const message = 'Impossible de charger le document à annoter.';
      if (previewOnly) setAnnotatorError(message);
      else showAlert(message, 'error');
    } finally {
      if (request === annotatorRequestRef.current) setAnnotatorLoading(false);
    }
  };

  const closeDocumentAnnotator = () => {
    annotatorRequestRef.current += 1;
    setAnnotatorLoading(false);
    setAnnotatorBlobUrl('');
    setAnnotatorFile(null);
    chooseUnit([]);
    if (previewOnly) navigate('/courriers');
  };

  useEffect(() => {
    if ((!previewOnly && searchParams.get('vue') !== 'annotations') || !id) {
      openedAnnotationNavigationRef.current = null;
      return;
    }
    if (openedAnnotationNavigationRef.current === navigationKey) return;

    const requestedFileId = searchParams.get('fichier');
    const entries = requestedFileId
      ? dossiersFichiers.filter(item => item.type !== 'fichier' || item.id === requestedFileId)
      : dossiersFichiers;
    const file = previewOnly ? consultationDocument(entries) : selectCourrierDocument(entries);
    if (!file) return;

    openedAnnotationNavigationRef.current = navigationKey;
    const page = Number(searchParams.get('page'));
    void openDocumentAnnotator(file, Number.isSafeInteger(page) && page > 0 ? page : 1);
  }, [dossiersFichiers, id, navigationKey, previewOnly, searchParams]);

  useEffect(() => {
    if ((!previewOnly && !annotatorFile) || !id || !authReady || locked || !user?.id) return;
    setTargets(null);
    chooseUnit([]);
    setAnnotationClock(undefined);
    setViewerStatus('');
  }, [previewOnly, previewOnly ? null : annotatorFile?.id, id, authReady, locked, user?.id, user?.role]);

  const initializedClock = React.useRef('');
  useEffect(() => {
    if (!annotatorFile || !id || !authReady || locked || !user?.id) {
      initializedClock.current='';
      return;
    }
    const context=[user.id,id,annotatorFile.id].join('/');
    const controller=new AbortController();
    let pending=false;
    const sync=async()=>{
      if(pending || controller.signal.aborted)return;
      pending=true;
      try {
        const access=await getCourrierAnnotationAccess(id,controller.signal);
        if(controller.signal.aborted)return;
        if(access.working && initializedClock.current!==context){
          setTaskMinutes(access.working.defaultMinutes);
          initializedClock.current=context;
        }
        setAnnotationClock(access.working ? {received:Date.now(),working:access.working,steps:access.steps??[]} : undefined);
        setViewerStatus(access.statut);
        setTargets(access.targets??null);
        setAnnotationAccess({allowed:access.canAnnotate,reason:access.annotationBlockReason});
      } catch {
        if(!controller.signal.aborted && initializedClock.current!==context)
          setAnnotationAccess({allowed:false,reason:'Les droits d’annotation n’ont pas pu être vérifiés.'});
      } finally { pending=false; }
    };
    const refreshVisible=()=>{if(!document.hidden) void sync();};
    void sync();
    const interval=window.setInterval(refreshVisible,30000);
    document.addEventListener('visibilitychange',refreshVisible);
    return ()=>{
      controller.abort();
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange',refreshVisible);
    };
  },[annotatorFile?.id,id,authReady,locked,user?.id,user?.role,clockRevision]);

  const handleAnnotatorCreated = (created: Annotation) => {
    if (!id || created.courrierId !== id || created.fichierId !== annotatorFile?.id) return;
    if (!annotations.some(note=>note.id===created.id) && canAnnotateDocument) {
      setViewerStatus('EN_TRAITEMENT');
      setAnnotationAccess({allowed:false,reason:'Courrier en traitement.'});
      setTargets(null);
      setCourrier(previous=>previous?{...previous,statut:StatutCourrier.EN_TRAITEMENT}:previous);
    }
    refreshClock();
    // Ajout optimiste + rechargement (la Timeline se reconstruit via l'effet sur `annotations`)
    setAnnotations(prev => [...prev.filter(a=>a.id!==created.id),created]);
    if (id) {
      courrierService.getAnnotationsByCourrier(id).then((a) => setAnnotations(a)).catch(() => {});
    }
  };

  const commitInlineAnnotation = async () => {
    const trimmed = newAnnotationContent.trim();
    if (!trimmed || !user?.id || !courrier?.id || annotationSubmitting) return;
    if(!annotationAccess.allowed){showAlert(annotationAccess.reason||'Annotation non autorisée à cette étape.','error');return;}
    setAnnotationSubmitting(true);
    try {
      const created = await courrierService.createAnnotation({
        courrierId: courrier.id,
        auteur: user.id,
        contenu: trimmed,
        type: newAnnotationType,
      });
      setAnnotations(prev => [...prev, created]);
      // Fermer le formulaire et confirmer immédiatement (UI instantanée)
      setShowInlineAnnotation(false);
      setNewAnnotationContent('');
      setAnnotationResponseDecision(undefined);
      showAlert('Annotation ajoutée avec succès', 'success');

      // Rafraîchir la timeline en arrière-plan une fois les écritures terminées
      void loadTasksTimeline();
    } catch (err: any) {
      showAlert(err?.message || 'Erreur lors de l\'ajout de l\'annotation', 'error');
    } finally {
      setAnnotationSubmitting(false);
    }
  };

  // ── Fonctions pour la création inline de workflow (pattern liste) ─────
  const canCreateWfStep = user && (user.role === Role.DIRECTEUR_GENERAL || user.role === Role.DIRECTEUR || user.role === Role.CHEF_SERVICE);

  const addWfRow = () => {
    const newRow = {
      id: `wf-new-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      etape: '',
      assigneA: '',
      commentaire: '',
      dureeEstimee: '',
      declencheurType: 'IMMEDIAT' as const,
      etapePrecedenteId: '',
      dateDeclenchement: '',
      estCondition: false,
      condition: '',
      actionSiVrai: '',
      actionSiFaux: '',
      saved: false,
      saving: false,
    };
    setWfRows(prev => [...prev, newRow]);
  };

  const removeWfRow = (rowId: string) => {
    setWfRows(prev => prev.filter(r => r.id !== rowId));
  };

  const updateWfRow = (rowId: string, field: string, value: any) => {
    setWfRows(prev => prev.map(r => r.id === rowId ? { ...r, [field]: value, saved: false } : r));
  };

  const saveWfRow = async (rowId: string) => {
    const row = wfRows.find(r => r.id === rowId);
    if (!row || !courrier || !user) return;

    // Validation
    if (row.estCondition) {
      if (!row.condition.trim()) { showAlert('Texte de condition manquant', 'error'); return; }
      if (!row.actionSiVrai) { showAlert('Action "Si OUI" manquante', 'error'); return; }
      if (!row.actionSiFaux) { showAlert('Action "Si NON" manquante', 'error'); return; }
    } else {
      if (!row.etape.trim()) { showAlert('Nom de l\'étape manquant', 'error'); return; }
      if (!row.assigneA) { showAlert('Utilisateur non assigné', 'error'); return; }
    }

    setWfRows(prev => prev.map(r => r.id === rowId ? { ...r, saving: true } : r));
    try {
      const ordre = workflows.length + wfRows.filter(r => r.saved || r.id === rowId).length;
      let declencheur;
      if (row.declencheurType === 'APRES_ETAPE' && row.etapePrecedenteId) {
        declencheur = { type: 'APRES_ETAPE' as const, etapePrecedenteId: row.etapePrecedenteId };
      } else if (row.declencheurType === 'DATE' && row.dateDeclenchement) {
        declencheur = { type: 'DATE' as const, dateDeclenchement: new Date(row.dateDeclenchement) };
      }
      const dureeEstimee = row.dureeEstimee ? parseFloat(row.dureeEstimee) : undefined;

      let created: WorkflowEtape;
      if (row.estCondition) {
        const declencheurCondition = row.etapePrecedenteId
          ? { type: 'APRES_ETAPE' as const, etapePrecedenteId: row.etapePrecedenteId }
          : undefined;
        created = await (courrierService as any).createWorkflowEtapeAsync({
          courrierId: courrier.id,
          etape: row.condition.trim(),
          statut: 'EN_ATTENTE',
          commentaire: row.commentaire?.trim() || undefined,
          creePar: user.id,
          estCondition: true,
          actionSiVrai: row.actionSiVrai,
          actionSiFaux: row.actionSiFaux,
          declencheur: declencheurCondition,
          ordre
        });
      } else {
        created = await (courrierService as any).createWorkflowEtapeAsync({
          courrierId: courrier.id,
          etape: row.etape.trim(),
          assigneA: row.assigneA,
          statut: 'EN_ATTENTE',
          commentaire: row.commentaire?.trim() || undefined,
          creePar: user.id,
          dureeEstimee,
          declencheur,
          ordre
        });
      }

      setWorkflows(prev => [...prev, created]);
      // Confirmer immédiatement (UI instantanée)
      setWfRows(prev => prev.map(r => r.id === rowId ? { ...r, saved: true, saving: false } : r));
      showAlert('Étape créée avec succès', 'success');

      // Rafraîchir les données en arrière-plan une fois les écritures terminées
      void loadWorkflows();
      void loadTasksTimeline();
    } catch (err: any) {
      showAlert(err?.message || 'Erreur lors de la création', 'error');
      setWfRows(prev => prev.map(r => r.id === rowId ? { ...r, saving: false } : r));
    }
  };

  const saveAllWfRows = async () => {
    const unsaved = wfRows.filter(r => !r.saved);
    if (unsaved.length === 0) return;
    setWfSaving(true);
    for (const row of unsaved) {
      await saveWfRow(row.id);
    }
    setWfSaving(false);
  };

  const clearWfRows = () => {
    setWfRows([]);
  };

  // Fonction pour générer un accusé à partir des fichiers chargés
  const generateAccuseFromMainDocument = async (dossierAccusesIdOverride?: string): Promise<void> => {
    if (!id || !user || !courrier) return;
    
    try {
      const freshFiles = await categorieFichierService.getCategoriesFichiersByCourrier(id);
      const existing = freshFiles.find(f => f.type === 'fichier' && (f.estAccuseReception || f.nom.startsWith('AR_')));
      if (existing) {
        setAccuseGeneratedInSession(true);
        await loadDossiersFichiers(id);
        return;
      }
      // Créer le dossier "Accusés de réception" si nécessaire
      let parentId: string | undefined = dossierAccusesIdOverride ?? currentDossierAccusesId;
      if (!parentId) {
        const newDossier = await categorieFichierService.createCategorie(id, 'Accusés de réception', undefined, user.id);
        parentId = newDossier.id;
      }

      // Passer tous les fichiers — le service sélectionne et intègre tous les fichiers rendables
      const allFiles = freshFiles;
      const mainDocument = getMainDocumentForAccuse();
      const accuseFile = await generateAccusePdf(courrier, mainDocument || ({} as any), user, allFiles);

      // Enregistrer l'accusé
      const savedFile = await categorieFichierService.createFichier(id, accuseFile.name, accuseFile, parentId, user.id, accuseFile.size, true);
      
      // Mettre à jour l'affichage
      await loadDossiersFichiers(id);
      setAccuseGeneratedInSession(true);

      // Notifier l'expéditeur
      if (!savedFile.receiptAlreadyExists) await notifyExpediteurAccuseReception(courrier);
      // Automatic receipt generation must not replace the document being viewed.

      console.log('📄 [DetailCourrier] Accusé généré à partir de tous les fichiers chargés');
    } catch (err: any) {
      console.error('Erreur lors de la génération de l\'accusé:', err);
      throw err;
    }
  };

  // Notifier l'expéditeur que l'AR est disponible
  const notifyExpediteurAccuseReception = async (c: Courrier) => {
    try {
      // Notifier l'utilisateur qui a enregistré le courrier
      if (c.enregistrePar && c.enregistrePar !== user?.id) {
        await notificationService.createNotification({
          userId: c.enregistrePar,
          type: 'courrier',
          title: 'Accusé de réception disponible',
          message: `Votre courrier "${courrierReferences(c)}" a été reçu par le destinataire. L'accusé de réception est disponible.`,
          relatedId: c.id,
          relatedType: 'courrier',
          priority: 'normal',
          actionUrl: `/courriers/${c.id}`,
          metadata: {
            courrierNumero: courrierReferences(c),
            expediteur: c.expediteur,
            destinataire: c.destinataire,
            type: 'accuse_reception_disponible',
            dateGeneration: new Date().toISOString()
          }
        });
      }
    } catch (e) {
      console.warn('Erreur notification expéditeur AR:', e);
    }
  };

  // Fonction pour obtenir une description du type de fichier
  const getFileTypeDescription = (extension?: string): string => {
    if (!extension) return 'Type inconnu';
    
    const ext = extension.toLowerCase();
    switch (ext) {
      case 'pdf': return 'Document PDF';
      case 'doc':
      case 'docx': return 'Document Microsoft Word';
      case 'xls':
      case 'xlsx': return 'Classeur Microsoft Excel';
      case 'ppt':
      case 'pptx': return 'Présentation Microsoft PowerPoint';
      case 'txt': return 'Fichier texte';
      case 'jpg':
      case 'jpeg': return 'Image JPEG';
      case 'png': return 'Image PNG';
      case 'gif': return 'Image GIF';
      case 'bmp': return 'Image Bitmap';
      case 'webp': return 'Image WebP';
      default: return `Fichier ${ext.toUpperCase()}`;
    }
  };

  // Fonction pour vérifier si un fichier principal est chargé/scanné
  const hasMainDocument = (): boolean => {
    return dossiersFichiers.some(item => 
      item.type === 'fichier' && 
      !item.estAccuseReception && 
      !item.nom.startsWith('AR_') &&
      !item.nom.startsWith('annoté_') &&
      !item.nom.startsWith('traité_') &&
      !item.nom.startsWith('final_')
    );
  };

  // Fonction pour récupérer le fichier principal selon le type (priorité aux documents importants)
  const getMainDocumentForAccuse = (): CategorieFichier | null => {
    const mainFiles = dossiersFichiers.filter(item => 
      item.type === 'fichier' && 
      !item.estAccuseReception && 
      !item.nom.startsWith('AR_') &&
      !item.nom.startsWith('annoté_') &&
      !item.nom.startsWith('traité_') &&
      !item.nom.startsWith('final_')
    );

    if (mainFiles.length === 0) return null;

    // Priorité selon le type de fichier
    const typePriority = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx'];
    
    // Chercher d'abord les fichiers PDF
    let pdfFile = mainFiles.find(f => f.extension?.toLowerCase() === 'pdf');
    if (pdfFile) return pdfFile;

    // Chercher les fichiers Word
    let wordFile = mainFiles.find(f => 
      f.extension?.toLowerCase() === 'doc' || f.extension?.toLowerCase() === 'docx'
    );
    if (wordFile) return wordFile;

    // Chercher les fichiers Excel
    let excelFile = mainFiles.find(f => 
      f.extension?.toLowerCase() === 'xls' || f.extension?.toLowerCase() === 'xlsx'
    );
    if (excelFile) return excelFile;

    // Chercher les fichiers PowerPoint
    let pptFile = mainFiles.find(f => 
      f.extension?.toLowerCase() === 'ppt' || f.extension?.toLowerCase() === 'pptx'
    );
    if (pptFile) return pptFile;

    // Si aucun des types prioritaires, prendre le premier fichier image
    let imageFile = mainFiles.find(f => 
      ['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp'].includes(f.extension?.toLowerCase() || '')
    );
    if (imageFile) return imageFile;

    // En dernier recours, prendre le premier fichier disponible
    return mainFiles[0];
  };

  // Accusés de réception : fichiers marqués ou dans le dossier "Accusés de réception"
  const currentDossierAccusesId = dossiersFichiers.find(
    d => d.type === 'categorie' && d.nom === 'Accusés de réception'
  )?.id;
  // NB : détection renforcée par la convention de nommage AR_*.pdf — les AR « orphelins »
  // (flag perdu ou hors dossier) sont reconnus et ne déclenchent plus de régénération.
  const currentAccusésDeReception = dossiersFichiers.filter(
    d => d.type === 'fichier' && (d.estAccuseReception === true || d.nom.startsWith('AR_') || d.parentId === currentDossierAccusesId)
  );

  const accuseFileInputRef = React.useRef<HTMLInputElement>(null);
  const handleJoindreAccuseReception = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!id || !user || !e.target.files?.length) return;
    const file = e.target.files[0];
    e.target.value = '';
    try {
      let parentId: string | undefined = currentDossierAccusesId;
      if (!parentId) {
        const newDossier = await categorieFichierService.createCategorie(id, 'Accusés de réception', undefined, user.id);
        parentId = newDossier.id;
      }
      await categorieFichierService.createFichier(id, file.name, file, parentId, user.id, file.size, true);
      await loadDossiersFichiers(id);
      showAlert('Accusé de réception joint avec succès', 'success');
    } catch (err: any) {
      showAlert(err?.message || 'Erreur lors de l\'ajout de l\'accusé de réception', 'error');
    }
  };

  // Vérifie si l'utilisateur courant est le destinataire du courrier
  // NB: la logique doit rester cohérente avec le matching des notifications
  // dans courrierServiceFirebase (comparaison souple par inclusion) afin que
  // les secrétaires/directeurs de la direction destinataire soient bien reconnus.
  const isCurrentUserDestinataire = (): boolean => {
    if (!courrier || !user) return false;

    // DG a accès universel
    if (user.role === Role.DIRECTEUR_GENERAL) return true;

    const userNom = (user.nom || '').toLowerCase().trim();
    const userDir = (user.direction || '').toLowerCase().trim();
    const userSrv = (user.service || '').toLowerCase().trim();
    const destNom = (courrier.destinataire || '').toLowerCase().trim();
    const courDir = (courrier.direction || '').toLowerCase().trim();
    const courSrv = (courrier.service || '').toLowerCase().trim();

    // Comparaison souple : égalité OU inclusion dans un sens ou l'autre
    const softMatch = (a: string, b: string): boolean =>
      !!a && !!b && (a === b || a.includes(b) || b.includes(a));

    // Vérification par nom (personne nommément destinataire)
    if (softMatch(userNom, destNom)) return true;

    // Vérification par direction du courrier (champ structuré)
    if (softMatch(courDir, userDir)) return true;

    // Vérification par service du courrier (champ structuré)
    if (softMatch(courSrv, userSrv)) return true;

    // Vérification par le champ destinataire (texte libre) contre la direction/service de l'utilisateur
    // Cas typique : courrier adressé à "Direction Administrative et Financière" → secrétaire de cette direction
    if (softMatch(destNom, userDir)) return true;
    if (softMatch(destNom, userSrv)) return true;

    return false;
  };

  // Génération automatique d'un accusé de réception quand le DESTINATAIRE ouvre le courrier
  // ——— Idempotence (fix boucle de régénération AR) ———
  //  1) accuseGenInFlight       : verrou, une seule génération à la fois (anti course de chargement)
  //  2) accuseGenSessionCache   : mémo session, courrier déjà AR (généré ou détecté) = plus rien
  //  3) re-vérification fraîche : liste des fichiers re-chargée juste avant génération
  //     (AR créé entre-temps par un autre onglet/utilisateur → annulation)
  //  4) détection par convention AR_*.pdf : les AR orphelins (flag perdu) sont reconnus
  useEffect(() => {
    const autoGenerateAccuse = async () => {
      if (!courrier || !user || !id) return;

      // Verrou anti-course : ne jamais lancer deux générations en parallèle
      if (accuseGenInFlight.current) return;

      // Règle métier : les accusés de réception ne concernent QUE les courriers internes
      // (communication entre la Direction Générale et les directions spécifiques).
      // Aucun accusé n'est généré pour les courriers externes (monde extérieur).
      if (courrier.type !== TypeCourrier.INTERNE) return;

      // Ne rien faire si un accusé existe déjà OU si déjà généré dans cette session
      if (currentAccusésDeReception.length > 0 || accuseGeneratedInSession) {
        accuseGenSessionCache.add(id);
        return;
      }
      // Déjà AR cette session (composant remonté après navigation) → rien à faire
      if (accuseGenSessionCache.has(id)) return;

      // Seul le destinataire (ou DG) déclenche l'AR
      if (!isCurrentUserDestinataire()) return;

      // Vérifier si un fichier principal est chargé/scanné
      if (!hasMainDocument()) return;

      accuseGenInFlight.current = true;
      try {
        // Idempotence : re-vérifier avec une liste FRAÎCHE avant de générer
        let dossierARIdFrais: string | undefined;
        try {
          const fresh = await categorieFichierService.getCategoriesFichiersByCourrier(id);
          setDossiersFichiers(fresh);
          dossierARIdFrais = fresh.find(d => d.type === 'categorie' && d.nom === 'Accusés de réception')?.id;
          const arExistsFresh = fresh.some(f =>
            f.type === 'fichier' &&
            (f.estAccuseReception === true || f.nom.startsWith('AR_') || f.parentId === dossierARIdFrais)
          );
          if (arExistsFresh) {
            accuseGenSessionCache.add(id);
            return;
          }
        } catch (e) {
          throw e;
        }

        await generateAccuseFromMainDocument(dossierARIdFrais);
        await loadDossiersFichiers(id);
        accuseGenSessionCache.add(id);
        // Generated in the background; keep the original document in focus.
      } catch (err: any) {
        console.error('Erreur auto accusé de réception:', err);
        showAlert('Erreur lors de la génération de l\'accusé de réception.', 'error');
      } finally {
        accuseGenInFlight.current = false;
      }
    };

    autoGenerateAccuse();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courrier, user, id, dossiersFichiers.length, currentDossierAccusesId, currentAccusésDeReception.length, accuseGeneratedInSession]);

  // Charger la timeline des tâches quand les données sont prêtes
  useEffect(() => {
    if (courrier) {
      loadTasksTimeline();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courrier, id, workflows, assignations, annotations, dossiersFichiers]);

  // Souscrire aux événements de synchronisation temps réel (une seule fois)
  useEffect(() => {
    if (!id) return;

    const unsubscribe = realTimeTaskSyncService.subscribe((event) => {
      // Ne recharger que si l'événement concerne ce courrier
      if (event.courrierId === id) {
        // Recharger les annotations, workflows et la timeline
        // Recharger les annotations
        courrierService.getAnnotationsByCourrier(id).then(annotationsData => {
          setAnnotations(annotationsData);
        }).catch(() => {
          setAnnotations([]);
        });

        // Recharger les workflows (étapes)
        (courrierService as any).getWorkflowsByCourrierAsync(id).then((workflowsData: WorkflowEtape[]) => {
          setWorkflows(workflowsData);
        }).catch(() => {
          setWorkflows([]);
        });
      }
    });

    // Démarrer la surveillance temps réel
    realTimeTaskSyncService.startMonitoring();

    // Rafraîchissement périodique des annotations et workflows (toutes les 30 secondes)
    const refreshInterval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        // Recharger les workflows (étapes)
        (courrierService as any).getWorkflowsByCourrierAsync(id).then((workflowsData: WorkflowEtape[]) => {
          setWorkflows(prev => {
            // Ne mettre à jour que si les données ont changé
            if (JSON.stringify(prev) !== JSON.stringify(workflowsData)) {
              return workflowsData;
            }
            return prev;
          });
        }).catch(() => {});
      }
    }, 30000);

    return () => {
      unsubscribe();
      realTimeTaskSyncService.stopMonitoring();
      clearInterval(refreshInterval);
    };
  }, [id]); // Seulement id pour éviter les re-renders cycliques

  // Fonction pour rendre l'arborescence des fichiers
  const renderTree = (): React.ReactNode => {
    if (!id) return null;
    
    const allItems = dossiersFichiers;
    
    // Séparer les éléments racine (sans parentId)
    const rootItems = allItems.filter(item => !item.parentId);
    
    // Créer un map pour trouver rapidement les enfants d'un parent
    const childrenMap = new Map<string, CategorieFichier[]>();
    allItems.forEach(item => {
      if (item.parentId) {
        if (!childrenMap.has(item.parentId)) {
          childrenMap.set(item.parentId, []);
        }
        childrenMap.get(item.parentId)!.push(item);
      }
    });
    
    // Fonction récursive pour rendre un élément et ses enfants
    const renderItem = (item: CategorieFichier, currentLevel: number = 0): React.ReactNode => {
      const isExpanded = expandedDossiers.has(`folder-${item.id}`);
      const itemChildren = childrenMap.get(item.id) || [];
      const hasChildren = itemChildren.length > 0;
      
      if (item.type === 'categorie') {
        return (
          <div key={item.id} className="py-0.5 group">
            <div
              className="flex items-center gap-2 text-sm p-2 rounded-lg transition-colors hover:bg-slate-100/80"
              style={{ paddingLeft: `${currentLevel * 24}px` }}
            >
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  const key = `folder-${item.id}`;
                  setExpandedDossiers(prev => {
                    const newSet = new Set(prev);
                    if (newSet.has(key)) {
                      newSet.delete(key);
                    } else {
                      newSet.add(key);
                    }
                    return newSet;
                  });
                  if (!isExpanded) {
                    loadDossiersFichiers(id!);
                  }
                }}
                className="text-slate-500 hover:text-slate-700 w-4"
                title={isExpanded ? "Réduire" : "Développer"}
              >
                <FontAwesomeIcon icon={isExpanded ? faChevronDown : faChevronRight} className="text-xs" />
              </button>
              <FontAwesomeIcon icon={isExpanded ? faFolderOpen : faFolder} className="text-amber-500 text-base" />
              <span className="text-slate-700 font-medium flex-1">{item.nom}</span>
            </div>
            {hasChildren && isExpanded && (
              <div>
                {itemChildren.map(child => renderItem(child, currentLevel + 1))}
              </div>
            )}
          </div>
        );
      } else {
        // C'est un fichier
        const isAccuse = item.estAccuseReception === true || item.nom.startsWith('AR_') || item.parentId === currentDossierAccusesId;
        return (
          <div key={item.id} className="py-0.5 group" style={{ paddingLeft: `${currentLevel * 24}px` }}>
            <div className="flex items-center gap-2 text-sm hover:bg-slate-100/80 p-2 rounded-lg transition-colors">
              <FontAwesomeIcon
                icon={getFileIcon(item.extension)}
                className={`text-base ${getFileIconColor(item.extension)}`}
              />
              <span className="text-slate-700 flex-1 truncate">{item.nom}</span>
              {isAccuse && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-700 border border-emerald-200 shrink-0" title="Accusé de réception">
                  <FontAwesomeIcon icon={faCheckDouble} className="w-3 h-3" />
                  AR
                </span>
              )}
              <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                <button
                  onClick={() => openViewFileModal(item)}
                  className="p-1.5 text-blue-600 hover:text-blue-700 hover:bg-blue-50 rounded-lg"
                  title="Visualiser/Éditer"
                >
                  <FontAwesomeIcon icon={faEye} className="text-xs" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadFile(item)}
                  className="p-1.5 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg"
                  title="Télécharger"
                >
                  <FontAwesomeIcon icon={faDownload} className="text-xs" />
                </button>
                {canAnnotateDocument && !/^Fiche du courrier /i.test(item.nom) && ((item.extension === 'pdf' || (item.chemin || '').toLowerCase().endsWith('.pdf')) || (item.extension || '').toLowerCase().match(/^(jpe?g|png)$/) || (item.nom || '').toLowerCase().match(/\.(jpe?g|png)$/)) && !isAccuse && (
                  <button
                    onClick={() => openDocumentAnnotator(item, 1)}
                    className="p-1.5 text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg"
                    title="Annoter le document (PDF ou image)"
                  >
                    <FontAwesomeIcon icon={faCommentDots} className="text-xs" />
                  </button>
                )}
                {(hasRole(Role.SECRETAIRE) || hasRole(Role.SUPER_ADMIN) || hasRole(Role.DIRECTEUR_GENERAL)) && (
                  <button
                    onClick={() => handleDeleteFile(item.id)}
                    className="p-1.5 text-red-600 hover:text-red-700 hover:bg-red-50 rounded-lg"
                    title="Supprimer"
                  >
                    <FontAwesomeIcon icon={faTrash} className="text-xs" />
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      }
    };
    
    // Rendre tous les éléments racine
    return rootItems.map(item => renderItem(item, 0));
  };

  const getPrioriteColor = (priorite: Priorite) => {
    switch (priorite) {
      case Priorite.URGENTE:
        return 'bg-red-100 text-red-800 border-red-300';
      case Priorite.HAUTE:
        return 'bg-orange-100 text-orange-800 border-orange-300';
      case Priorite.NORMALE:
        return 'bg-blue-100 text-blue-800 border-blue-300';
      default:
        return 'bg-gray-100 text-gray-800 border-gray-300';
    }
  };

  const getPrioriteLabel = (priorite: Priorite | string | null | undefined): string => {
    if (!priorite) return 'Priorité inconnue';
    const p = String(priorite).toUpperCase() as Priorite;
    switch (p) {
      case Priorite.BASSE:
        return 'Faible';
      case Priorite.NORMALE:
        return 'Normale';
      case Priorite.HAUTE:
        return 'Urgent';
      case Priorite.URGENTE:
        return 'Très urgent';
      default:
        return String(priorite);
    }
  };

  // Skeleton de chargement pour le détail courrier
  const DetailCourrierSkeleton = () => (
    <div className="space-y-6">
      {/* Header skeleton */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-700 via-slate-800 to-slate-900 px-6 sm:px-8 py-6 sm:py-8 shadow-xl border border-slate-700/50">
        <div className="animate-pulse">
          <div className="flex flex-col gap-5">
            {/* Breadcrumb skeleton */}
            <div className="flex items-center gap-2">
              <div className="h-4 w-24 rounded bg-slate-600/50" />
              <div className="h-3 w-3 rounded bg-slate-600/30" />
              <div className="h-4 w-32 rounded bg-slate-500/50" />
            </div>
            {/* Main header content */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-slate-600/40 flex-shrink-0" />
                <div className="space-y-3 min-w-0">
                  <div className="h-8 w-48 rounded-lg bg-slate-600/50" />
                  <div className="h-4 w-64 rounded bg-slate-600/30" />
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="h-6 w-24 rounded-lg bg-slate-600/40" />
                    <div className="h-6 w-20 rounded-lg bg-slate-600/40" />
                    <div className="h-6 w-28 rounded-lg bg-slate-600/40" />
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <div className="h-10 w-24 rounded-xl bg-slate-600/40" />
                <div className="h-10 w-28 rounded-xl bg-slate-600/40" />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Info card skeleton */}
      <div className="bg-white rounded-2xl shadow-lg border border-slate-200/80 overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 bg-gradient-to-r from-slate-50 to-white">
          <div className="flex items-center gap-3 animate-pulse">
            <div className="w-10 h-10 rounded-xl bg-slate-200 flex-shrink-0" />
            <div className="space-y-2">
              <div className="h-6 w-40 rounded bg-slate-200" />
              <div className="h-3 w-56 rounded bg-slate-100" />
            </div>
          </div>
        </div>
        <div className="p-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 animate-pulse">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="bg-slate-50/50 rounded-xl p-4 border border-slate-100 space-y-2">
                <div className="flex items-center gap-2">
                  <div className="w-4 h-4 rounded bg-slate-200" />
                  <div className="h-3 w-20 rounded bg-slate-200" />
                </div>
                <div className="h-4 w-full rounded bg-slate-100" />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Files card skeleton */}
      <div className="bg-white rounded-2xl shadow-lg border border-slate-200/80 overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 bg-gradient-to-r from-slate-50 to-white">
          <div className="flex items-center gap-3 animate-pulse">
            <div className="w-10 h-10 rounded-xl bg-slate-200 flex-shrink-0" />
            <div className="space-y-2">
              <div className="h-6 w-36 rounded bg-slate-200" />
              <div className="h-3 w-24 rounded bg-slate-100" />
            </div>
          </div>
        </div>
        <div className="p-6">
          <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-8 animate-pulse space-y-3">
            <div className="h-4 w-3/4 rounded bg-slate-200" />
            <div className="h-4 w-1/2 rounded bg-slate-100" />
          </div>
        </div>
      </div>

      {/* Workflow card skeleton */}
      <div className="bg-white rounded-2xl shadow-lg border border-slate-200/80 overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 bg-gradient-to-r from-slate-50 to-white">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3 animate-pulse">
              <div className="w-10 h-10 rounded-xl bg-slate-200 flex-shrink-0" />
              <div className="space-y-2">
                <div className="h-6 w-24 rounded bg-slate-200" />
                <div className="h-3 w-16 rounded bg-slate-100" />
              </div>
            </div>
            <div className="h-10 w-32 rounded-xl bg-slate-200 animate-pulse" />
          </div>
        </div>
        <div className="p-6">
          <div className="flex justify-center py-8 animate-pulse">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-full bg-slate-200" />
              <div className="w-24 h-1 bg-slate-200" />
              <div className="w-16 h-16 rounded-full bg-slate-200" />
              <div className="w-24 h-1 bg-slate-200" />
              <div className="w-16 h-16 rounded-full bg-slate-200" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  const {root, levels, current, agent, selectedTarget} = annotationSelection(
    canAnnotateDocument ? targets : null, unitPath, agentId, Number(taskMinutes)
  );
  const selectClass = 'max-w-[230px] rounded-md border border-slate-500 bg-slate-800 px-2 py-1 text-xs text-white';
  const canWrite = !!selectedTarget && Number.isSafeInteger(selectedTarget.minutes)
    && selectedTarget.minutes >= 1 && selectedTarget.minutes <= 525600;
  const documentNotes = id && annotatorFile
    ? annotationsForContext(annotations, id, annotatorFile.id)
    : [];
  const annotationViewer = annotatorFile ? (
        <div className={previewOnly ? "flex h-dvh flex-col bg-slate-900" : "fixed inset-0 z-[120] flex flex-col bg-slate-900"}>
          <div className="flex flex-wrap items-center gap-3 px-4 py-2.5 bg-slate-900 text-white shrink-0">
            <FontAwesomeIcon icon={faCommentDots} className="text-indigo-400" />
            <h2 className="text-sm font-semibold">{canAnnotateDocument ? 'Prévisualisation et annotation' : 'Consultation du courrier'}</h2>
            <span className="text-xs text-slate-400 truncate">{annotatorFile.nom}</span>
            {viewerStatus && <span role="status" className="rounded-full bg-slate-700 px-2 py-1 text-xs">{courrierStatusLabel(viewerStatus)}</span>}
            {previewOnly && !canAnnotateDocument && viewerStatus!=='EN_TRAITEMENT' && (
              <p className="text-xs text-slate-300" role="status">
                {/^Fiche du courrier /i.test(annotatorFile.nom) ? 'Fiche du courrier · Lecture seule' : 'Lecture seule'}
              </p>
            )}
            <div className="ml-auto flex flex-wrap items-center gap-2">
            {canAnnotateDocument && targets && (
              <div className="flex flex-wrap items-center gap-2 text-xs" role="group" aria-label="Cible de l’annotation">
                <FontAwesomeIcon icon={faCrosshairs} className="text-indigo-300" />
                {root && <span className="rounded border border-slate-600 px-2 py-1 text-slate-200" title="Périmètre verrouillé">
                  {unitLabels[root.type]} · {root.nom}
                </span>}
                {levels.map(({choices, value, label}, index) => (
                  <select key={index} aria-label={label} className={selectClass} value={value}
                    onChange={e => chooseUnit([...unitPath.slice(0,index), ...(e.target.value ? [e.target.value] : [])])}>
                    <option value="">{label}</option>
                    {choices.map(unit => <option key={unit.id} value={unit.id}>
                      {unitLabels[unit.type]} · {unit.nom}{unit.headId ? '' : ' — sans responsable'}
                    </option>)}
                  </select>
                ))}
                {!!current?.agents.length && <select aria-label="Agent" value={agent?.id ?? ''} className={selectClass}
                  onChange={e => setAgentId(e.target.value)}>
                  <option value="">Agent facultatif</option>
                  {current.agents.map(person => <option key={person.id} value={person.id}>{person.nom}</option>)}
                </select>}
                {selectedTarget && <strong role="status" className="text-emerald-200">
                  Via le secrétariat · {agent?.nom ?? (current?.type==='direction'?current.nom:current?.headName)}
                </strong>}
              </div>
            )}
            {canAnnotateDocument && selectedTarget && <DurationPicker dark value={taskMinutes} onChange={setTaskMinutes}/>}
            {canAnnotateDocument && !canWrite && <span role="status" className="text-xs text-amber-200">
              {selectedTarget ? 'Indiquez un délai de 1 à 525 600 minutes.' : !targets || (!levels.length && !current?.agents.length)
                ? 'Aucune cible disponible dans votre périmètre.'
                : unitPath.length && !current?.headId ? 'Sans responsable actif. Choisissez une autre cible.'
                : 'Choisissez une cible pour annoter.'}
            </span>}
            {previewOnly&&<button className="rounded bg-indigo-600 px-2 py-1 text-xs" onClick={()=>showTracking(!tracking)} aria-expanded={tracking}>{tracking?'Masquer le suivi':'Tâches et délais'}</button>}
            {!previewOnly && <button
              type="button"
              onClick={closeDocumentAnnotator}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-200 hover:text-white hover:bg-slate-700"
              title="Voir le détail du courrier"
            >
              <FontAwesomeIcon icon={faFileAlt} className="text-xs" />
              Voir le détail
            </button>}
            <button
              type="button"
              onClick={closeDocumentAnnotator}
              className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-700"
              title="Fermer (Échap)"
            >
              <FontAwesomeIcon icon={faTimes} />
            </button>
            </div>
          </div>
          {previewOnly&&tracking&&id&&<div className="max-h-[55vh] overflow-auto bg-white p-3"><CourrierWorkflowPanel key={annotations.length} courrierId={id}/></div>}
          <div className="flex-1 min-h-0">
            {annotatorLoading || !annotatorBlobUrl ? (
              <div className="flex items-center justify-center h-full text-slate-300">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-400"></div>
                <span className="ml-3">Chargement du document…</span>
              </div>
            ) : (
              <PdfAnnotator
                key={`${id}:${annotatorFile.id}:${annotatorPage}`}
                courrierId={id || ''}
                fichierId={annotatorFile.id}
                fileUrl={annotatorBlobUrl}
                fileName={annotatorFile.nom}
                initialPage={annotatorPage}
                annotations={documentNotes}
                clock={annotationClock}
                resolutionOnly={viewerStatus==='EN_TRAITEMENT'}
                canAnnotate={canWrite}
                canManageAnnotation={(a) =>
                  (canAnnotateDocument || viewerStatus==='EN_TRAITEMENT') && !!user &&
                  (a.auteur === user.id || user.role === Role.DIRECTEUR_GENERAL || user.role === Role.SUPER_ADMIN)
                }
                resolveOrganisation={organisationForAnnotation}
                resolveAuthorName={(uid) => userService.getUserById(uid)?.nom || 'Utilisateur'}
                onClose={closeDocumentAnnotator}
                onAnnotationCreated={handleAnnotatorCreated}
                workflowTarget={canWrite ? selectedTarget : null}
              />
            )}
          </div>
        </div>
  ) : null;

  if (previewOnly) {
    return (
      <main aria-label="Prévisualisation du courrier">
        {!annotationViewer&&tracking&&id&&<CourrierWorkflowPanel courrierId={id}/>}
        {annotationViewer || (
          <section className="mx-auto max-w-2xl space-y-5 p-8">
            <Link to="/courriers" className="font-semibold text-blue-700">Retour à la liste des courriers</Link>
            <h1 className="text-2xl font-bold">Prévisualisation du courrier</h1>
            {annotatorError ? <p role="alert">{annotatorError}</p> : loadingCourrier ? (
              <p role="status">Chargement du document…</p>
            ) : (
              <Link className="block font-semibold text-blue-700" to={'/courriers/' + id}>Consulter la fiche et les pièces du courrier</Link>
            )}
          </section>
        )}
      </main>
    );
  }

  if (loadingCourrier) {
    return <DetailCourrierSkeleton />;
  }

  if (!courrier) {
    return (
      <div className="text-center py-16 px-4">
        <div className="w-16 h-16 rounded-2xl bg-amber-100 flex items-center justify-center mx-auto mb-4">
          <FontAwesomeIcon icon={faExclamationTriangle} className="w-7 h-7 text-amber-500" />
        </div>
        <h3 className="text-lg font-bold text-slate-800 mb-1">Ce courrier n'est plus disponible</h3>
        <p className="text-sm text-slate-500 mb-1">
          Le courrier associé à cette notification a été supprimé ou n'a pas été synchronisé.
        </p>
        <p className="text-xs text-slate-400 mb-6">ID : {id}</p>
        <button
          onClick={() => navigate('/courriers')}
          className="px-4 py-2 bg-primary-500 text-white rounded-lg hover:bg-primary-600 transition-colors text-sm font-medium"
        >
          Retour à la liste des courriers
        </button>
      </div>
    );
  }

  const getStatutBadge = (statut: string) => {
    const map: Record<string, string> = {
      ENREGISTRE: 'bg-slate-100 text-slate-700 border-slate-200',
      EN_ATTENTE_DG: 'bg-amber-100 text-amber-800 border-amber-200',
      EN_TRAITEMENT: 'bg-blue-100 text-blue-800 border-blue-200',
      ASSIGNE: 'bg-violet-100 text-violet-800 border-violet-200',
      TRAITE: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      ARCHIVE: 'bg-slate-100 text-slate-600 border-slate-200'
    };
    return map[statut] || 'bg-slate-100 text-slate-700 border-slate-200';
  };

  return (
    <div className="courrier-detail-page space-y-6">
      {/* En-tête dans la charte : bandeau gradient (aligné Planning / Dashboard) */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-800 via-slate-800 to-blue-900 px-6 sm:px-8 py-6 sm:py-8 shadow-xl border border-slate-700/50">
        <div className="absolute inset-0 bg-mesh opacity-40" aria-hidden />
        <div className="relative flex flex-col gap-3">
          <nav className="flex items-center gap-2 text-sm">
            <Link to="/courriers" className="text-slate-300 hover:text-white font-medium transition-colors">
              Liste des courriers
            </Link>
          </nav>
          <div className="flex flex-col xl:flex-row xl:items-start xl:justify-between gap-4">
            <div className="flex min-w-0 flex-1 items-center gap-4">
              <div className="min-w-0">
                <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                  {courrierReferences(courrier)}
                </h1>
                <p className="mt-1 text-slate-300 text-sm sm:text-base line-clamp-2">
                  {courrier.objet?.replace(/<[^>]*>/g, '') || 'Détail du courrier'}
                </p>
                <div className="mt-2">
                  <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-semibold bg-white/15 border border-white/20 text-slate-200">
                    {courrierStatusLabel(courrier.statut)}
                  </span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0 flex-wrap">
              <a href={`/courriers/${id}?mode=popout`} target="_blank" rel="noopener noreferrer" className="courrier-detail-popout" aria-label="Ouvrir à part" title="Ouvrir ce courrier dans une fenêtre séparée"><FontAwesomeIcon icon={faExternalLinkAlt}/></a>
              {/* Bouton de modification pour les secrétaires et admins */}
              {(hasRole(Role.SECRETAIRE) || hasRole(Role.SUPER_ADMIN) || hasRole(Role.DIRECTEUR_GENERAL)) && (
                <button
                  type="button"
                  onClick={() => navigate(`/enregistrer?id=${id}`)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-amber-300/40 bg-gradient-to-r from-amber-500/20 to-orange-500/20 text-white text-sm font-semibold hover:from-amber-500/30 hover:to-orange-500/30 transition-all backdrop-blur shadow-lg shadow-amber-500/20"
                  aria-label="Modifier le courrier" title="Modifier le courrier"
                >
                  <FontAwesomeIcon icon={faEdit} />
                </button>
              )}
              

              
              <button
                type="button"
                onClick={async () => {
                  try {
                    const courriers = await courrierService.getAccessibleCourriers(user?.id || '', user ? { id: user.id, role: user.role, direction: user.direction, service: user.service } : undefined);
                    setListCourriers(courriers);
                  } catch {
                    setListCourriers([]);
                  }
                  setDrawerSearch('');
                  setDrawerFilterEntityType('ALL');
                  setDrawerFilterEntityId('ALL');
                  setDrawerOpen(true);
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-white/30 bg-white/10 text-white text-sm font-semibold hover:bg-white/20 transition-all backdrop-blur"
                aria-label="Ouvrir la liste des courriers" title="Ouvrir la liste des courriers"
              >
                <FontAwesomeIcon icon={faList} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {(() => {
        const sensLc = courrier.sens === SensCourrier.SORTANT ? SensCourrier.SORTANT : SensCourrier.ENTRANT;
        const urgencyField = formulaireCourrierService.getDisplayFields(sensLc, courrier.type).find(f => isUrgencyField(f));
        const extra = courrier.extraFields as Record<string, unknown> | undefined;
        const raw = urgencyField ? ((courrier as unknown as Record<string, unknown>)[urgencyField.name] ?? extra?.[urgencyField.name]) : undefined;
        const gauge = urgencyField ? urgencyGauge(raw, urgencyField) : null;
        const urgency = gauge ? ({ low: 'BASSE', medium: 'NORMALE', high: 'HAUTE', critical: 'URGENTE' } as const)[gauge.tone] : (courrier.priorite as 'BASSE' | 'NORMALE' | 'HAUTE' | 'URGENTE') || 'NORMALE';
        const nameOf = (uid?: string | null) => (uid ? userService.getUserById(String(uid))?.nom : undefined) || undefined;
        const dgUser = userService.getUsersByRole(Role.DIRECTEUR_GENERAL)[0];
        const lastAssignation = [...assignations].sort((a, b) => new Date(b.dateAssignation).getTime() - new Date(a.dateAssignation).getTime())[0];
        const assignee = lastAssignation && String(lastAssignation.assigneA) !== String(dgUser?.id) ? nameOf(lastAssignation.assigneA) : undefined;
        const actors = {
          secretariat: nameOf(courrier.enregistrePar),
          dg: dgUser?.nom,
          unit: unitName(extra?.entiteDestinataireChemin as string) || (extra?.sousService as string) || courrier.service || courrier.direction || undefined,
          agent: assignee,
          orientedBy: lastAssignation ? nameOf(lastAssignation.assignePar) : undefined,
        };
        return <CourrierLifecycle courrier={courrier} urgency={urgency} canConfigure={hasRole(Role.SUPER_ADMIN)} actors={actors} />;
      })()}

      <details className="courrier-detail-metadata rounded-xl border border-slate-200 bg-white px-4 py-3">
        <summary className="cursor-pointer text-sm font-medium text-slate-600">Classement et caractéristiques</summary>
        <div className="mt-3 flex flex-wrap gap-2 text-sm text-slate-700">
          {[courrier.direction, courrier.service, (courrier.extraFields as Record<string, string>)?.['sousService'], courrier.sens === SensCourrier.SORTANT ? 'Courrier sortant' : 'Courrier entrant', getPrioriteLabel(courrier.priorite), courrier.type].filter(Boolean).map((value, index) => <span key={index} className="rounded-lg bg-slate-50 px-3 py-1.5">{value}</span>)}
        </div>
      </details>

      <CourrierWorkflowPanel onAccessChange={(allowed,reason)=>setAnnotationAccess({allowed,reason})} courrierId={courrier.id} onChanged={statut=>{setCourrier(previous=>previous?{...previous,statut:statut as StatutCourrier}:previous);void loadWorkflows();}}/>
      {/* Carte Informations du courrier — uniquement champs configurés dans le formulaire */}
      {(() => {
        const rawSens = courrier.sens ?? (courrier.extraFields as Record<string, string>)?.['sens'];
        const sens = rawSens === SensCourrier.SORTANT ? SensCourrier.SORTANT : SensCourrier.ENTRANT;
        const displayFields = formulaireCourrierService.getDisplayFields(sens, courrier.type);

        const getFieldValue = (c: Courrier, fieldName: string): unknown => {
          // Pour les courriers INTERNE : si destinataire est vide, utiliser expediteur comme fallback pour destinataire
          if (courrier.type === TypeCourrier.INTERNE) {
            if (fieldName === 'destinataire') return c.destinataire || (c.extraFields as Record<string, unknown>)?.[fieldName];
            if (fieldName === 'expediteur') return c.expediteur || (c.extraFields as Record<string, unknown>)?.[fieldName];
          }
          const base = (c as unknown as Record<string, unknown>)[fieldName];
          if (base !== undefined && base !== null && base !== '') return base;
          const extra = c.extraFields as Record<string, unknown> | undefined;
          const fromExtra = extra?.[fieldName];
          if (fromExtra !== undefined && fromExtra !== null && fromExtra !== '') return fromExtra;
          // Pour SORTANT+EXTERNE, si destinataire vide, chercher une valeur dans extraFields (champ configuré sous un autre nom)
          if (fieldName === 'destinataire' && sens === SensCourrier.SORTANT && c.type === TypeCourrier.EXTERNE && extra) {
            for (const [k, v] of Object.entries(extra)) {
              if (typeof v === 'string' && v.trim() && (k.toLowerCase().includes('destinataire') || k.toLowerCase().includes('recipient')))
                return v;
            }
          }
          return fromExtra;
        };

        const formatDisplayValue = (value: unknown, fieldType?: string, fieldName?: string): string => {
          if (value === null || value === undefined || value === '') return '—';
          if (fieldName === 'dateReception') {
            const date = new Date(value as string | number);
            return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('fr-FR', {timeZone: 'Africa/Kinshasa'});
          }
          if (Array.isArray(value)) return value.length > 0 ? value.join(', ') : '—';
          if (fieldType === 'datetime') {
            try {
              return new Date(value as string | number).toLocaleString('fr-FR', {
                timeZone: 'Africa/Kinshasa', day: '2-digit', month: '2-digit', year: 'numeric',
                hour: '2-digit', minute: '2-digit'
              });
            } catch {
              return String(value);
            }
          }
          return String(value);
        };

        const getIcon = (iconName?: string) => {
          if (!iconName) return null;
          const iconMap: Record<string, typeof faEnvelope> = {
            envelope: faEnvelope, 'envelope-open': faEnvelopeOpen, calendar: faCalendar,
            user: faUser, users: faUsers, building: faBuilding, tag: faTag, file: faFile,
            'file-alt': faFileAlt, 'info-circle': faInfoCircle, at: faAt, phone: faPhone,
            link: faLink, 'map-marker-alt': faMapMarkerAlt, globe: faGlobe,
          };
          return iconMap[iconName] || null;
        };

        return (
          <div className="bg-white rounded-2xl shadow-lg border border-slate-200/80 overflow-hidden">
            <div className="px-6 py-5 border-b border-slate-200 bg-gradient-to-r from-slate-50 to-white flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-500 flex items-center justify-center shadow-md shadow-blue-500/20">
                <FontAwesomeIcon icon={faInfoCircle} className="text-white" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-slate-800">Informations du courrier</h2>
                <p className="text-sm text-slate-500 mt-0.5">Champs configurés dans le formulaire de paramétrage</p>
              </div>
            </div>
            <div className="p-6">
              {displayFields.length === 0 ? (
                <p className="text-slate-500 text-sm">Aucun champ configuré pour ce type de courrier (paramétrage formulaire).</p>
              ) : (
                (() => {
                  const rows = displayFields.map(field => {
                    const value = getFieldValue(courrier, field.name);
                    const gauge = isUrgencyField(field) ? urgencyGauge(value, field) : null;
                    const formatted = field.name === 'dateReception' || field.type === 'datetime' ? formatDisplayValue(value, field.type, field.name) : formatPreviewValue(value, field.type, { max: field.max });
                    return { field, gauge, formatted, empty: !gauge && (formatted === '—' || formatted === '') };
                  });
                  const empty = rows.filter(row => row.empty);
                  return <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {rows.filter(row => !row.empty).map(({ field, gauge, formatted }) => {
                    const IconComponent = getIcon(field.icon);
                    return (
                      <div key={field.id} className="bg-slate-50/50 rounded-xl p-4 border border-slate-100">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1 flex items-center gap-2">
                          {IconComponent && <FontAwesomeIcon icon={IconComponent} className="text-slate-400" />}
                          {field.label}
                        </p>
                        {gauge ? <UrgencyMeter gauge={gauge} /> : <p className="text-slate-800 font-medium text-sm whitespace-pre-line break-words">{formatted}</p>}
                    </div>
                  );
                  })}
                </div>
                {empty.length > 0 && <p className="mt-4 text-xs text-slate-500"><span className="font-semibold">Non renseigné :</span> {empty.map(row => row.field.label).join(' · ')}</p>}
                  </>;
                })()
              )}
            </div>
          </div>
        );
      })()}

      {/* Fichiers et dossiers — style aligné aux autres cartes */}
      <div className="bg-white rounded-2xl shadow-lg border border-slate-200/80 overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 bg-gradient-to-r from-slate-50 to-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500 flex items-center justify-center shadow-md shadow-amber-500/20">
              <FontAwesomeIcon icon={faFolderOpen} className="text-white" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-800">Fichiers et dossiers</h2>
              <p className="text-sm text-slate-500 mt-0.5">
                {dossiersFichiers.length} élément{dossiersFichiers.length !== 1 ? 's' : ''}
              </p>
            </div>
          </div>
          <input
            ref={accuseFileInputRef}
            type="file"
            className="hidden"
            accept=".pdf,.doc,.docx,.xls,.xlsx,image/*"
            onChange={handleJoindreAccuseReception}
          />
          {/* Joindre un accusé de réception uniquement pour les courriers sortants externes */}
          {courrier && courrier.sens === SensCourrier.SORTANT && courrier.type === TypeCourrier.EXTERNE && (hasRole(Role.SECRETAIRE) || hasRole(Role.SUPER_ADMIN) || hasRole(Role.DIRECTEUR_GENERAL)) && (
            <button
              type="button"
              onClick={() => {
                // Vérifier qu'il existe au moins un document principal (non marqué comme accusé de réception)
                const hasMainDocument = dossiersFichiers.some(
                  (item) =>
                    item.type === 'fichier' &&
                    item.estAccuseReception !== true &&
                    !item.nom.startsWith('AR_') &&
                    item.id !== currentDossierAccusesId
                );
                if (!hasMainDocument) {
                  showAlert(
                    'Aucun document principal n\'est joint à ce courrier.\n\nVeuillez d\'abord joindre le document du courrier (lettre, PDF, etc.) avant d\'ajouter un accusé de réception.',
                    'warning',
                    'Document requis'
                  );
                  return;
                }
                accuseFileInputRef.current?.click();
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 text-white font-semibold text-sm shadow-md shadow-emerald-500/25 hover:bg-emerald-600 transition-all border border-emerald-500/20"
            >
              <FontAwesomeIcon icon={faCheckDouble} className="w-4 h-4" />
              Joindre un accusé de réception
            </button>
          )}
        </div>
        <div className="p-6 space-y-6">
          {/* Section Accusés de réception */}
          {currentAccusésDeReception.length > 0 && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
              <h3 className="text-sm font-bold text-emerald-800 flex items-center gap-2 mb-3">
                <FontAwesomeIcon icon={faCheckDouble} className="w-4 h-4" />
                Accusés de réception ({currentAccusésDeReception.length})
              </h3>
              <ul className="space-y-2">
                {currentAccusésDeReception.map((fichier) => (
                  <li key={fichier.id} className="flex items-center gap-3 p-2 rounded-lg bg-white border border-emerald-100 hover:bg-emerald-50/50 transition-colors">
                    <FontAwesomeIcon icon={getFileIcon(fichier.extension)} className={`text-base ${getFileIconColor(fichier.extension)} flex-shrink-0`} />
                    <span className="text-sm font-medium text-slate-800 truncate flex-1">{fichier.nom}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button type="button" onClick={() => openViewFileModal(fichier)} className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg" title="Visualiser">
                        <FontAwesomeIcon icon={faEye} className="text-xs" />
                      </button>
                      <button type="button" onClick={() => handleDownloadFile(fichier)} className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg" title="Télécharger">
                        <FontAwesomeIcon icon={faDownload} className="text-xs" />
                      </button>
                      {(hasRole(Role.SECRETAIRE) || hasRole(Role.SUPER_ADMIN) || hasRole(Role.DIRECTEUR_GENERAL)) && (
                        <button type="button" onClick={() => handleDeleteFile(fichier.id)} className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg" title="Supprimer">
                          <FontAwesomeIcon icon={faTrash} className="text-xs" />
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {dossiersFichiers.length > 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 max-h-96 overflow-y-auto">
              {renderTree()}
            </div>
          ) : (
            <div className="text-center py-12 rounded-xl border border-dashed border-slate-200 bg-slate-50/50">
              <FontAwesomeIcon icon={faFolderOpen} className="text-4xl text-slate-300 mb-3" />
              <p className="text-slate-500 font-medium">Aucun fichier ou dossier</p>
              <p className="text-sm text-slate-400 mt-1">Les pièces jointes et accusés de réception apparaîtront ici</p>
            </div>
          )}
        </div>
      </div>

      {annotations.some(annotation => !annotation.workflowEtapeId) && <details className="rounded-xl border border-slate-200 bg-white p-4"><summary className="cursor-pointer text-sm font-medium text-slate-600">Annotations complémentaires</summary><div className="mt-3 space-y-3">{annotations.filter(annotation => !annotation.workflowEtapeId).map(annotation => <p key={annotation.id} className="whitespace-pre-wrap text-sm text-slate-700">{annotation.contenu}</p>)}</div></details>}

      {/* Modal de visualisation des fichiers — en avant-plan */}
      {showViewFileModal && viewFileData && createPortal(
        <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-[50002]" onClick={() => closeViewFileModal()}>
          <div className="bg-white rounded-lg shadow-xl max-w-6xl w-full mx-4 max-h-[90vh] min-h-[70vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-4 border-b bg-gray-50">
              <div className="flex items-center gap-3">
                <FontAwesomeIcon 
                  icon={getFileIcon(viewFileData.fichier.extension)} 
                  className={`text-2xl ${getFileIconColor(viewFileData.fichier.extension)}`}
                />
                <div>
                  <h3 className="text-lg font-semibold text-gray-900">{viewFileData.fichier.nom}</h3>
                  <p className="text-sm text-gray-500">
                    {viewFileData.fichier.extension?.toUpperCase()} • 
                    {viewFileData.fichier.taille ? ` ${(viewFileData.fichier.taille / 1024).toFixed(2)} KB` : ''}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {(['doc', 'docx', 'xls', 'xlsx'].includes(viewFileData.fichier.extension || '') && editMode === 'view') && (
                  <button
                    onClick={() => setEditMode('edit')}
                    className="p-2 text-green-600 hover:text-green-700 hover:bg-green-50 rounded-lg"
                    title="Éditer"
                  >
                    <FontAwesomeIcon icon={faEdit} />
                  </button>
                )}
                {editMode === 'edit' && (
                  <button
                    onClick={() => setEditMode('view')}
                    className="p-2 text-gray-600 hover:text-gray-700 hover:bg-gray-100 rounded-lg"
                    title="Retour à la visualisation"
                  >
                    <FontAwesomeIcon icon={faEye} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDownloadViewedFile}
                  className="p-2 text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-lg"
                  title="Télécharger"
                >
                  <FontAwesomeIcon icon={faDownload} />
                </button>
                <button
                  type="button"
                  onClick={handleOpenViewedFileInNewTab}
                  className="p-2 text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-lg"
                  title="Ouvrir dans un nouvel onglet"
                >
                  <FontAwesomeIcon icon={faExpand} />
                </button>
                {(hasRole(Role.SECRETAIRE) || hasRole(Role.SUPER_ADMIN) || hasRole(Role.DIRECTEUR_GENERAL)) && (
                  <button
                    onClick={() => handleDeleteFile(viewFileData.fichier.id)}
                    className="p-2 text-red-600 hover:text-red-700 hover:bg-red-50 rounded-lg"
                    title="Supprimer"
                  >
                    <FontAwesomeIcon icon={faTrash} />
                  </button>
                )}
                <button
                  onClick={closeViewFileModal}
                  className="p-2 text-gray-400 hover:text-gray-600"
                >
                  <FontAwesomeIcon icon={faTimes} />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-4 bg-[#d1d5db] min-h-[50vh] flex flex-col">
              {viewFileData.url && !/\/o\?name=/.test(viewFileData.url) && (
                <div className="flex flex-wrap gap-2 justify-center mb-3">
                  <button
                    type="button"
                    onClick={handleOpenViewedFileInNewTab}
                    className="text-sm px-3 py-1.5 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 text-gray-700"
                  >
                    <FontAwesomeIcon icon={faExpand} className="mr-1.5" />
                    Ouvrir dans un nouvel onglet (affichage fiable)
                  </button>
                </div>
              )}
              {(!viewFileData.url || /\/o\?name=/.test(viewFileData.url)) ? (
                <div className="w-full flex-1 min-h-[280px] flex flex-col items-center justify-center gap-4 p-6 bg-white rounded-lg border-2 border-gray-300 shadow-inner">
                  {viewFileData.loadDone !== true ? (
                    <>
                      <span className="text-gray-500">Chargement du fichier...</span>
                      <div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
                    </>
                  ) : (
                    <>
                      <p className="text-gray-700 text-center max-w-md font-medium">
                        Aperçu non disponible. Utilisez l'un des boutons ci-dessous pour télécharger ou ouvrir le fichier dans un nouvel onglet.
                      </p>
                      <div className="flex flex-wrap gap-3 justify-center">
                        <button
                          type="button"
                          onClick={handleDownloadViewedFile}
                          className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
                        >
                          <FontAwesomeIcon icon={faDownload} />
                          Télécharger
                        </button>
                        <button
                          type="button"
                          onClick={handleOpenViewedFileInNewTab}
                          className="inline-flex items-center gap-2 px-4 py-2 bg-gray-600 text-white rounded-lg hover:bg-gray-700"
                        >
                          <FontAwesomeIcon icon={faExpand} />
                          Ouvrir dans un nouvel onglet
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ) : viewFileData.fichier.extension === 'pdf' || viewFileData.fichier.chemin?.endsWith('.pdf') ? (
                <div className="flex flex-col flex-1 min-h-0">
                  <iframe
                    src={viewFileData.url}
                    title={viewFileData.fichier.nom}
                    className="flex-1 w-full rounded-lg"
                    style={{ minHeight: 'calc(90vh - 140px)', border: 'none' }}
                  />
                </div>
              ) : ['jpg', 'jpeg', 'png', 'gif', 'bmp', 'svg'].includes(viewFileData.fichier.extension || '') ? (
                <div className="flex flex-col h-full min-h-[60vh]">
                  <div className="flex-shrink-0 flex flex-wrap items-center gap-3 p-3 bg-white border-b border-gray-200 rounded-t-lg">
                    <span className="text-sm font-medium text-gray-600">Afficher :</span>
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => setImagePreviewZoom(z => Math.max(0.25, z - 0.25))} className="p-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700" title="Zoom arrière">
                        <FontAwesomeIcon icon={faMagnifyingGlassMinus} className="w-4 h-4" />
                      </button>
                      <span className="text-sm text-gray-600 min-w-[3rem] text-center">{Math.round(imagePreviewZoom * 100)} %</span>
                      <button type="button" onClick={() => setImagePreviewZoom(z => Math.min(3, z + 0.25))} className="p-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700" title="Zoom avant">
                        <FontAwesomeIcon icon={faMagnifyingGlassPlus} className="w-4 h-4" />
                      </button>
                    </div>
                    <button type="button" onClick={() => { setImagePreviewZoom(1); setImagePreviewRotation(0); }} className="px-3 py-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 text-sm" title="Réinitialiser">
                      <FontAwesomeIcon icon={faExpand} className="mr-1.5" /> Réinitialiser
                    </button>
                    <div className="h-4 w-px bg-gray-300" />
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => setImagePreviewRotation(r => (r - 90 + 360) % 360 as 0 | 90 | 180 | 270)} className="p-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700" title="Pivoter à gauche">
                        <FontAwesomeIcon icon={faRotateLeft} className="w-4 h-4" />
                      </button>
                      <span className="text-sm text-gray-600 min-w-[2.5rem] text-center">{imagePreviewRotation}°</span>
                      <button type="button" onClick={() => setImagePreviewRotation(r => (r + 90) % 360 as 0 | 90 | 180 | 270)} className="p-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700" title="Pivoter à droite">
                        <FontAwesomeIcon icon={faRotateRight} className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="h-4 w-px bg-gray-300" />
                    <div className="flex items-center gap-1">
                      <span className="text-sm text-gray-600">Ajuster :</span>
                      {(['contain', 'cover', 'fill'] as const).map(fit => (
                        <button key={fit} type="button" onClick={() => setImagePreviewFit(fit)}
                          className={`px-3 py-1.5 rounded-lg text-sm ${ imagePreviewFit === fit ? 'bg-blue-600 text-white' : 'bg-gray-100 hover:bg-gray-200 text-gray-700' }`}
                          title={fit === 'contain' ? 'Contenir (voir tout)' : fit === 'cover' ? 'Couvrir (remplir)' : 'Étirer'}
                        >
                          {fit === 'contain' ? 'Contenir' : fit === 'cover' ? 'Couvrir' : 'Étirer'}
                        </button>
                      ))}
                    </div>
                    {imagePreviewSize && <span className="ml-auto text-xs text-gray-400">{imagePreviewSize.w} × {imagePreviewSize.h} px</span>}
                  </div>
                  <div className="flex-1 min-h-[50vh] overflow-auto flex items-center justify-center p-4 bg-[#d1d5db]">
                    <div className="bg-white rounded-sm overflow-hidden relative flex items-center justify-center min-h-[300px] w-full"
                      style={{ boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1), 0 10px 25px -5px rgba(0,0,0,0.12)', maxHeight: 'min(75vh, 640px)', maxWidth: '100%' }}
                    >
                      <img
                        key={viewFileData.url}
                        src={viewFileData.url}
                        alt={viewFileData.fichier.nom}
                        onLoad={e => { const img = e.currentTarget; if (img.naturalWidth) setImagePreviewSize({ w: img.naturalWidth, h: img.naturalHeight }); }}
                        className="max-w-full max-h-full w-auto h-auto origin-center transition-transform duration-150 object-contain"
                        style={{ objectFit: imagePreviewFit, transform: `scale(${imagePreviewZoom}) rotate(${imagePreviewRotation}deg)`, minHeight: 1 }}
                      />
                    </div>
                  </div>
                </div>
              ) : ['doc', 'docx'].includes(viewFileData.fichier.extension || '') ? (
                editMode === 'edit' ? (
                  <WordEditor
                    fileUrl={viewFileData.url}
                    fileName={viewFileData.fichier.nom}
                    onSave={() => { showAlert('Fichier modifié avec succès', 'success'); setEditMode('view'); }}
                    onCancel={() => setEditMode('view')}
                  />
                ) : (
                  (() => {
                    const isBlobUrl = viewFileData.url.startsWith('blob:');
                    if (isBlobUrl) {
                      return (
                        <div className="w-full h-full flex flex-col items-center justify-center p-8 bg-white">
                          <FontAwesomeIcon icon={getFileIcon(viewFileData.fichier.extension)} className={`text-6xl ${getFileIconColor(viewFileData.fichier.extension)} mb-4`} />
                          <p className="text-gray-600 mb-4 text-center">Cliquez sur "Éditer" pour modifier ce document Word directement dans le navigateur.</p>
                          <div className="flex gap-3">
                            <button onClick={() => setEditMode('edit')} className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 flex items-center gap-2">
                              <FontAwesomeIcon icon={faEdit} /> Éditer
                            </button>
                            <a href={viewFileData.url} download={viewFileData.fichier.nom} className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center gap-2">
                              <FontAwesomeIcon icon={faDownload} /> Télécharger
                            </a>
                          </div>
                        </div>
                      );
                    }
                    return (
                      <div className="w-full h-full flex flex-col">
                        <div className="flex-1 overflow-hidden">
                          <iframe
                            src={`https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(viewFileData.url)}`}
                            className="w-full h-full border-0"
                            title={viewFileData.fichier.nom}
                            style={{ minHeight: '600px' }}
                          />
                        </div>
                        <div className="p-3 bg-white border-t border-gray-200 flex items-center justify-between">
                          <p className="text-sm text-gray-600">Mode aperçu — cliquez sur "Éditer" pour modifier</p>
                          <button onClick={() => setEditMode('edit')} className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 text-sm flex items-center gap-2">
                            <FontAwesomeIcon icon={faEdit} /> Éditer
                          </button>
                        </div>
                      </div>
                    );
                  })()
                )
              ) : ['xls', 'xlsx'].includes(viewFileData.fichier.extension || '') ? (
                editMode === 'edit' ? (
                  <ExcelEditor
                    fileUrl={viewFileData.url}
                    fileName={viewFileData.fichier.nom}
                    onSave={() => { showAlert('Fichier modifié avec succès', 'success'); setEditMode('view'); }}
                    onCancel={() => setEditMode('view')}
                  />
                ) : (
                  (() => {
                    const isBlobUrl = viewFileData.url.startsWith('blob:');
                    if (isBlobUrl) {
                      return (
                        <div className="w-full h-full flex flex-col items-center justify-center p-8 bg-white">
                          <FontAwesomeIcon icon={getFileIcon(viewFileData.fichier.extension)} className={`text-6xl ${getFileIconColor(viewFileData.fichier.extension)} mb-4`} />
                          <p className="text-gray-600 mb-4 text-center">Cliquez sur "Éditer" pour modifier ce fichier Excel directement dans le navigateur.</p>
                          <div className="flex gap-3">
                            <button onClick={() => setEditMode('edit')} className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 flex items-center gap-2">
                              <FontAwesomeIcon icon={faEdit} /> Éditer
                            </button>
                            <a href={viewFileData.url} download={viewFileData.fichier.nom} className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center gap-2">
                              <FontAwesomeIcon icon={faDownload} /> Télécharger
                            </a>
                          </div>
                        </div>
                      );
                    }
                    return (
                      <div className="w-full h-full flex flex-col">
                        <div className="flex-1 overflow-hidden">
                          <iframe
                            src={`https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(viewFileData.url)}`}
                            className="w-full h-full border-0"
                            title={viewFileData.fichier.nom}
                            style={{ minHeight: '600px' }}
                          />
                        </div>
                        <div className="p-3 bg-white border-t border-gray-200 flex items-center justify-between">
                          <p className="text-sm text-gray-600">Mode aperçu — cliquez sur "Éditer" pour modifier</p>
                          <button onClick={() => setEditMode('edit')} className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 text-sm flex items-center gap-2">
                            <FontAwesomeIcon icon={faEdit} /> Éditer
                          </button>
                        </div>
                      </div>
                    );
                  })()
                )
              ) : (
                <div className="flex flex-col items-center justify-center h-full text-center p-8">
                  <FontAwesomeIcon 
                    icon={getFileIcon(viewFileData.fichier.extension)} 
                    className={`text-6xl ${getFileIconColor(viewFileData.fichier.extension)} mb-4`}
                  />
                  <p className="text-gray-600 mb-4">Aperçu non disponible pour ce type de fichier</p>
                  <a
                    href={viewFileData.url}
                    download={viewFileData.fichier.nom}
                    className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
                  >
                    <FontAwesomeIcon icon={faDownload} className="mr-2" />
                    Télécharger
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      , document.body)}

      {/* Overlay du drawer — P9 : createPortal(document.body) — même famille de bug
          que la modale annotateur (P7) : contexte de pile intermédiaire / transform
          qui piège le positionnement fixed du drawer. */}
      {drawerOpen && createPortal(
        <>
        <div className="fixed inset-0 z-[50000]" onClick={() => setDrawerOpen(false)} />
          <div
            className="fixed top-0 right-0 bottom-0 w-full max-w-md bg-white shadow-2xl flex flex-col border-l border-slate-200 animate-in slide-in-from-right duration-200 z-[50001]"
            role="dialog"
            aria-label="Liste des courriers"
          >
            <div className="px-4 py-4 border-b border-slate-200 bg-gradient-to-r from-slate-50 to-white flex items-center justify-between shrink-0">
              <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                <FontAwesomeIcon icon={faList} className="text-slate-500" />
                Liste des courriers
              </h2>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-2 rounded-xl text-slate-500 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                aria-label="Fermer"
              >
                <FontAwesomeIcon icon={faTimes} />
              </button>
            </div>
            <div className="p-3 border-b border-slate-200 shrink-0 space-y-3">
              <input
                type="search"
                value={drawerSearch}
                onChange={(e) => setDrawerSearch(e.target.value)}
                placeholder="Rechercher un courrier..."
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50/50 text-slate-800 placeholder-slate-400 focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 text-sm"
              />
              {/* Filtres Direction / Service / Sous-service */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Filtres</span>
                  {drawerFilterSelectionIds.some(Boolean) && (
                    <button
                      type="button"
                      onClick={() => { setDrawerFilterSelectionIds([]); setDrawerFilterEntityType('ALL'); setDrawerFilterEntityId('ALL'); }}
                      className="text-xs font-medium text-blue-600 hover:text-blue-700 hover:underline"
                    >
                      Réinitialiser
                    </button>
                  )}
                </div>
                {drawerFilterLevels.map((level, i) => {
                  const parentId = i === 0 ? null : (drawerFilterSelectionIds[i - 1] ?? null);
                  const options = i === 0
                    ? entiteOrganisationnelleService.getDirectionsForFilters()
                    : parentId
                      ? entiteOrganisationnelleService.getEntitiesByParent(parentId).filter(e => e.type === level.code).sort((a, b) => (a.ordre ?? 0) - (b.ordre ?? 0))
                      : [];
                  const selectedId = drawerFilterSelectionIds[i] ?? null;
                  const selectedNom = selectedId ? entiteOrganisationnelleService.getEntityById(selectedId)?.nom ?? '' : '';
                  const icon = level.code === 'direction' ? faBuilding : level.code === 'division' ? faLayerGroup : level.code === 'service' ? faUsers : faFolder;
                  return (
                    <div key={level.code}>
                      <label className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wide mb-1">{level.libelleSingulier}</label>
                      <SearchableSelect
                        options={options.map(e => ({ value: e.nom, label: e.nom }))}
                        value={selectedNom}
                        onChange={(nom) => {
                          const entity = options.find(e => e.nom === nom);
                          const id = entity?.id ?? null;
                          setDrawerFilterSelectionIds(prev => {
                            const next = [...prev];
                            while (next.length <= i) next.push(null);
                            next[i] = id;
                            for (let j = i + 1; j < next.length; j++) next[j] = null;
                            return next;
                          });
                        }}
                        emptyOption={`Tous les ${level.libellePluriel.toLowerCase()}`}
                        searchPlaceholder={`Rechercher un(e) ${level.libelleSingulier.toLowerCase()}...`}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-3">
              {(() => {
                const q = drawerSearch.trim().toLowerCase();
                let filtered = q
                  ? listCourriers.filter(
                      (c) =>
                        courrierSearchReferences(c).toLowerCase().includes(q) ||
                        (c.objet || '').toLowerCase().includes(q) ||
                        (c.expediteur || '').toLowerCase().includes(q) ||
                        (c.destinataire || '').toLowerCase().includes(q) ||
                        (c.direction || '').toLowerCase().includes(q) ||
                        (c.service || '').toLowerCase().includes(q)
                    )
                  : listCourriers;
                if (drawerFilterEntityType !== 'ALL' && drawerFilterEntityId !== 'ALL') {
                  const entityType = drawerFilterEntityType;
                  const entityId = drawerFilterEntityId;
                  filtered = filtered.filter(c => {
                    if (entityType === 'direction') {
                      return c.direction === entityId;
                    } else if (entityType === 'service') {
                      return c.service === entityId;
                    } else if (entityType === 'sous-service') {
                      return (c.extraFields as Record<string, string>)?.['sousService'] === entityId;
                    }
                    return false;
                  });
                }
                const sorted = [...filtered].sort(
                  (a, b) => new Date(b.dateEnregistrement).getTime() - new Date(a.dateEnregistrement).getTime()
                );
                if (sorted.length === 0) {
                  return (
                    <div className="text-center py-12">
                      <FontAwesomeIcon icon={faFileAlt} className="text-4xl text-slate-300 mb-3" />
                      <p className="text-slate-500 font-medium">
                        {listCourriers.length === 0 ? 'Aucun courrier chargé' : 'Aucun résultat'}
                      </p>
                      <p className="text-sm text-slate-400 mt-1">
                        {listCourriers.length === 0 ? 'Ouvrez la liste depuis la page Courriers' : 'Modifiez la recherche'}
                      </p>
                    </div>
                  );
                }
                return (
                  <ul className="space-y-2">
                    {sorted.map((c) => {
                      const isCurrent = c.id === id;
                      return (
                        <li key={c.id}>
                          <button
                            type="button"
                            onClick={() => {
                              navigate(`/courriers/${c.id}`);
                              setDrawerOpen(false);
                            }}
                            className={`w-full text-left p-3 rounded-xl border transition-all ${
                              isCurrent
                                ? 'bg-blue-50 border-blue-200 ring-2 ring-blue-500/30'
                                : 'bg-white border-slate-200 hover:bg-slate-50 hover:border-slate-300'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className="font-semibold text-slate-800 truncate">{courrierReferences(c)}</span>
                              <span className={`shrink-0 text-xs font-medium px-2 py-0.5 rounded-lg border ${getStatutBadge(c.statut)}`}>
                                {c.statut.replace(/_/g, ' ')}
                              </span>
                            </div>
                            <p className="text-sm text-slate-600 line-clamp-2">{c.objet || '—'}</p>
                            <p className="text-xs text-slate-400 mt-1">
                              {new Date(c.dateEnregistrement).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })}
                              {(c.direction || c.service) && (
                                <span className="ml-2">
                                  • {[c.direction, c.service].filter(Boolean).join(' / ')}
                                </span>
                              )}
                            </p>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                );
              })()}
            </div>
          </div>
        </>,
        document.body
      )}

      {/* CustomDialog */}
      {dialog.isOpen && (
        <CustomDialog
          isOpen={dialog.isOpen}
          message={dialog.message}
          type={dialog.type}
          title={dialog.title}
          confirmText={dialog.confirmText}
          cancelText={dialog.cancelText}
          onConfirm={dialog.onConfirm}
          onCancel={dialog.onCancel}
          onClose={closeDialog}
        />
      )}

      {annotationViewer && createPortal(annotationViewer, document.body)}
    </div>
  );
};

const unitLabels:Record<string,string> = {direction:'Direction', division:'Division', bureau:'Bureau', service:'Service'};

function annotationSelection(targets:AnnotationTargets|null, path:string[], agentId:string, minutes:number) {
  const units = targets?.units ?? [];
  const root = units.find(unit => unit.id === targets?.rootId);
  const general = targets?.rootId === null;
  let current = root ?? (general ? units.find(u => u.type === 'direction_generale') : undefined);
  const levels:Array<{choices:typeof units; value:string; label:string}> = [];
  const order = Object.keys(unitLabels);
  for (let depth=0; depth<3; depth++) {
    const first = general && depth===0;
    const choices = units.filter(u => first
      ? u.type === 'direction' || (u.type === 'division' && !units.some(p=>p.id===u.parentId && p.type==='direction'))
      : current && u.parentId===current.id && u.id!==current.id
    ).sort((a,b)=>order.indexOf(a.type)-order.indexOf(b.type));
    if (!choices.length) break;
    const next = choices.find(u=>u.id===path[depth]);
    const label = [...new Set(choices.map(u=>unitLabels[u.type]))].join(' / ');
    levels.push({choices, value:next?.id ?? '', label});
    if (!next) break;
    current = next;
  }
  const agent = current?.agents.find(a=>a.id===agentId);
  const selectedTarget = agent ? {type:'USER' as const,id:agent.id,nom:agent.nom,minutes}
    : !agentId && current && (current.headId||current.type==='direction') && current!==root && current.type!=='direction_generale'
      ? {type:'ENTITE' as const,id:current.id,nom:current.nom,headId:current.headId??undefined,minutes} : null;
  return {root,levels,current,agent,selectedTarget};
}

// Route changes must unmount pending loads, document state and annotation drafts.
const ScopedDetailCourrier: React.FC<DetailCourrierProps> = (props) => {
  const { id } = useParams<{ id: string }>();
  const { search } = useLocation();
  return <DetailCourrier key={props.previewOnly ? id + search : id} {...props} />;
};
export default ScopedDetailCourrier;

