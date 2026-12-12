/**
 * Actions de jeu repérées sur la vidéo. Elles sont enregistrées comme des marqueurs (libellé, instant, couleur) :
 * « Tir à 3 points réussi · Curry ». Le libellé suffit à retrouver l'action, son résultat et le joueur.
 */
import type { Marker } from './videoApi';

export type Side = 'attack' | 'defense';
export interface GameTag { code: string; label: string; short: string; side: Side; key: string; shot?: true; color: string }

const BLUE = '#5b9bff';
const RED = '#f0445c';
/** Couleurs du résultat d'un tir */
export const MADE = '#22c55e';
export const MISSED = '#f59e0b';

export const TAGS: GameTag[] = [
  { code: 'three', label: 'Tir à 3 points', short: '3 points', side: 'attack', key: 't', shot: true, color: BLUE },
  { code: 'mid', label: 'Tir à 2 points', short: '2 points', side: 'attack', key: 'd', shot: true, color: BLUE },
  { code: 'rim', label: 'Tir au cercle', short: 'Au cercle', side: 'attack', key: 'l', shot: true, color: BLUE },
  { code: 'ft', label: 'Lancer franc', short: 'Lancer franc', side: 'attack', key: 'f', shot: true, color: BLUE },
  { code: 'ast', label: 'Passe décisive', short: 'Passe D.', side: 'attack', key: 'p', color: BLUE },
  { code: 'pnr', label: 'Pick and roll', short: 'Pick and roll', side: 'attack', key: 'e', color: BLUE },
  { code: 'oreb', label: 'Rebond offensif', short: 'Rebond off.', side: 'attack', key: 'o', color: BLUE },
  { code: 'break', label: 'Contre-attaque', short: 'Contre-attaque', side: 'attack', key: 'a', color: BLUE },
  { code: 'tov', label: 'Perte de balle', short: 'Perte de balle', side: 'attack', key: 'b', color: BLUE },
  { code: 'dreb', label: 'Rebond défensif', short: 'Rebond déf.', side: 'defense', key: 'r', color: RED },
  { code: 'stl', label: 'Interception', short: 'Interception', side: 'defense', key: 'i', color: RED },
  { code: 'blk', label: 'Contre', short: 'Contre', side: 'defense', key: 'c', color: RED },
  { code: 'help', label: 'Aide défensive', short: 'Aide déf.', side: 'defense', key: 'h', color: RED },
  { code: 'foul', label: 'Faute', short: 'Faute', side: 'defense', key: 'g', color: RED },
];
/** Du plus long au plus court : « Contre-attaque » avant « Contre ». */
const BY_LENGTH = [...TAGS].sort((a, b) => b.label.length - a.label.length);

export interface GameEvent { index: number; t: number; label: string; color: string; tag: GameTag | null; made: boolean | null; player: string | null }

const LIMIT = 60;

export function tagLabel(tag: GameTag, made: boolean | null, player: string | null): string {
  const base = `${tag.label}${tag.shot && made !== null ? (made ? ' réussi' : ' raté') : ''}`;
  return (player ? `${base} · ${player}` : base).slice(0, LIMIT);
}

export const tagColor = (tag: GameTag, made: boolean | null) => (tag.shot && made !== null ? (made ? MADE : MISSED) : tag.color);

export function parseMarker(m: Marker, index: number): GameEvent {
  const [head = '', ...rest] = m.label.split(' · ');
  const tag = BY_LENGTH.find((x) => head === x.label || (x.shot && (head === `${x.label} réussi` || head === `${x.label} raté`))) ?? null;
  return {
    index, t: m.t, label: m.label, color: m.color ?? tag?.color ?? '#facc15', tag,
    made: tag?.shot ? (head.endsWith(' réussi') ? true : head.endsWith(' raté') ? false : null) : null,
    player: tag && rest.length > 0 ? rest.join(' · ') : null,
  };
}

export interface TagSummary { points: number; made: number; attempts: number; rebounds: number; assists: number; turnovers: number; stops: number }

export function summarize(events: readonly GameEvent[]): TagSummary {
  const n = (...codes: string[]) => events.filter((e) => e.tag && codes.includes(e.tag.code)).length;
  const value: Record<string, number> = { three: 3, mid: 2, rim: 2, ft: 1 };
  const field = events.filter((e) => e.tag?.shot && e.tag.code !== 'ft' && e.made !== null);
  return {
    points: events.reduce((s, e) => s + (e.made && e.tag ? value[e.tag.code] ?? 0 : 0), 0),
    made: field.filter((e) => e.made).length, attempts: field.length,
    rebounds: n('oreb', 'dreb'), assists: n('ast'), turnovers: n('tov'), stops: n('stl', 'blk'),
  };
}

/** Séquences à enchaîner : quelques secondes avant et après chaque action, sans revoir deux fois les mêmes images. */
export function clipsOf(events: readonly GameEvent[], duration: number, before = 5, after = 3): { from: number; to: number; index: number }[] {
  const out: { from: number; to: number; index: number }[] = [];
  for (const e of [...events].sort((a, b) => a.t - b.t)) {
    const from = Math.max(0, e.t - before);
    const to = duration > 0 ? Math.min(duration, e.t + after) : e.t + after;
    const last = out.at(-1);
    if (last && from <= last.to) last.to = Math.max(last.to, to);
    else if (to > from) out.push({ from, to, index: e.index });
  }
  return out;
}
