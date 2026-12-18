import { getAuthToken, getBaseUrl } from './laravelApiService';
import { apiErrorMessage, readJson } from '../utils/apiError';
import { compatDirectUrl } from '../utils/dispatchServiceUrl';

export interface NumberingRule {
  id: string; name: string; scopeType: string; entityId: string | null;
  type: '*' | 'INTERNE' | 'EXTERNE'; sens: '*' | 'ENTRANT' | 'SORTANT';
  format: string; period: 'year' | 'month' | 'continuous'; width: number; start: number;
  splitType: boolean; splitSens: boolean;
}
export interface NumberingEntity { id: string; nom: string; type: string; code: string | null; parentId: string | null; actif: boolean }
export interface NumberingData {
  version: number | null;
  settings: { enabled: boolean; organisation: string; timezone: string; rules: NumberingRule[] };
  entities: NumberingEntity[];
  types?: Record<string, string>;
  /** Registre du compte connecté (son entité), appliqué par le serveur quand aucune entité n'est envoyée. */
  defaultEntityId?: string | null;
}
export async function numberingRequest<T>(path: string, body?: unknown, method = 'POST', signal?: AbortSignal): Promise<T> {
  const base = getBaseUrl();
  if (!base) throw new Error('API non configurée.');
  const verb = body === undefined ? 'GET' : method;
  const url = compatDirectUrl(base, `numbering/${path}`, verb, (import.meta as { env?: Record<string, string> }).env?.VITE_DISPATCH_URL) ?? `${base}/api/numbering/${path}`;
  const response = await fetch(url, {
    method: verb, signal,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${getAuthToken() || ''}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await readJson(response);
  if (!response.ok) throw new Error(apiErrorMessage(response.status, json, '\n'));
  return json.data as T;
}
