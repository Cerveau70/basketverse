/**
 * Géométrie des tracés. Le rendu et l'animation utilisent la même polyligne dense, calculée par le
 * moteur de trajectoires commun (timeline.ts) : un joueur suit exactement la flèche dessinée (F-TAC-07).
 */
import { sampleAt, type Keyframe } from '../timeline';
import { distM, type FieldSpec } from './model';

type Pt = { x: number; y: number };

function pairs(points: readonly number[]): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i + 1 < points.length; i += 2) out.push({ x: points[i] as number, y: points[i + 1] as number });
  return out;
}

const flat = (pts: readonly Pt[]) => pts.flatMap((p) => [p.x, p.y]);

/** Images-clés dont le « temps » est la distance cumulée en mètres. */
function arcKeyframes(pts: readonly Pt[], f: FieldSpec): Keyframe[] {
  let acc = 0;
  return pts.map((p, i) => {
    if (i > 0) {
      const q = pts[i - 1] as Pt;
      acc += distM(f, q.x, q.y, p.x, p.y);
    }
    return { x: p.x, y: p.y, t: acc };
  });
}

/** Longueur en mètres d'une polyligne. */
export function lengthM(points: readonly number[], f: FieldSpec): number {
  const k = arcKeyframes(pairs(points), f);
  return k.length ? (k[k.length - 1] as Keyframe).t : 0;
}

/**
 * Polyligne dense et lisse passant par les points saisis (Catmull-Rom non uniforme du moteur commun,
 * paramétrée par la distance). Deux points : segment droit.
 */
export function densePath(points: readonly number[], f: FieldSpec, stepM = 0.25): number[] {
  const pts = pairs(points);
  if (pts.length <= 2) return flat(pts);
  const kf = arcKeyframes(pts, f).filter((k, i, a) => i === 0 || k.t > (a[i - 1] as Keyframe).t);
  const total = (kf[kf.length - 1] as Keyframe).t;
  const out: Pt[] = [];
  for (let s = 0; s < total; s += stepM) {
    const p = sampleAt(kf, s, 'smooth');
    if (p) out.push(p);
  }
  const last = kf[kf.length - 1] as Keyframe;
  out.push({ x: last.x, y: last.y });
  return flat(out);
}

/** Position à la fraction u (0–1) de la longueur d'une polyligne. */
export function pointAlong(dense: readonly number[], u: number, f: FieldSpec): Pt {
  const kf = arcKeyframes(pairs(dense), f);
  if (kf.length === 0) return { x: 0, y: 0 };
  const total = (kf[kf.length - 1] as Keyframe).t;
  const p = sampleAt(kf, Math.min(1, Math.max(0, u)) * total, 'linear');
  return p ?? { x: (kf[0] as Keyframe).x, y: (kf[0] as Keyframe).y };
}

/** Début de la polyligne jusqu'à la fraction u (tracé progressif pendant la lecture). */
export function partialPath(dense: readonly number[], u: number, f: FieldSpec): number[] {
  if (u >= 1) return [...dense];
  const pts = pairs(dense);
  const kf = arcKeyframes(pts, f);
  if (kf.length < 2 || u <= 0) return flat(pts.slice(0, 1));
  const target = u * (kf[kf.length - 1] as Keyframe).t;
  const out: Pt[] = [];
  for (const k of kf) {
    if (k.t >= target) break;
    out.push({ x: k.x, y: k.y });
  }
  const end = pointAlong(dense, u, f);
  out.push(end);
  return flat(out);
}

/**
 * Zigzag du dribble autour de la polyligne ; les derniers `tailM` mètres restent droits pour la flèche.
 */
