/**
 * Rotations d'un match (F-ROT-01 à 05). Le moteur de proposition, les temps de jeu et le contrôle des contraintes
 * sont calculés par le serveur ; le client n'applique que des modifications manuelles, aussitôt réanalysées.
 */
import { api } from '@/api/client';
import type { GameView } from '../games/gamesApi';

export type CombinationType = 'TOGETHER' | 'APART';
export interface Combination { type: CombinationType; players: string[] }
export interface PositionRule { position: string; min: number }

export interface Settings {
  starters: string[];
  benchByPosition: Record<string, string[]>;
  targetMinutes: Record<string, number>;
  tolerance: number;
  combinations: Combination[];
  positionRules: PositionRule[];
  maxStint: number | null;
}

export interface Issue { code: string; severity: 'ERROR' | 'WARNING'; message: string; players: string[]; minutes: number[] }

export type TargetStatus = 'NONE' | 'OK' | 'BELOW' | 'ABOVE';
export interface PlayerStat {
  playerId: string; plannedMinutes: number; benchMinutes: number; actualMinutes: number | null; targetMinutes: number | null;
  targetStatus: TargetStatus; longestStint: number; starter: boolean;
}
export interface Change { slot: number; period: number; minute: number; out: string[]; in: string[]; done: boolean | null }
export interface Analysis { players: PlayerStat[]; planned: Change[]; unplanned: Change[]; violations: Issue[]; playedSlots: number }

export interface FormatView { periods: number; periodMinutes: number; periodLabel: string; lineupSize: number; slots: number }
export interface RosterPlayer {
  id: string; firstName: string; lastName: string; jerseyNumber: number | null; label: string; positions: string[];
  mainPosition: string | null; available: boolean; unavailableReason: string | null;
}

/** Une minute du cinq effectif : null tant qu'elle n'est pas jouée. */
export type Lineup = string[];

export interface RotationView {
  gameId: string;
  game: GameView;
  format: FormatView;
  positions: { code: string; label: string }[];
  players: RosterPlayer[];
  settings: Settings;
  planned: Lineup[];
  actual: (Lineup | null)[];
  analysis: Analysis;
  version: number;
  saved: boolean;
  updatedAt: string | null;
  canEdit: boolean;
}

export interface Proposal { planned: Lineup[] | null; conflicts: Issue[]; targets: Record<string, number>; analysis: Analysis | null }

interface Draft { settings: Settings; planned: Lineup[]; actual: (Lineup | null)[] }

const json = (body: unknown): RequestInit => ({ body: JSON.stringify(body) });

export const rotationApi = {
  get: (gameId: string) => api<RotationView>(`/games/${gameId}/rotation`),
  save: (gameId: string, d: Draft, version: number) => api<RotationView>(`/games/${gameId}/rotation`, { method: 'PUT', ...json({ ...d, version }) }),
  propose: (gameId: string, settings: Settings) => api<Proposal>(`/games/${gameId}/rotation/proposal`, { method: 'POST', ...json({ settings }) }),
  analyze: (gameId: string, d: Draft) => api<Analysis>(`/games/${gameId}/rotation/analysis`, { method: 'POST', ...json(d) }),
};

// ------------------------------------------------------------------ Modifications manuelles (F-ROT-05)

/** Prochaine minute (après {@code from}) où le joueur change d'état, ou la fin du match. */
export function stateEnd(lineups: (Lineup | null)[], playerId: string, from: number): number {
  const on = lineups[from]?.includes(playerId) ?? false;
  let s = from;
  while (s + 1 < lineups.length && lineups[s + 1] != null && (lineups[s + 1]!.includes(playerId)) === on) s++;
  return s;
}

/**
 * Remplace {@code out} par {@code inId} de la minute {@code from} à {@code to} incluses, là où {@code out} est sur le
 * terrain et {@code inId} sur le banc. Les minutes non jouées (null) restent intactes.
 */
export function substitute<T extends Lineup | null>(lineups: T[], from: number, to: number, out: string, inId: string): { next: T[]; changed: number } {
  let changed = 0;
  const next = lineups.map((l, s) => {
    if (l == null || s < from || s > to || !l.includes(out) || l.includes(inId)) return l;
    changed++;
    return l.map((p) => (p === out ? inId : p)) as T;
  });
  return { next, changed };
}

/** Minutes jouées comme prévu : recopie le prévu dans le réalisé jusqu'à {@code upTo} incluse (minutes non saisies seulement). */
export function playAsPlanned(planned: Lineup[], actual: (Lineup | null)[], upTo: number): (Lineup | null)[] {
  return planned.map((l, s) => (s <= upTo ? actual[s] ?? [...l] : actual[s] ?? null));
}

/** Minute affichée : « Q2 · 3' » à partir du libellé de période du profil. */
export function slotLabel(f: FormatView, slot: number): string {
  return `${f.periodLabel.charAt(0).toUpperCase()}${Math.floor(slot / f.periodMinutes) + 1} · ${(slot % f.periodMinutes) + 1}'`;
}

/** Réalisé vide (aucune minute jouée) au bon format. */
export function emptyActual(f: FormatView): (Lineup | null)[] {
  return Array.from({ length: f.slots }, () => null);
}

export function normalizeActual(f: FormatView, actual: (Lineup | null)[]): (Lineup | null)[] {
  return actual.length === f.slots ? actual : emptyActual(f);
}

/** Réalisé à envoyer : vide si aucune minute n'est jouée. */
export function actualForSave(actual: (Lineup | null)[]): (Lineup | null)[] {
  return actual.some((l) => l != null) ? actual : [];
}
