// Paramétrage des scanneurs fait dans l'administration, commun à tous les postes.
// L'administrateur le publie sur le serveur ; chaque poste le récupère et l'applique localement
// (liste des scanneurs, scanneur par défaut, réglages de numérisation, méthode de détection),
// puis l'agent de numérisation du poste vérifie directement les scanneurs de l'administration.
import { laravelApiService } from './laravelApiService';
import { userSettingsService } from './userSettingsService';
import {
  DEFAULT_SCAN_SETTINGS,
  type Scanner,
  type ScanSettings,
  type ScannerDetectionApproach,
} from './scannerService';

export interface SharedScanner {
  id: string;
  name: string;
  manufacturer: string;
  model: string;
  type: Scanner['type'];
  ipAddress?: string;
  protocol?: 'escl';
  escl?: { base: string };
  capabilities: Scanner['capabilities'];
  /** Correction de rotation propre au scanneur, par source (degrés, sens horaire). */
  rotation?: ScannerRotation;
}

export type QuarterTurn = 0 | 90 | 180 | 270;
export interface ScannerRotation { vitre: QuarterTurn; bac: QuarterTurn }
const QUARTERS: QuarterTurn[] = [0, 90, 180, 270];
const quarter = (value: unknown): QuarterTurn => (QUARTERS.includes(Number(value) as QuarterTurn) ? Number(value) as QuarterTurn : 0);

export interface SharedScannerSettings {
  version: 1;
  scanners: SharedScanner[];
  defaultScannerId?: string;
  scanSettings?: ScanSettings;
  detectionApproach?: ScannerDetectionApproach;
  preferSystemDriver?: boolean;
  publishedAt?: string;
}

const LOCAL_KEY = 'scanner_shared_settings';
/** Publication déjà appliquée sur ce poste (date de publication). */
const APPLIED_KEY = 'scanner_shared_settings_applied';
const SCANNERS_KEY = 'scanners';
const APPROACHES: ScannerDetectionApproach[] = ['auto', 'sane', 'network', 'system'];
const SYNC_INTERVAL_MS = 2 * 60 * 1000;

let lastSync = 0;
let pending: Promise<SharedScannerSettings | null> | null = null;

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

/** Valide ce que renvoie le serveur : seules les valeurs attendues sont gardées. */
export function parseSharedSettings(raw: unknown): SharedScannerSettings | null {
  if (!isObject(raw) || !Array.isArray(raw.scanners)) return null;
  const scanners: SharedScanner[] = raw.scanners.filter(isObject).flatMap((s): SharedScanner[] => {
    if (typeof s.id !== 'string' || !s.id || typeof s.name !== 'string') return [];
    const caps = isObject(s.capabilities) ? s.capabilities : {};
    const escl = isObject(s.escl) && typeof s.escl.base === 'string' ? { base: s.escl.base } : undefined;
    const rotation = isObject(s.rotation) ? { vitre: quarter(s.rotation.vitre), bac: quarter(s.rotation.bac) } : undefined;
    return [{
      id: s.id,
      name: s.name,
      manufacturer: typeof s.manufacturer === 'string' ? s.manufacturer : '',
      model: typeof s.model === 'string' ? s.model : '',
      type: (typeof s.type === 'string' ? s.type : 'network') as Scanner['type'],
      ipAddress: typeof s.ipAddress === 'string' ? s.ipAddress : undefined,
      protocol: s.protocol === 'escl' ? 'escl' : undefined,
      escl,
      rotation,
      capabilities: {
        color: caps.color !== false,
        duplex: caps.duplex === true,
        resolution: Array.isArray(caps.resolution) ? caps.resolution.filter((n): n is number => typeof n === 'number') : [300],
        formats: Array.isArray(caps.formats) ? caps.formats.filter((f): f is string => typeof f === 'string') : ['PDF'],
      },
    }];
  });
  const approach = APPROACHES.includes(raw.detectionApproach as ScannerDetectionApproach)
    ? (raw.detectionApproach as ScannerDetectionApproach) : undefined;
  return {
    version: 1,
    scanners,
    defaultScannerId: typeof raw.defaultScannerId === 'string' ? raw.defaultScannerId : undefined,
    scanSettings: isObject(raw.scanSettings) ? { ...DEFAULT_SCAN_SETTINGS, ...(raw.scanSettings as Partial<ScanSettings>) } : undefined,
    detectionApproach: approach,
    preferSystemDriver: typeof raw.preferSystemDriver === 'boolean' ? raw.preferSystemDriver : undefined,
    publishedAt: typeof raw.publishedAt === 'string' ? raw.publishedAt : undefined,
  };
}

/**
 * Applique le paramétrage de l'administration sur ce poste.
 * Les réglages (vitre/bac, résolution, méthode de détection…) ne sont repris qu'à chaque NOUVELLE
 * publication : entre deux publications, un réglage modifié sur le poste n'est pas écrasé.
 */
