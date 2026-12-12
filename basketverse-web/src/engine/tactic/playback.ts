/**
 * Lecture des séquences multi-étapes (F-TAC-05). Une étape mémorise les positions de départ et les tracés
 * joués pendant sa durée : chaque élément suit le tracé qui lui est rattaché, puis rejoint sa position
 * de l'étape suivante. Le ballon suit son porteur, puis la passe pendant la seconde moitié de l'étape.
 */
import { densePath, pointAlong } from './paths';
import { canHoldBall, distM, isLine, newId, type FieldSpec, type TacticDrawing, type TacticElement, type TacticStep } from './model';

/** Fraction de l'étape à partir de laquelle la passe part : les déplacements se font d'abord. */
export const PASS_START = 0.5;
/** Distance (m) en dessous de laquelle un écart de position est ignoré. */
const SAME_SPOT_M = 0.05;
/** Distance (m) à laquelle un joueur récupère le ballon en fin de passe. */
export const CATCH_RADIUS_M = 1.5;
/** Distance (m) entre le centre du porteur et celui du ballon. */
export const BALL_OFFSET_M = 0.45;

export interface Frame {
  elements: TacticElement[];
  /** Avancement d'affichage de chaque tracé de l'étape (0 caché → 1 entier). */
  reveal: Record<string, number>;
}

const denseCache = new WeakMap<FieldSpec, WeakMap<readonly number[], number[]>>();

/** Polyligne dense d'un tracé, mise en cache (les tableaux de points ne sont jamais modifiés en place). */
export function denseOf(points: readonly number[], f: FieldSpec): number[] {
  let byField = denseCache.get(f);
  if (!byField) {
    byField = new WeakMap();
    denseCache.set(f, byField);
  }
  let d = byField.get(points);
  if (!d) {
    d = densePath(points, f);
    byField.set(points, d);
  }
  return d;
}

const ease = (u: number) => u * u * (3 - 2 * u);
const clampU = (u: number) => Math.min(1, Math.max(0, u));

/**
 * Fenêtre de jeu d'un tracé dans l'étape : la passe part à PASS_START ; le porteur du ballon qui doit
 * passer termine son déplacement avant (il dribble, puis il passe). Les autres déplacements durent toute l'étape.
 */
export function drawingWindow(step: TacticStep, d: TacticDrawing): [number, number] {
  if (d.type === 'TEXT') return [0, 0];
  if (d.type === 'PASS') return [PASS_START, 1];
  if (d.elementId && passerIds(step).has(d.elementId)) return [0, PASS_START];
  return [0, 1];
}

/** Porteurs d'un ballon qui part en passe pendant l'étape. */
function passerIds(step: TacticStep): Set<string> {
  const ids = new Set<string>();
  for (const d of step.drawings) {
    if (d.type !== 'PASS' || !d.elementId) continue;
    const b = step.elements.find((e) => e.id === d.elementId);
    if (b?.holderId) ids.add(b.holderId);
  }
  return ids;
}

/** Fraction d'avancement d'un tracé à l'instant u de l'étape. */
export function drawingProgress(step: TacticStep, d: TacticDrawing, u: number): number {
  const [a, b] = drawingWindow(step, d);
  if (b <= a) return 1;
  return clampU((u - a) / (b - a));
}

/** Trajet complet d'un élément pendant l'étape : tracé rattaché, raccordé aux positions de départ et d'arrivée. */
function route(e: TacticElement, d: TacticDrawing | undefined, next: TacticElement | undefined, f: FieldSpec): number[] | null {
  const pts: number[] = d ? [...denseOf(d.points, f)] : [];
  if (pts.length >= 2 && distM(f, e.x, e.y, pts[0] as number, pts[1] as number) > SAME_SPOT_M) pts.unshift(e.x, e.y);
  if (pts.length === 0) pts.push(e.x, e.y);
  if (next) {
    const n = pts.length;
    if (distM(f, pts[n - 2] as number, pts[n - 1] as number, next.x, next.y) > SAME_SPOT_M) pts.push(next.x, next.y);
  }
  return pts.length >= 4 ? pts : null;
}

/** Tracé de mouvement rattaché à un élément (un seul pris en compte : le premier). */
function movementOf(step: TacticStep, id: string): TacticDrawing | undefined {
  return step.drawings.find((d) => d.elementId === id && isLine(d.type) && d.type !== 'PASS');
}

function passOf(step: TacticStep, ballId: string): TacticDrawing | undefined {
  return step.drawings.find((d) => d.elementId === ballId && d.type === 'PASS');
}

/**
 * Positions à l'instant u (0–1) de l'étape `step`, en route vers `next` (absente pour la dernière étape :
 * les éléments finissent alors au bout de leur tracé).
 */
