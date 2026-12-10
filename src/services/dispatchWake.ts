import { getAuthToken, getBaseUrl } from './laravelApiService';
import { dispatchServiceUrl } from '../utils/dispatchServiceUrl';

/**
 * Réveil du service d'envoi (e-mail, WhatsApp, SMS).
 * L'API de recette ne déclenche plus l'envoi depuis le 9 décembre 2026 : un
 * service séparé vide la file, et l'application le réveille (toutes les
 * 2 minutes quand quelqu'un est connecté, et après chaque relance).
 */
let inFlight: Promise<void> | null = null;
let last = 0;

export function wakeDispatch(minGapMs = 20_000): Promise<void> {
  const url = dispatchServiceUrl(getBaseUrl(), (import.meta as { env?: Record<string, string> }).env?.VITE_DISPATCH_URL);
  const token = getAuthToken();
  if (!url || !token || inFlight || Date.now() - last < minGapMs) return inFlight ?? Promise.resolve();
  last = Date.now();
  inFlight = fetch(`${url}/api/wake`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, keepalive: true })
    .then(() => undefined, () => undefined)
    .finally(() => { inFlight = null; });
  return inFlight;
}
