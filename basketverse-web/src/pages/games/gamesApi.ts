/** Matchs et adversaires (base de F-MAT-01). */
import { api } from '@/api/client';

export interface OpponentView { id: string; name: string }

export interface GameView {
  id: string;
  opponent: OpponentView;
  date: string;
  startTime: string | null;
  place: string | null;
  home: boolean;
  competition: string | null;
  notes: string | null;
  version: number;
  past: boolean;
  hasRotation: boolean;
  editable: boolean;
}

export interface GameInput {
  opponentName: string;
  date: string;
  startTime?: string | null | undefined;
  place?: string | null | undefined;
  home: boolean;
  competition?: string | null | undefined;
  notes?: string | null | undefined;
  version?: number | undefined;
}

const json = (body: unknown): RequestInit => ({ body: JSON.stringify(body) });

export const gamesApi = {
  list: (teamId: string, scope: 'all' | 'upcoming' | 'past' = 'all') => api<GameView[]>(`/teams/${teamId}/games?scope=${scope}`),
  get: (id: string) => api<GameView>(`/games/${id}`),
  opponents: (teamId: string) => api<OpponentView[]>(`/teams/${teamId}/opponents`),
  create: (teamId: string, g: GameInput) => api<GameView>(`/teams/${teamId}/games`, { method: 'POST', ...json(g) }),
  update: (id: string, g: GameInput) => api<GameView>(`/games/${id}`, { method: 'PUT', ...json(g) }),
  remove: (id: string) => api<void>(`/games/${id}`, { method: 'DELETE' }),
};
