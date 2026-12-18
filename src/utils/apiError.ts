/** Message affiché quand le serveur ne propose pas encore une route appelée par l'application. */
export const FEATURE_UNAVAILABLE = 'Cette fonction n’est pas encore disponible sur le serveur.';

/** Lit le corps JSON d'une réponse sans planter si le serveur renvoie autre chose (page HTML, vide…). */
export async function readJson(response: Response): Promise<Record<string, unknown>> {
  try { return await response.json(); } catch { return {}; }
}

/** Traduit une réponse d'erreur de l'API en message lisible pour l'utilisateur. */
export function apiErrorMessage(status: number, json: Record<string, unknown>, separator = ' '): string {
  const message = typeof json.message === 'string' ? json.message : '';
  if (status === 404 && (!message || /route introuvable|not found/i.test(message))) return FEATURE_UNAVAILABLE;
  if (json.errors && typeof json.errors === 'object') return Object.values(json.errors as Record<string, unknown>).flat().join(separator);
  if (status >= 500) return 'Le serveur a rencontré une erreur. Réessayez dans un instant.';
  return message || 'Opération impossible.';
}
