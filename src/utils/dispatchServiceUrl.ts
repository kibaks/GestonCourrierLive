/** Adresse du service d'envoi séparé : recette uniquement, sauf configuration explicite. */
export function dispatchServiceUrl(apiBase: string, configured?: string): string | null {
  if (configured) return configured.replace(/\/+$/, '');
  return /armp-courrier-recette-api\.vercel\.app/.test(apiBase) ? 'https://armp-courrier-recette-dispatch.vercel.app' : null;
}

const COMPAT_ROUTE = /^courriers\/[A-Za-z0-9-]{1,64}\/(?:orientation-options|circuit)(?:\?.*)?$/;
/** Adresse de repli pour une route retirée de l'API de recette, sinon null. */
export function compatRequestUrl(apiBase: string, path: string, configured?: string): string | null {
  const service = COMPAT_ROUTE.test(path) ? dispatchServiceUrl(apiBase, configured) : null;
  return service ? `${service}/api/${path}` : null;
}
