import { getAuthToken, getBaseUrl, apiFetch } from './laravelApiService';
import { apiErrorMessage, readJson } from '../utils/apiError';
import { compatDirectUrl, compatRequestUrl } from '../utils/dispatchServiceUrl';
import { Utilisateur } from '../types';
export type Channels = { app: boolean; email: boolean; sms: boolean; whatsapp: boolean };
export interface Profile extends Utilisateur {
  coverUrl?: string;
  firstName?: string; lastName?: string; jobTitle?: string; professionalPhone?: string; personalPhone?: string;
  bio?: string; address?: string; city?: string; country?: string; smsPhone?: string; smsVerified: boolean;
  emailVerified: boolean; twoFactorEnabled: boolean; notificationPreferences: Record<string, Channels>;
}
export interface Communications {
  mail: { provider?: 'smtp' | 'gmail'; googleClientId?: string; googleClientSecret?: string; googleRefreshToken?: string; hasGoogleClientSecret?: boolean; hasGoogleRefreshToken?: boolean; enabled: boolean; host: string; port: number; encryption: string; username: string; password: string; fromAddress: string; fromName: string; hasSecret?: boolean };
  sms: { mode: 'test' | 'live'; enabled: boolean; sid: string; token: string; from: string; hasSecret?: boolean };
  whatsapp: { enabled: boolean; provider: 'twilio' | 'meta'; from: string; contentSid: string; accessToken: string; phoneNumberId: string; apiVersion: string; templateName: string; language: string; hasSecret?: boolean };
}
export async function profileRequest<T>(path: string, body?: unknown, method = 'POST', signal?: AbortSignal): Promise<T> {
  const base = getBaseUrl();
  if (!base) throw new Error('API non configurée.');
  const multipart = body instanceof FormData;
  const init = {
    method: body === undefined ? 'GET' : method, signal,
    headers: { Accept: 'application/json', ...(!multipart ? { 'Content-Type': 'application/json' } : {}), Authorization: `Bearer ${getAuthToken() || ''}` },
    body: body === undefined ? undefined : multipart ? body : JSON.stringify(body),
  };
  const env = (import.meta as { env?: Record<string, string> }).env?.VITE_DISPATCH_URL;
  let response = await apiFetch(compatDirectUrl(base, path, init.method, env) ?? `${base}/api/${path}`, init);
  // Routes retirées de l'API de recette (9 déc.) : servies par le service compagnon.
  const compat = response.status === 404 && init.method === 'GET'
    ? compatRequestUrl(base, path, env) : null;
  if (compat) response = await apiFetch(compat, init);
  const json = await readJson(response);
  if (!response.ok) throw new Error(apiErrorMessage(response.status, json, '\n'));
  return (json.data ?? json) as T;
}
