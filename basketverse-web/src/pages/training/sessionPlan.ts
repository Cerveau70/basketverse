/**
 * Lecture d'entraîneur d'une séance : intensité par phase, charge estimée, rapport aux matchs de la semaine.
 * Les durées viennent du serveur ; l'intensité est un repère de planification, pas une mesure.
 */
import type { TacticStep } from '@/engine/tactic/model';

export type PhaseKind = 'prepare' | 'skill' | 'offense' | 'defense' | 'game' | 'recover';
interface PhaseMeta { intensity: number; kind: PhaseKind }

/** Intensité type, de 0 à 1 (échauffement progressif, pic en situation de match, retour au calme). */
const PHASES: Record<string, PhaseMeta> = {
  warmup: { intensity: 0.4, kind: 'prepare' },
  physical_prep: { intensity: 0.8, kind: 'prepare' },
  individual_technique: { intensity: 0.6, kind: 'skill' },
  team_tactics: { intensity: 0.65, kind: 'skill' },
  offensive_drills: { intensity: 0.75, kind: 'offense' },
  defensive_drills: { intensity: 0.85, kind: 'defense' },
  game_situations: { intensity: 0.95, kind: 'game' },
  cooldown: { intensity: 0.2, kind: 'recover' },
};
export const phaseMeta = (code: string): PhaseMeta => PHASES[code] ?? { intensity: 0.6, kind: 'skill' };

export const KIND_STYLE: Record<PhaseKind, { label: string; color: string }> = {
  prepare: { label: 'Préparation', color: '#5b9bff' },
  skill: { label: 'Technique et tactique', color: '#17408b' },
  offense: { label: 'Attaque', color: '#2f6fd6' },
  defense: { label: 'Défense', color: '#c9082a' },
  game: { label: 'Situation de match', color: '#8e0620' },
  recover: { label: 'Récupération', color: '#6f86ab' },
};

interface Phase { phaseCode: string; minutes: number }

/** Charge d'une séance : minutes pondérées par l'intensité de chaque phase. */
export const sessionLoad = (phases: readonly Phase[]): number => Math.round(phases.reduce((s, p) => s + p.minutes * phaseMeta(p.phaseCode).intensity, 0));

export type LoadLevel = 'light' | 'medium' | 'high';
export const LOAD_LABEL: Record<LoadLevel, string> = { light: 'Charge légère', medium: 'Charge modérée', high: 'Charge élevée' };
export const loadLevel = (load: number): LoadLevel => (load < 35 ? 'light' : load < 65 ? 'medium' : 'high');

const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);

/** Conseil selon la place de la séance par rapport au match : fraîcheur la veille, récupération le lendemain. */
export function matchAdvice(date: string, load: number, games: readonly { date: string }[]): { label: string; warn: boolean } | null {
  const level = loadLevel(load);
  if (games.some((g) => g.date === date)) return { label: level === 'light' ? 'Jour de match : mise en route' : 'Jour de match : alléger la séance', warn: level !== 'light' };
  if (games.some((g) => dayDiff(date, g.date) === 1)) return { label: level === 'high' ? 'Veille de match : charge trop élevée' : 'Veille de match : garder de la fraîcheur', warn: level === 'high' };
  if (games.some((g) => dayDiff(g.date, date) === 1)) return { label: level === 'high' ? 'Lendemain de match : prévoir de la récupération' : 'Lendemain de match : récupération', warn: level === 'high' };
  return null;
}

/** Étapes manquantes dans une séance équilibrée. */
export function sessionGaps(phases: readonly Phase[]): string[] {
  const active = phases.filter((p) => p.minutes > 0);
  if (active.length === 0) return [];
  const codes = active.map((p) => p.phaseCode);
  const out: string[] = [];
  if (!codes.includes('warmup')) out.push('Aucun échauffement');
  if (!codes.includes('cooldown')) out.push('Aucun retour au calme');
  if (active.reduce((s, p) => s + p.minutes, 0) >= 60 && !codes.includes('game_situations')) out.push('Aucune situation de match');
  return out;
}

