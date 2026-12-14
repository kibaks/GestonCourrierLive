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

/** En recette, l'orientation passe directement par le service compagnon : l'API du 9 déc. n'a plus sa logique. */
// Numérotation (réglages, options, aperçu des numéros) : absente de l'API du 9 déc.
const COMPAT_DIRECT = /^(?:numbering\/(?:settings|options|preview)|organisation\/progress|folders(?:\/[A-Za-z0-9-]{1,64})?|folder-map)$/;
export function compatDirectUrl(apiBase: string, path: string, method: string, configured?: string): string | null {
  // Enregistrement de la messagerie : la lecture existe sur l'API du 9 déc., pas l'enregistrement.
  // Ajout de pièces jointes : l'API du 9 déc. n'a plus que la lecture des fichiers.
  // Pièces jointes : l'API du 9 déc. ne sait plus ni les recevoir ni les lister ; lecture et
  // téléchargement passent aussi par le service compagnon.
  // Types d'entités : lecture seule (l'API du 9 déc. renvoie une liste vide).
  const entityTypes = method === 'GET' && /^entite-types(?:\/labels)?$/.test(path);
  const attach = (method === 'POST' || method === 'GET') && /^courriers\/[A-Za-z0-9-]{1,64}\/fichiers$/.test(path)
    || method === 'GET' && /^fichiers\/[A-Za-z0-9-]{1,64}\/download$/.test(path);
  const direct = (path === 'assignations' && method === 'POST') || (path === 'communications' && method === 'PUT') || (path === 'profile' && method === 'PUT') || attach || entityTypes || COMPAT_DIRECT.test(path);
  const service = direct ? dispatchServiceUrl(apiBase, configured) : null;
  return service ? `${service}/api/${path}` : null;
}
