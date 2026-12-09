import { getAuthToken, getBaseUrl } from './laravelApiService';
import { parseTask, PerfTask } from '../utils/performanceCalc';

export * from '../utils/performanceCalc';

/** Récupère toutes les tâches du circuit visibles par l'utilisateur connecté (lecture seule). */
export async function fetchTasks(signal?: AbortSignal): Promise<PerfTask[]> {
  const base = getBaseUrl();
  if (!base) throw new Error("Le suivi de la performance nécessite l'API.");
  const res = await fetch(`${base}/api/workflow-etapes`, {
    signal,
    headers: { Accept: 'application/json', Authorization: `Bearer ${getAuthToken() || ''}` },
  });
  if (!res.ok) throw new Error('Les tâches assignées sont indisponibles. Réessayez.');
  const json = await res.json();
  const list: unknown[] = Array.isArray(json?.data) ? json.data : Array.isArray(json) ? json : [];
  const now = Date.now();
  // Une tâche mal formée est ignorée au lieu de rendre tout le suivi indisponible.
  const tasks: PerfTask[] = [];
  for (const r of list) {
    if (!r || typeof r !== 'object') continue;
    try {
      const t = parseTask(r as Record<string, unknown>, now);
      if (t) tasks.push(t);
    } catch (e) {
      console.warn('[Performance] tâche ignorée :', e);
    }
  }
  return tasks;
}