// ------------------------------------------------------------------ Schémas types des exercices

type Spot = [number, number];
const HOOP: Spot = [0.94, 0.5];
const P = (id: string, [x, y]: Spot, label: string) => ({ id, type: 'PLAYER' as const, x, y, label });
const O = (id: string, [x, y]: Spot, label = 'X') => ({ id, type: 'OPPONENT' as const, x, y, label });
const C = (id: string, [x, y]: Spot) => ({ id, type: 'CONE' as const, x, y });
const B = ([x, y]: Spot, holderId?: string) => ({ id: 'b', type: 'BALL' as const, x: x - 0.012, y: y + 0.03, ...(holderId ? { holderId } : {}) });
type Els = TacticStep['elements'];
const step = (durationMs: number, elements: Els, drawings: TacticStep['drawings'] = []): TacticStep => ({ durationMs, elements, drawings });

function shootingOffScreen(): TacticStep[] {
  const [corner, wing, top, big]: Spot[] = [[0.93, 0.1], [0.76, 0.16], [0.66, 0.52], [0.85, 0.2]] as [Spot, Spot, Spot, Spot];
  return [
    step(1800, [P('1', top, '1'), P('2', corner, '2'), P('5', big, '5'), O('x', [0.9, 0.2]), B(top, '1')],
      [{ id: 'r', type: 'RUN', elementId: '2', points: [...corner, 0.82, 0.06, ...wing] }, { id: 'p', type: 'PASS', elementId: 'b', points: [...top, 0.71, 0.33, ...wing] }]),
    step(1300, [P('1', top, '1'), P('2', wing, '2'), P('5', big, '5'), O('x', [0.86, 0.12]), B(wing, '2')],
      [{ id: 's', type: 'PASS', elementId: 'b', points: [...wing, ...HOOP] }]),
  ];
}
function freeThrows(): TacticStep[] {
  const line: Spot = [0.785, 0.5];
  const lane = [P('2', [0.9, 0.3], '2'), P('3', [0.9, 0.7], '3'), P('4', [0.85, 0.3], '4')];
  return [step(900, [P('1', line, '1'), ...lane, B(line, '1')]), step(1200, [P('1', line, '1'), ...lane, B(line, '1')], [{ id: 's', type: 'PASS', elementId: 'b', points: [...line, ...HOOP] }])];
}
function layups(): TacticStep[] {
  const [a, b]: Spot[] = [[0.64, 0.86], [0.64, 0.14]] as [Spot, Spot];
  const end: Spot = [0.915, 0.57];
  return [step(2400, [P('1', a, '1'), P('2', b, '2'), C('c1', [0.75, 0.7]), C('c2', [0.82, 0.74]), B(a, '1')],
    [{ id: 'd', type: 'DRIBBLE', elementId: '1', points: [...a, 0.75, 0.79, 0.8, 0.64, ...end] }, { id: 'r', type: 'RUN', elementId: '2', points: [...b, 0.8, 0.2, 0.9, 0.36] }]),
  step(700, [P('1', end, '1'), P('2', [0.9, 0.36], '2'), C('c1', [0.75, 0.7]), C('c2', [0.82, 0.74]), B(end, '1')], [{ id: 's', type: 'PASS', elementId: 'b', points: [...end, ...HOOP] }])];
}
function slalom(): TacticStep[] {
  const cones = [0.58, 0.66, 0.74, 0.82].map((x, i) => C(`c${i}`, [x, 0.3]));
  const cones2 = [0.58, 0.66, 0.74, 0.82].map((x, i) => C(`k${i}`, [x, 0.7]));
  const weave = (y: number) => [0.52, y, 0.58, y - 0.07, 0.66, y + 0.07, 0.74, y - 0.07, 0.82, y + 0.07, 0.88, y];
  return [step(3000, [P('1', [0.52, 0.3], '1'), P('2', [0.52, 0.7], '2'), ...cones, ...cones2, B([0.52, 0.3], '1')],
    [{ id: 'd', type: 'DRIBBLE', elementId: '1', points: weave(0.3) }, { id: 'e', type: 'RUN', elementId: '2', points: weave(0.7) }])];
}
function triangle(): TacticStep[] {
  const spots: Spot[] = [[0.65, 0.5], [0.8, 0.18], [0.8, 0.82]];
  const all = (ball: number) => [...spots.map((s, i) => P(String(i + 1), s, String(i + 1))), O('x', [0.75, 0.5]), B(spots[ball]!, String(ball + 1))];
  return [0, 1, 2].map((i) => step(1000, all(i), [{ id: `p${i}`, type: 'PASS', elementId: 'b', points: [...spots[i]!, ...spots[(i + 1) % 3]!] }]));
}
function oneOnOne(): TacticStep[] {
  const a: Spot = [0.66, 0.3];
  return [step(2600, [O('a', a, '1'), P('d', [0.72, 0.35], 'D'), B(a, 'a')],
    [{ id: 'd', type: 'DRIBBLE', elementId: 'a', points: [...a, 0.74, 0.16, 0.82, 0.3, 0.86, 0.4] }, { id: 'r', type: 'MOVE', elementId: 'd', points: [0.72, 0.35, 0.79, 0.24, 0.87, 0.36, 0.91, 0.45] }])];
}
function boxOut(): TacticStep[] {
  const pairs: [Spot, Spot][] = [[[0.8, 0.28], [0.86, 0.34]], [[0.77, 0.5], [0.84, 0.5]], [[0.8, 0.72], [0.86, 0.66]]];
  const shooter: Spot = [0.66, 0.86];
  const els: Els = [...pairs.flatMap(([o, d], i) => [O(`x${i}`, o), P(String(i + 1), d, String(i + 1))]), P('C', shooter, 'C'), B(shooter, 'C')];
  return [step(2000, els, [{ id: 's', type: 'PASS', elementId: 'b', points: [...shooter, ...HOOP] }, ...pairs.map(([, d], i) => ({ id: `m${i}`, type: 'MOVE' as const, elementId: String(i + 1), points: [...d, d[0] - 0.025, 0.5 + (d[1] - 0.5) * 1.15] }))])];
}
function shuttles(): TacticStep[] {
  const lanes = [0.14, 0.38, 0.62, 0.86];
  const out = lanes.map((y, i) => P(String(i + 1), [0.53, y], String(i + 1)));
  const back = lanes.map((y, i) => P(String(i + 1), [0.95, y], String(i + 1)));
  return [step(2200, out, lanes.map((y, i) => ({ id: `r${i}`, type: 'RUN' as const, elementId: String(i + 1), points: [0.53, y, 0.95, y] }))),
    step(2200, back, lanes.map((y, i) => ({ id: `q${i}`, type: 'RUN' as const, elementId: String(i + 1), points: [0.95, y, 0.53, y] })))];
}

const DRILLS: [RegExp, () => TacticStep[]][] = [
  [/^free_throw$/, freeThrows],
  [/^(three_point|mid_range|off_ball)$/, shootingOffScreen],
  [/^(layup|finishing)$/, layups],
  [/^(passing|team_spirit|communication|team_defense|tactical_discipline|game_reading)$/, triangle],
  [/^(defensive_rebound|block|vertical)$/, boxOut],
  [/^(individual_defense|steal|positioning|lateral_movement)$/, oneOnOne],
  [/^(dribble|coordination|agility)$/, slalom],
];

/** Schéma type quand l'exercice n'est relié à aucun système : déduit de sa première compétence travaillée. */
export function drillSteps(skills: readonly string[]): TacticStep[] {
  for (const s of skills) {
    const hit = DRILLS.find(([re]) => re.test(s));
    if (hit) return hit[1]();
  }
  return shuttles();
}
