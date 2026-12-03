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
  if (!res.ok) throw await toError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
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
