/** Adresse du service d'envoi séparé : recette uniquement, sauf configuration explicite. */
export function dispatchServiceUrl(apiBase: string, configured?: string): string | null {
  if (configured) return configured.replace(/\/+$/, '');
  return /armp-courrier-recette-api\.vercel\.app/.test(apiBase) ? 'https://armp-courrier-recette-dispatch.vercel.app' : null;
}