function applyLocally(settings: SharedScannerSettings): void {
  localStorage.setItem(LOCAL_KEY, JSON.stringify(settings));
  const publication = settings.publishedAt ?? '';
  if (publication && localStorage.getItem(APPLIED_KEY) !== publication) {
    if (settings.scanSettings) void userSettingsService.saveSettings('scan_settings', settings.scanSettings);
    if (settings.detectionApproach) void userSettingsService.saveSettings('scanner_detection_approach', settings.detectionApproach);
    if (settings.preferSystemDriver !== undefined) void userSettingsService.saveSettings('scanner_prefer_system_driver', settings.preferSystemDriver);
    localStorage.setItem(APPLIED_KEY, publication);
  }
  // Scanneurs de l'administration ajoutés à la liste du poste (ceux déjà connus gardent leur statut).
  let saved: Scanner[] = [];
  try { saved = JSON.parse(localStorage.getItem(SCANNERS_KEY) || '[]'); } catch { saved = []; }
  const known = new Set(saved.map(s => s.id));
  const added: Scanner[] = settings.scanners
    .filter(s => !known.has(s.id))
    .map(s => ({ ...s, status: 'offline' as const }));
  if (added.length) localStorage.setItem(SCANNERS_KEY, JSON.stringify([...saved, ...added]));
}

/** Dernier paramétrage de l'administration connu sur ce poste (sans appel réseau). */
export function getSharedSettings(): SharedScannerSettings | null {
  try { return parseSharedSettings(JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null')); } catch { return null; }
}

/**
 * Récupère le paramétrage de l'administration et l'applique sur ce poste.
 * Silencieux si le serveur ne répond pas : le dernier paramétrage connu reste appliqué.
 */
export async function syncSharedSettings({ force = false } = {}): Promise<SharedScannerSettings | null> {
  if (!laravelApiService.isConfigured()) return getSharedSettings();
  if (!force && Date.now() - lastSync < SYNC_INTERVAL_MS) return getSharedSettings();
  if (pending) return pending;
  pending = (async () => {
    try {
      const settings = parseSharedSettings(await laravelApiService.getScannerSettings());
      lastSync = Date.now();
      if (settings) applyLocally(settings);
      return settings ?? getSharedSettings();
    } catch {
      return getSharedSettings();
    } finally {
      pending = null;
    }
  })();
  return pending;
}

/** Publie le paramétrage pour tous les postes (administration). */
export async function publishSharedSettings(input: {
  scanners: Scanner[];
  rotations?: Record<string, ScannerRotation>;
  defaultScannerId?: string;
  scanSettings: ScanSettings;
  detectionApproach: ScannerDetectionApproach;
  preferSystemDriver: boolean;
}): Promise<SharedScannerSettings> {
  const settings: SharedScannerSettings = {
    version: 1,
    scanners: input.scanners.map(s => ({
      id: s.id,
      name: s.name,
      manufacturer: s.manufacturer,
      model: s.model,
      type: s.type,
      ipAddress: s.ipAddress,
      protocol: s.protocol,
      escl: s.escl,
      capabilities: s.capabilities,
      rotation: input.rotations?.[s.id],
    })),
    defaultScannerId: input.defaultScannerId,
    scanSettings: input.scanSettings,
    detectionApproach: input.detectionApproach,
    preferSystemDriver: input.preferSystemDriver,
    publishedAt: new Date().toISOString(),
  };
  await laravelApiService.saveScannerSettings(settings as unknown as Record<string, unknown>);
  lastSync = Date.now();
  // Sur le poste de l'administrateur, la publication est déjà appliquée (ses propres réglages).
  localStorage.setItem(LOCAL_KEY, JSON.stringify(settings));
  if (settings.publishedAt) localStorage.setItem(APPLIED_KEY, settings.publishedAt);
  return settings;
}

/** Adresses eSCL des scanneurs de l'administration : l'agent les vérifie directement. */
export function sharedEsclBases(): string[] {
  return (getSharedSettings()?.scanners ?? []).map(s => s.escl?.base).filter((b): b is string => !!b);
}

/** Scanneur à présélectionner : celui choisi par l'administration s'il est dans la liste. */
export function pickDefaultScanner(list: Scanner[]): Scanner | undefined {
  const wanted = getSharedSettings()?.defaultScannerId;
  return list.find(s => s.id === wanted && s.status === 'online')
    ?? list.find(s => s.id === wanted)
    ?? list.find(s => s.status === 'online')
    ?? list[0];
}

const LOCAL_ROTATIONS_KEY = 'scanner_rotations_local';

/** Rotations réglées sur ce poste (gardées même si la publication vers le serveur échoue). */
export function getLocalRotations(): Record<string, ScannerRotation> {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_ROTATIONS_KEY) || '{}');
    if (!isObject(raw)) return {};
    return Object.fromEntries(Object.entries(raw).filter(([, v]) => isObject(v))
      .map(([id, v]) => [id, { vitre: quarter((v as Record<string, unknown>).vitre), bac: quarter((v as Record<string, unknown>).bac) }]));
  } catch { return {}; }
}

export function saveLocalRotations(rotations: Record<string, ScannerRotation>): void {
  localStorage.setItem(LOCAL_ROTATIONS_KEY, JSON.stringify(rotations));
}

/**
 * Rotation à appliquer pour ce scanneur et cette source : celle réglée sur ce poste dans
 * l'administration si elle existe, sinon celle publiée par l'administration pour tous les postes.
 */
export function sharedRotation(scannerId: string, source: 'vitre' | 'bac'): QuarterTurn {
  const local = getLocalRotations()[scannerId];
  if (local) return local[source] ?? 0;
  return getSharedSettings()?.scanners.find(s => s.id === scannerId)?.rotation?.[source] ?? 0;
}