export function frameAt(step: TacticStep, next: TacticStep | undefined, u: number, f: FieldSpec): Frame {
  u = clampU(u);
  const nextById = new Map((next?.elements ?? []).map((e) => [e.id, e]));
  const out = new Map<string, TacticElement>();

  // 1. Tout sauf les ballons
  for (const e of step.elements) {
    if (e.type === 'BALL') continue;
    const mv = movementOf(step, e.id);
    const r = route(e, mv, nextById.get(e.id), f);
    if (!r) {
      out.set(e.id, e);
      continue;
    }
    // Sans tracé (déplacement manuel entre deux étapes) : mouvement adouci
    const p = pointAlong(r, mv ? drawingProgress(step, mv, u) : ease(u), f);
    out.set(e.id, { ...e, x: p.x, y: p.y });
  }

  // 2. Ballons : porteur, puis passe
  for (const b of step.elements) {
    if (b.type !== 'BALL') continue;
    const nb = nextById.get(b.id);
    const pass = passOf(step, b.id);
    const holder = b.holderId ? step.elements.find((e) => e.id === b.holderId) : undefined;
    const carried = (): { x: number; y: number } => {
      if (!holder) return b;
      const h = out.get(holder.id) ?? holder;
      return { x: h.x + (b.x - holder.x), y: h.y + (b.y - holder.y) };
    };
    if (pass) {
      if (u < PASS_START) {
        const p = carried();
        out.set(b.id, { ...b, x: p.x, y: p.y });
      } else {
        const r = route({ ...b, ...carriedAt(holder, b, step, next, PASS_START, f) }, pass, nb, f) ?? denseOf(pass.points, f);
        const p = pointAlong(r, drawingProgress(step, pass, u), f);
        out.set(b.id, { ...b, x: p.x, y: p.y });
      }
      continue;
    }
    if (holder) {
      const p = carried();
      // Raccord vers la position mémorisée à l'étape suivante (même porteur, décalage différent)
      if (nb && u > 0) {
        const end = carriedAt(holder, b, step, next, 1, f);
        const k = ease(u);
        out.set(b.id, { ...b, x: p.x + (nb.x - end.x) * k, y: p.y + (nb.y - end.y) * k });
      } else out.set(b.id, { ...b, x: p.x, y: p.y });
      continue;
    }
    const r = route(b, undefined, nb, f);
    const p = r ? pointAlong(r, ease(u), f) : b;
    out.set(b.id, { ...b, x: p.x, y: p.y });
  }

  const reveal: Record<string, number> = {};
  for (const d of step.drawings) reveal[d.id] = drawingProgress(step, d, u);
  return { elements: step.elements.map((e) => out.get(e.id) ?? e), reveal };
}

/** Position du ballon porté par `holder` à l'instant u (sans tenir compte de la passe). */
function carriedAt(holder: TacticElement | undefined, b: TacticElement, step: TacticStep, next: TacticStep | undefined, u: number, f: FieldSpec) {
  if (!holder) return { x: b.x, y: b.y };
  const mv = movementOf(step, holder.id);
  const nh = next?.elements.find((e) => e.id === holder.id);
  const r = route(holder, mv, nh, f);
  const p = r ? pointAlong(r, mv ? drawingProgress(step, mv, u) : ease(u), f) : holder;
  return { x: p.x + (b.x - holder.x), y: p.y + (b.y - holder.y) };
}

/**
 * Étape suivante proposée : chaque élément au bout de son tracé, le ballon au receveur de la passe.
 * Les tracés ne sont pas recopiés : la nouvelle étape part d'un terrain propre.
 */
export function nextStepFrom(step: TacticStep, f: FieldSpec): TacticStep {
  const end = frameAt(step, undefined, 1, f).elements;
  const elements = end.map((e) => ({ ...e }));
  for (const b of elements) {
    if (b.type !== 'BALL') continue;
    if (!passOf(step, b.id)) continue;
    let best: TacticElement | undefined;
    let bestD = CATCH_RADIUS_M;
    for (const e of elements) {
      if (!canHoldBall(e.type)) continue;
      const d = distM(f, e.x, e.y, b.x, b.y);
      if (d <= bestD) {
        best = e;
        bestD = d;
      }
    }
    if (best) {
      // le ballon se place contre le receveur, du côté où il arrive
      const dx = (b.x - best.x) * f.lengthM;
      const dy = (b.y - best.y) * f.widthM;
      const n = Math.hypot(dx, dy);
      const k = n > 0 ? BALL_OFFSET_M / n : 0;
      b.x = best.x + (n > 0 ? (dx * k) / f.lengthM : BALL_OFFSET_M / f.lengthM);
      b.y = best.y + (n > 0 ? (dy * k) / f.widthM : 0);
      b.holderId = best.id;
    } else delete b.holderId;
  }
  return { label: undefined, note: undefined, durationMs: step.durationMs, elements, drawings: [] };
}

/** Durée totale (ms) de la séquence. */
export const totalDuration = (steps: readonly TacticStep[]) => steps.reduce((s, x) => s + x.durationMs, 0);

/** Étape et avancement à l'instant `ms` depuis le début de la séquence. */
export function locate(steps: readonly TacticStep[], ms: number): { index: number; u: number } {
  let acc = 0;
  for (let i = 0; i < steps.length; i++) {
    const d = (steps[i] as TacticStep).durationMs;
    if (ms < acc + d) return { index: i, u: Math.max(0, (ms - acc) / d) };
    acc += d;
  }
  return { index: Math.max(0, steps.length - 1), u: 1 };
}

/** Instant (ms) du début de l'étape `index`. */
export const startOf = (steps: readonly TacticStep[], index: number) => totalDuration(steps.slice(0, index));

/** Copie profonde d'une étape avec de nouveaux identifiants de tracés (dupliquer une étape). */
export function cloneStep(step: TacticStep): TacticStep {
  return {
    ...step,
    elements: step.elements.map((e) => ({ ...e })),
    drawings: step.drawings.map((d) => ({ ...d, id: newId('d'), points: [...d.points] })),
  };
}
