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

// ------------------------------------------------------------------ Lecture du plan (terrain et relais)

/** Relais d'un joueur : minutes consécutives sur le terrain, `start` et `end` inclus. */
export interface Stint { start: number; end: number; length: number }

export function stintsOf(lineups: (Lineup | null | undefined)[], playerId: string): Stint[] {
  const out: Stint[] = [];
  lineups.forEach((l, s) => {
    if (!l?.includes(playerId)) return;
    const last = out.at(-1);
    if (last && last.end === s - 1) {
      last.end = s;
      last.length++;
    } else out.push({ start: s, end: s, length: 1 });
  });
  return out;
}

/**
 * Place le cinq sur les postes du profil : le poste principal d'abord, puis un poste secondaire ; hors poste en dernier
 * recours. Renvoie un identifiant par poste (null si le cinq est incomplet).
 */
export function assignPositions(lineup: Lineup, players: RosterPlayer[], codes: string[]): (string | null)[] {
  const ids = lineup.slice(0, codes.length);
  const cost = (id: string, code: string) => {
    const p = players.find((x) => x.id === id);
    if (!p) return 6;
    if ((p.mainPosition ?? p.positions[0]) === code) return 0;
    if (p.positions.includes(code)) return 1;
    // Hors poste : le poste voisin coûte moins cher que le poste opposé
    const own = codes.indexOf(p.mainPosition ?? p.positions[0] ?? '');
    return own < 0 ? 4 : 2 + Math.abs(own - codes.indexOf(code));
  };
  let best: (string | null)[] = codes.map((_, i) => ids[i] ?? null);
  let bestCost = Infinity;
  const walk = (i: number, left: string[], acc: (string | null)[], c: number) => {
    if (c >= bestCost) return;
    if (i === codes.length) {
      best = acc;
      bestCost = c;
      return;
    }
    left.forEach((id, k) => walk(i + 1, left.filter((_, j) => j !== k), [...acc, id], c + cost(id, codes[i]!)));
    if (left.length < codes.length - i) walk(i + 1, left, [...acc, null], c);
  };
  walk(0, ids, [], 0);
  return best;
}

/**
 * Temps de jeu visés d'après la saison : les `depth` joueurs disponibles les plus utilisés, ramenés à la durée du match
 * (par exemple 200 minutes à cinq sur 40). Les autres restent en réserve, à 0 minute.
 */
export function seasonTargets(players: RosterPlayer[], average: (id: string) => number, f: FormatView, depth = 10): Record<string, number> {
  const ranked = players.filter((p) => p.available).map((p) => ({ id: p.id, min: average(p.id) })).filter((p) => p.min > 0)
    .sort((a, b) => b.min - a.min).slice(0, depth);
  const total = f.slots * f.lineupSize;
  const cap = Math.round(f.slots * 0.9);
  if (ranked.length < f.lineupSize || ranked.length * cap < total) return {};
  const sum = ranked.reduce((s, p) => s + p.min, 0);
  const out: Record<string, number> = {};
  for (const p of players) if (p.available) out[p.id] = 0;
  for (const p of ranked) out[p.id] = Math.min(cap, Math.round((p.min * total) / sum));
  // Arrondis et plafond : le reste va aux joueurs les plus utilisés
  let rest = total - ranked.reduce((s, p) => s + out[p.id]!, 0);
  for (let i = 0; rest !== 0; i = (i + 1) % ranked.length) {
    const id = ranked[i]!.id;
    const step = Math.sign(rest);
    if (step < 0 || out[id]! < cap) {
      out[id]! += step;
      rest -= step;
    }
  }
  return out;
}