export function zigzag(dense: readonly number[], f: FieldSpec, amplitudeM = 0.22, wavelengthM = 0.7, tailM = 0.7): number[] {
  const total = lengthM(dense, f);
  if (total <= tailM + wavelengthM / 2) return [...dense];
  const zigLen = total - tailM;
  const out: number[] = [];
  const halfWaves = Math.max(1, Math.round(zigLen / (wavelengthM / 2)));
  for (let i = 0; i <= halfWaves; i++) {
    const s = (i / halfWaves) * zigLen;
    const p = pointAlong(dense, s / total, f);
    const q = pointAlong(dense, Math.min(1, (s + 0.05) / total), f);
    // normale en mètres, reconvertie en coordonnées normalisées
    const dx = (q.x - p.x) * f.lengthM;
    const dy = (q.y - p.y) * f.widthM;
    const n = Math.hypot(dx, dy) || 1;
    const side = i === 0 || i === halfWaves ? 0 : i % 2 === 0 ? -1 : 1;
    out.push(p.x + ((-dy / n) * amplitudeM * side) / f.lengthM, p.y + ((dx / n) * amplitudeM * side) / f.widthM);
  }
  const end = pointAlong(dense, 1, f);
  out.push(end.x, end.y);
  return out;
}

/** Barre perpendiculaire de l'écran, centrée sur la fin du tracé : [x1, y1, x2, y2]. */
export function screenBar(dense: readonly number[], f: FieldSpec, halfWidthM = 0.45): number[] {
  const n = dense.length;
  if (n < 4) return [];
  const ex = dense[n - 2] as number;
  const ey = dense[n - 1] as number;
  const before = pointAlong(dense, Math.max(0, 1 - 0.3 / Math.max(lengthM(dense, f), 0.3)), f);
  const dx = (ex - before.x) * f.lengthM;
  const dy = (ey - before.y) * f.widthM;
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * halfWidthM;
  const ny = (dx / len) * halfWidthM;
  return [ex + nx / f.lengthM, ey + ny / f.widthM, ex - nx / f.lengthM, ey - ny / f.widthM];
}

/** Simplification de Ramer-Douglas-Peucker d'un tracé à main levée (tolérance en mètres). */
export function simplify(points: readonly number[], f: FieldSpec, toleranceM = 0.15): number[] {
  const pts = pairs(points);
  if (pts.length <= 2) return flat(pts);
  const keep = new Array<boolean>(pts.length).fill(false);
  keep[0] = true;
  keep[pts.length - 1] = true;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop() as [number, number];
    const A = pts[a] as Pt;
    const B = pts[b] as Pt;
    const ax = A.x * f.lengthM, ay = A.y * f.widthM, bx = B.x * f.lengthM, by = B.y * f.widthM;
    const len = Math.hypot(bx - ax, by - ay);
    let worst = -1;
    let worstD = 0;
    for (let i = a + 1; i < b; i++) {
      const P = pts[i] as Pt;
      const px = P.x * f.lengthM, py = P.y * f.widthM;
      const d = len === 0 ? Math.hypot(px - ax, py - ay) : Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / len;
      if (d > worstD) {
        worstD = d;
        worst = i;
      }
    }
    if (worst >= 0 && worstD > toleranceM) {
      keep[worst] = true;
      stack.push([a, worst], [worst, b]);
    }
  }
  return flat(pts.filter((_, i) => keep[i]));
}

/** Portion [u0, u1] d'une polyligne (fractions de sa longueur) : départ décalé hors du joueur, tracé progressif. */
export function subPath(dense: readonly number[], u0: number, u1: number, f: FieldSpec): number[] {
  const pts = pairs(dense);
  const kf = arcKeyframes(pts, f);
  if (kf.length < 2) return [...dense];
  const total = (kf[kf.length - 1] as Keyframe).t;
  const a = Math.max(0, Math.min(u0, u1)) * total;
  const b = Math.min(1, Math.max(u0, u1)) * total;
  const start = pointAlong(dense, a / total, f);
  const out: Pt[] = [start];
  for (const k of kf) if (k.t > a && k.t < b) out.push({ x: k.x, y: k.y });
  out.push(pointAlong(dense, b / total, f));
  return flat(out);
}
