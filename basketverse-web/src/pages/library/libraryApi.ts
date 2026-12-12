/** Appels de l'API de la bibliothèque des systèmes (F-SYS-01 à 05). Filtres, favoris et historique calculés par le serveur. */
import { api } from '@/api/client';
import type { CourtMode, TacticCategory } from '../tactics/tacticsApi';

export type LibrarySort = 'name' | 'popular' | 'recent';

export interface LibraryItem {
  id: string;
  name: string;
  category: TacticCategory;
  family: string | null;
  courtMode: CourtMode;
  objective: string | null;
  stepCount: number;
  totalDurationMs: number;
  favorite: boolean;
  useCount: number;
  lastUsedAt: string | null;
  /** Copies déjà faites dans l'équipe */
  copies: number;
}

export interface HistoryItem {
  systemId: string;
  name: string;
  category: TacticCategory;
  family: string | null;
  action: 'VIEW' | 'DUPLICATE';
  usedAt: string;
}

export interface LibraryQuery {
  q?: string | undefined;
  category?: TacticCategory | undefined;
  family?: string | undefined;
  favoritesOnly?: boolean | undefined;
  sort?: LibrarySort | undefined;
}

export function libraryQuery(p: LibraryQuery): string {
  const s = new URLSearchParams();
  if (p.q) s.set('q', p.q);
  if (p.category) s.set('category', p.category);
  if (p.family) s.set('family', p.family);
  if (p.favoritesOnly) s.set('favoritesOnly', 'true');
  if (p.sort && p.sort !== 'name') s.set('sort', p.sort);
  const str = s.toString();
  return str ? `?${str}` : '';
}

export const libraryApi = {
  list: (teamId: string, p: LibraryQuery) => api<LibraryItem[]>(`/teams/${teamId}/library${libraryQuery(p)}`),
  favorite: (id: string) => api<void>(`/library/${id}/favorite`, { method: 'PUT' }),
  unfavorite: (id: string) => api<void>(`/library/${id}/favorite`, { method: 'DELETE' }),
  viewed: (id: string, teamId: string) => api<void>(`/library/${id}/views`, { method: 'POST', body: JSON.stringify({ teamId }) }),
  history: () => api<HistoryItem[]>('/library/history'),
};
