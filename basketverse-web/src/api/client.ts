import type { Problem, TokenResponse } from './types';

/**
 * Client HTTP de l'API. Le jeton d'accès reste en mémoire (jamais dans le stockage du navigateur) ;
 * le jeton de rafraîchissement est un cookie HttpOnly que JavaScript ne peut pas lire.
 * Sur 401, une seule tentative de rafraîchissement est faite puis la requête est rejouée.
 */
const BASE = '/api/v1';
const CSRF_HEADER = { 'X-Requested-With': 'basketverse' } as const;

export class ApiError extends Error {
  constructor(readonly problem: Problem) {
    super(problem.detail ?? problem.code);
    this.name = 'ApiError';
  }
  get code(): string {
    return this.problem.code;
  }
  get status(): number {
    return this.problem.status;
  }
}

let accessToken: string | null = null;
let refreshing: Promise<TokenResponse | null> | null = null;
let onSessionLost: () => void = () => undefined;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function onSessionExpired(handler: () => void): void {
  onSessionLost = handler;
}

async function toError(res: Response): Promise<ApiError> {
  try {
    const body = (await res.json()) as Partial<Problem>;
    return new ApiError({ status: res.status, code: body.code ?? `HTTP_${res.status}`, ...body } as Problem);
  } catch {
    const code = res.status === 0 || res.status >= 502 ? 'BACKEND_UNREACHABLE' : `HTTP_${res.status}`;
    return new ApiError({ status: res.status, code, detail: res.statusText });
  }
}

/** Échange le cookie de rafraîchissement contre un nouveau jeton (appels concurrents mutualisés). */
export function refreshSession(): Promise<TokenResponse | null> {
  refreshing ??= fetch(`${BASE}/auth/refresh`, { method: 'POST', credentials: 'same-origin', headers: CSRF_HEADER })
    .then(async (res) => {
      if (!res.ok) return null;
      const t = (await res.json()) as TokenResponse;
      accessToken = t.accessToken;
      return t;
    })
    .catch(() => null)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

/** Issue d'une écriture (POST, PUT, PATCH, DELETE) : alimente les retours sonores (F-IMM-04). */
export type MutationListener = (ok: boolean, path: string) => void;
const mutationListeners = new Set<MutationListener>();
export function onMutation(l: MutationListener): () => void {
  mutationListeners.add(l);
  return () => mutationListeners.delete(l);
}
/** Requêtes techniques (calculs, session, canal temps réel) : jamais de retour sonore. */
const SILENT = /^\/(auth|realtime|me)\b|\/(analysis|proposal)$/;
function notifyMutation(init: RequestInit, path: string, ok: boolean): void {
  const m = (init.method ?? 'GET').toUpperCase();
  if (m === 'GET' || m === 'HEAD' || SILENT.test(path)) return;
  mutationListeners.forEach((l) => l(ok, path));
}

export async function api<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
  const headers = new Headers(init.headers);
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, { ...init, headers, credentials: 'same-origin' });
  } catch {
    throw new ApiError({ status: 0, code: 'BACKEND_UNREACHABLE', detail: 'Serveur injoignable' });
  }
  if (res.status === 401 && retry && !path.startsWith('/auth/')) {
    const renewed = await refreshSession();
    if (renewed) return api<T>(path, init, false);
    accessToken = null;
    onSessionLost();
  }
  if (!res.ok) {
    if (res.status !== 401) notifyMutation(init, path, false);
    throw await toError(res);
  }
  notifyMutation(init, path, true);
  if (res.status === 204) return undefined as T;
  // Fichier demandé (photo, paquet ZIP…) : renvoyé sous forme de Blob
  const accept = init.headers ? new Headers(init.headers).get('Accept') : null;
  if (accept && !accept.includes('json')) return (await res.blob()) as T;
  return (await res.json()) as T;
}

/**
 * Envoi d'un fichier volumineux (vidéo) avec suivi de progression. XMLHttpRequest plutôt que fetch :
 * seul lui donne l'avancement de l'envoi. Le corps part en flux depuis le Blob, sans copie en mémoire.
 */
export function apiUpload<T>(path: string, body: Blob, contentType: string, onProgress: (fraction: number) => void,
  signal?: AbortSignal, retry = true): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${BASE}${path}`);
    if (accessToken) xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
    xhr.setRequestHeader('Content-Type', contentType);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      void (async () => {
        if (xhr.status === 401 && retry && (await refreshSession())) {
          try {
            resolve(await apiUpload<T>(path, body, contentType, onProgress, signal, false));
          } catch (e) {
            reject(e);
          }
          return;
        }
        let parsed: unknown = null;
        try {
          parsed = xhr.responseText ? JSON.parse(xhr.responseText) : null;
        } catch { /* corps non JSON */ }
        if (xhr.status >= 200 && xhr.status < 300) resolve(parsed as T);
        else {
          const p = (parsed ?? {}) as Partial<Problem>;
          reject(new ApiError({ status: xhr.status, code: p.code ?? (xhr.status >= 502 ? 'BACKEND_UNREACHABLE' : `HTTP_${xhr.status}`), ...p } as Problem));
        }
      })();
    };
    xhr.onerror = () => reject(new ApiError({ status: 0, code: 'BACKEND_UNREACHABLE', detail: 'Serveur injoignable' }));
    xhr.onabort = () => reject(new ApiError({ status: 0, code: 'CANCELLED', detail: 'Envoi annulé' }));
    signal?.addEventListener('abort', () => xhr.abort(), { once: true });
    xhr.send(body);
  });
}

/** Fichier protégé (photo…) : même authentification que l'API, renvoyé sous forme de Blob. */
export function apiBlob(path: string): Promise<Blob> {
  return api<Blob>(path, { headers: { Accept: 'image/*' } });
}

export async function login(email: string, password: string): Promise<TokenResponse> {
  const t = await api<TokenResponse>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }, false);
  accessToken = t.accessToken;
  return t;
}

export async function logout(): Promise<void> {
  try {
    await fetch(`${BASE}/auth/logout`, { method: 'POST', credentials: 'same-origin', headers: CSRF_HEADER });
  } finally {
    accessToken = null;
  }
}

/** Messages en français pour les codes d'erreur de l'API. */
export function describeError(e: unknown): string {
  if (!(e instanceof ApiError)) return 'Une erreur inattendue est survenue.';
  switch (e.code) {
    case 'INVALID_CREDENTIALS': return 'E-mail ou mot de passe incorrect.';
    case 'TOO_MANY_ATTEMPTS': return 'Trop de tentatives. Réessayez dans une minute.';
    case 'VALIDATION_ERROR': return 'Vérifiez les champs saisis.';
    case 'BACKEND_UNREACHABLE': return 'Le serveur BASKETVERSE est injoignable. Est-il démarré ?';
    case 'ACCESS_DENIED': return 'Vous n\'avez pas accès à cette ressource.';
    default: return e.problem.detail ?? 'Une erreur est survenue.';
  }
}
