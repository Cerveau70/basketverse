/**
 * Moteur de trajectoires horodatées — base commune du tableau tactique, de la bibliothèque
 * et des surimpressions vidéo (F-TAC-07, F-VID-03/04).
 *
 * Les positions sont normalisées (0–1) dans le référentiel du média : elles ne dépendent
 * ni de la taille d'affichage ni du zoom (F-VID-07).
 */

export interface Keyframe {
  readonly x: number;
  readonly y: number;
  /** Instant en secondes sur l'horloge du média. */
  readonly t: number;
}

export interface Point2 {
  readonly x: number;
  readonly y: number;
}

/** Trie et dédoublonne les images-clés (dernière valeur gagnante pour un même t). */
export function normalizeKeyframes(keyframes: readonly Keyframe[]): Keyframe[] {
  const byTime = new Map<number, Keyframe>();
  for (const k of keyframes) byTime.set(k.t, k);
  return [...byTime.values()].sort((a, b) => a.t - b.t);
}

/** Index i tel que kf[i].t <= t < kf[i+1].t (recherche dichotomique). */
function segmentIndex(kf: readonly Keyframe[], t: number): number {
  let lo = 0;
  let hi = kf.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((kf[mid] as Keyframe).t <= t) lo = mid;
    else hi = mid;
  }
  return lo;
}

/**
 * Catmull-Rom non uniforme : la tangente tient compte de l'espacement temporel des
 * images-clés, ce qui évite les à-coups quand le coach pose des clés irrégulières.
 */
function hermite(p0: number, p1: number, p2: number, p3: number, t0: number, t1: number, t2: number, t3: number, u: number): number {
  const dt = t2 - t1;
  const m1 = t2 - t0 > 0 ? ((p2 - p0) / (t2 - t0)) * dt : 0;
  const m2 = t3 - t1 > 0 ? ((p3 - p1) / (t3 - t1)) * dt : 0;
  const u2 = u * u;
  const u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * p1 + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * p2 + (u3 - u2) * m2;
}

export type Interpolation = 'smooth' | 'linear';

/**
 * Position à l'instant t. Retourne null hors de l'intervalle [premier, dernier] : un point
 * n'apparaît que pendant sa durée de vie.
 *
 * `edgeTolerance` (secondes) absorbe l'arrondi des horodatages du conteneur — le WebM
 * horodate à la milliseconde — pour qu'une image-clé posée sur la dernière image reste
 * visible sur cette image. Valeur conseillée pour la vidéo : une demi-image.
 */
export function sampleAt(kf: readonly Keyframe[], t: number, mode: Interpolation = 'smooth', edgeTolerance = 0): Point2 | null {
  const n = kf.length;
  if (n === 0) return null;
  const first = kf[0] as Keyframe;
  const last = kf[n - 1] as Keyframe;
  if (t < first.t - edgeTolerance || t > last.t + edgeTolerance) return null;
  t = Math.min(last.t, Math.max(first.t, t));
  if (n === 1 || t === last.t) return { x: last.x, y: last.y };

  const i = segmentIndex(kf, t);
  const k1 = kf[i] as Keyframe;
  const k2 = kf[i + 1] as Keyframe;
  const span = k2.t - k1.t;
  const u = span > 0 ? (t - k1.t) / span : 0;

  if (mode === 'linear') {
    return { x: k1.x + (k2.x - k1.x) * u, y: k1.y + (k2.y - k1.y) * u };
  }
  const k0 = kf[i - 1] ?? k1;
  const k3 = kf[i + 2] ?? k2;
  return {
    x: hermite(k0.x, k1.x, k2.x, k3.x, k0.t, k1.t, k2.t, k3.t, u),
    y: hermite(k0.y, k1.y, k2.y, k3.y, k0.t, k1.t, k2.t, k3.t, u),
  };
}

/**
 * Polyligne de la trajectoire jusqu'à l'instant t (tracé progressif, F-VID-04).
 * `stepSeconds` règle la finesse ; la dernière position est exactement celle de t.
 */
export function pathUntil(kf: readonly Keyframe[], t: number, stepSeconds = 1 / 60, mode: Interpolation = 'smooth'): Point2[] {
  const n = kf.length;
  if (n === 0) return [];
  const start = (kf[0] as Keyframe).t;
  const end = Math.min(t, (kf[n - 1] as Keyframe).t);
  if (end < start) return [];
  const out: Point2[] = [];
  for (let s = start; s < end; s += stepSeconds) {
    const p = sampleAt(kf, s, mode);
    if (p) out.push(p);
  }
  const p = sampleAt(kf, end, mode);
  if (p) out.push(p);
  return out;
}
