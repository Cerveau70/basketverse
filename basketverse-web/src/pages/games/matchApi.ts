/**
 * Statistiques de match (F-MAT-01 à 05). Le serveur calcule points, cumuls, pourcentages, contrôle du score et
 * objectifs ; le client affiche et envoie des événements. Les colonnes viennent du catalogue du sport.
 */
import { api } from '@/api/client';
import type { GameView } from './gamesApi';

export interface Scoring { code: string; label: string; shortLabel: string; points: number; fieldGoal: boolean }
export interface Counter { code: string; label: string; shortLabel: string; lowerIsBetter: boolean }
export interface Total { code: string; label: string; shortLabel: string; sum: string[] }
export interface Catalog {
  sport: string; version: number; scoring: Scoring[]; fieldGoal: { code: string; label: string; shortLabel: string } | null;
  counters: Counter[]; totals: Total[]; shotZones: unknown; benchmarks: { metric: string; label: string; good: number; poor: number }[];
}

export interface Line { playerId: string | null; minutes: number | null; values: Record<string, number>; pct: Record<string, number | null> }
export interface PlayerRef { id: string; label: string; firstName: string; lastName: string; jerseyNumber: number | null; available: boolean; unavailableReason: string | null }
export interface EventView { id: string; playerId: string | null; type: string; made: boolean | null; period: number | null; videoT: number | null; x: number | null; y: number | null }
export type Comparator = 'GTE' | 'LTE';
export interface Objective { label: string; metric: string; comparator: Comparator; target: number }
export interface ObjectiveResult { objective: Objective; actual: number | null; met: boolean | null }
export interface PlanView { offense: { id: string; name: string }[]; defense: { id: string; name: string }[]; objectives: ObjectiveResult[]; notes: string | null }
export type Outcome = 'WIN' | 'LOSS' | 'DRAW';

export interface MatchStats {
  gameId: string;
  game: GameView;
  played: boolean;
  result: { ourScore: number | null; theirScore: number | null; outcome: Outcome | null };
  computedPoints: number;
  scoreCheck: 'NO_SCORE' | 'NO_EVENTS' | 'MATCH' | 'MISMATCH';
  minutesSource: 'ROTATION' | 'MANUAL' | 'NONE';
  catalog: Catalog;
  roster: PlayerRef[];
  players: { player: PlayerRef; line: Line }[];
  team: Line;
  events: EventView[];
  plan: PlanView;
  video: { mediaId: string; title: string; durationMs: number | null } | null;
  canEdit: boolean;
  ownOnly: boolean;
}

export interface EventInput { playerId: string | null; type: string; made?: boolean | null; period?: number | null; videoT?: number | null; x?: number | null; y?: number | null }

export interface Assessment { metric: string; label: string; value: number; good: number; poor: number; level: 'STRENGTH' | 'AVERAGE' | 'WEAKNESS' }
export interface Shot { gameId: string; playerId: string | null; type: string; made: boolean; x: number; y: number }
export interface Season {
  catalog: Catalog | null;
  games: { gameId: string; date: string; opponent: string; home: boolean; ourScore: number | null; theirScore: number | null; outcome: Outcome | null; computedPoints: number | null; fgPct: number | null; events: number }[];
  record: { wins: number; losses: number; draws: number };
  gamesWithStats: number;
  team: Line | null;
  averages: Record<string, number>;
  assessment: Assessment[];
  players: { player: PlayerRef; games: number; totals: Line; averages: Record<string, number> }[];
  shots: Shot[];
  pointsFor: number | null;
  pointsAgainst: number | null;
  ownOnly: boolean;
}

const json = (body: unknown): RequestInit => ({ body: JSON.stringify(body) });

export const matchApi = {
  stats: (gameId: string) => api<MatchStats>(`/games/${gameId}/stats`),
  result: (gameId: string, ourScore: number | null, theirScore: number | null) => api<MatchStats>(`/games/${gameId}/result`, { method: 'PUT', ...json({ ourScore, theirScore }) }),
  minutes: (gameId: string, minutes: Record<string, number>) => api<MatchStats>(`/games/${gameId}/minutes`, { method: 'PUT', ...json({ minutes }) }),
  plan: (gameId: string, plan: { offense: string[]; defense: string[]; objectives: Objective[]; notes: string | null }) =>
    api<MatchStats>(`/games/${gameId}/plan`, { method: 'PUT', ...json(plan) }),
  video: (gameId: string, mediaId: string | null) => api<MatchStats>(`/games/${gameId}/video`, { method: 'PUT', ...json({ mediaId }) }),
  addEvent: (gameId: string, e: EventInput) => api<EventView>(`/games/${gameId}/events`, { method: 'POST', ...json(e) }),
  removeEvent: (eventId: string) => api<void>(`/game-events/${eventId}`, { method: 'DELETE' }),
  season: (teamId: string, playerId?: string) => api<Season>(`/teams/${teamId}/stats/season${playerId ? `?playerId=${playerId}` : ''}`),
};

// ------------------------------------------------------------------ Affichage

export const fr1 = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('fr-FR', { maximumFractionDigits: 1 }));
export const pct = (n: number | null | undefined) => (n == null ? '—' : `${n.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`);

/** Libellé d'un événement : « Tir à 3 points réussi », « Rebond défensif ». */
export function eventLabel(c: Catalog, type: string, made: boolean | null): string {
  const s = c.scoring.find((x) => x.code === type);
  if (s) return `${s.label} ${made ? 'réussi' : 'manqué'}`;
  return c.counters.find((x) => x.code === type)?.label ?? type;
}

/** Métriques proposées pour un objectif collectif : points, pourcentages, compteurs et totaux du catalogue. */
export function objectiveMetrics(c: Catalog): { code: string; label: string }[] {
  const out = [{ code: 'pts', label: 'Points marqués' }];
  for (const s of c.scoring) out.push({ code: `${s.code}_pct`, label: `Réussite ${s.label.toLowerCase()} (%)` });
  if (c.fieldGoal) out.push({ code: `${c.fieldGoal.code}_pct`, label: `Réussite ${c.fieldGoal.label.toLowerCase()} (%)` });
  for (const k of c.counters) out.push({ code: k.code, label: `${k.label}s` });
  for (const t of c.totals) out.push({ code: t.code, label: t.label });
  return out;
}

/** Valeur d'une métrique d'une ligne (pourcentage ou nombre). */
export function metricOf(line: Line | null | undefined, metric: string): number | null {
  if (!line) return null;
  return metric.endsWith('_pct') ? line.pct[metric] ?? null : line.values[metric] ?? null;
}

/** Dernier événement d'un type pour un joueur (pour le « − » de la saisie rapide). */
export function lastEvent(events: EventView[], playerId: string | null, type: string, made: boolean | null): EventView | undefined {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]!;
    if (e.playerId === playerId && e.type === type && (made === null || e.made === made)) return e;
  }
  return undefined;
}

export const OUTCOME_LABEL: Record<Outcome, string> = { WIN: 'Victoire', LOSS: 'Défaite', DRAW: 'Nul' };
