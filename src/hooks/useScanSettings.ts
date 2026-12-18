import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_SCAN_SETTINGS, type ScanSettings } from '../services/scannerService';
import { userSettingsService } from '../services/userSettingsService';
import { mergeScanSettings } from '../utils/scanSettings';
import { syncSharedSettings } from '../services/scannerSharedSettingsService';


/**
 * Réglages de numérisation de l'utilisateur, partagés avec Paramètres › Gestion des scanners :
 * chargés à l'ouverture de la page (après le paramétrage de l'administration), enregistrés à chaque modification.
 */
export function useScanSettings(): [ScanSettings, (next: Partial<ScanSettings>) => Promise<void>] {
  const [settings, setSettings] = useState<ScanSettings>(DEFAULT_SCAN_SETTINGS);
  const latest = useRef(settings);
  const touched = useRef(false);

  useEffect(() => {
    let active = true;
    // Paramétrage de l'administration (enregistré en base) récupéré d'abord : le formulaire
    // numérise avec les réglages publiés (vitre/bac, résolution…), pas avec d'anciens réglages locaux.
    syncSharedSettings()
      .catch(() => null)
      .then(() => userSettingsService.getSettings<Partial<ScanSettings>>('scan_settings', DEFAULT_SCAN_SETTINGS))
      .then(saved => {
        // Une modification faite pendant le chargement l'emporte sur les réglages enregistrés.
        if (!active || touched.current) return;
        latest.current = mergeScanSettings(DEFAULT_SCAN_SETTINGS, saved);
        setSettings(latest.current);
      })
      .catch(() => { /* réglages par défaut */ });
    return () => { active = false; };
  }, []);

  const update = useCallback(async (next: Partial<ScanSettings>) => {
    touched.current = true;
    latest.current = { ...latest.current, ...next };
    setSettings(latest.current);
    try {
      await userSettingsService.saveSettings('scan_settings', latest.current);
    } catch (error) {
      console.error('Erreur sauvegarde des réglages de numérisation :', error);
    }
  }, []);

  return [settings, update];
}
