/**
 * Tracé du terrain en vue de dessus (F-TAC-01), en mètres, piloté par le profil de sport :
 * dimensions et marquages (codes `markings`) viennent du profil ; un sport sans marquage connu
 * obtient un rectangle et sa ligne médiane.
 */
import type { FieldSpec } from './model';

export type CourtShape =
  | { kind: 'rect'; x: number; y: number; w: number; h: number; fill?: boolean }
  | { kind: 'line'; points: number[]; dash?: boolean }
  | { kind: 'circle'; x: number; y: number; r: number; fill?: boolean };

export type CourtMode = 'FULL' | 'HALF';

/** Fenêtre visible en mètres ; le demi-terrain montre le panier de droite. */
export function courtWindow(f: FieldSpec, mode: CourtMode, marginM = 1): { x0: number; y0: number; w: number; h: number } {
  const x0 = mode === 'HALF' ? f.lengthM / 2 : 0;
  return { x0: x0 - marginM, y0: -marginM, w: f.lengthM - x0 + 2 * marginM, h: f.widthM + 2 * marginM };
}

function arc(cx: number, cy: number, r: number, a0: number, a1: number, segments = 48): number[] {
  const out: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const a = a0 + ((a1 - a0) * i) / segments;
    out.push(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }
  return out;
}

/** Cotes FIBA (m). */
const FIBA = { basket: 1.575, board: 1.2, boardHalf: 0.9, rim: 0.225, keyDepth: 5.8, keyHalf: 2.45, ftRadius: 1.8, three: 6.75, corner: 0.9, noCharge: 1.25, center: 1.8 };

export function courtShapes(f: FieldSpec): CourtShape[] {
  const L = f.lengthM;
  const W = f.widthM;
  const m = new Set(f.markings ?? []);
  const cy = W / 2;
  const shapes: CourtShape[] = [{ kind: 'rect', x: 0, y: 0, w: L, h: W }];
  if (m.has('ligne_mediane') || m.size === 0) shapes.push({ kind: 'line', points: [L / 2, 0, L / 2, W] });
  if (m.has('cercle_central')) shapes.push({ kind: 'circle', x: L / 2, y: cy, r: FIBA.center });

  for (const side of [0, 1] as const) {
    // dir : +1 depuis la ligne de fond gauche, -1 depuis la droite
    const dir = side === 0 ? 1 : -1;
    const base = side === 0 ? 0 : L;
    const X = (d: number) => base + dir * d;
    const facing = side === 0 ? 0 : Math.PI; // angle pointant vers le centre du terrain
    if (m.has('raquette')) {
      const x1 = Math.min(X(0), X(FIBA.keyDepth));
      shapes.push({ kind: 'rect', x: x1, y: cy - FIBA.keyHalf, w: FIBA.keyDepth, h: 2 * FIBA.keyHalf, fill: true });
    }
    if (m.has('ligne_lancer_franc')) {
      shapes.push({ kind: 'line', points: arc(X(FIBA.keyDepth), cy, FIBA.ftRadius, facing - Math.PI / 2, facing + Math.PI / 2) });
      shapes.push({ kind: 'line', points: arc(X(FIBA.keyDepth), cy, FIBA.ftRadius, facing + Math.PI / 2, facing + (3 * Math.PI) / 2), dash: true });
    }
    if (m.has('ligne_3_points')) {
      const dy = cy - FIBA.corner;
      const a = Math.asin(Math.min(1, dy / FIBA.three));
      const dx = FIBA.basket + Math.sqrt(Math.max(0, FIBA.three ** 2 - dy ** 2));
      shapes.push({ kind: 'line', points: [X(0), FIBA.corner, X(dx), FIBA.corner] });
      shapes.push({ kind: 'line', points: [X(0), W - FIBA.corner, X(dx), W - FIBA.corner] });
      shapes.push({ kind: 'line', points: arc(X(FIBA.basket), cy, FIBA.three, facing - a, facing + a, 72) });
    }
    if (m.has('zone_non_charge')) {
      shapes.push({ kind: 'line', points: arc(X(FIBA.basket), cy, FIBA.noCharge, facing - Math.PI / 2, facing + Math.PI / 2, 24) });
    }
    if (m.has('raquette') || m.has('ligne_3_points')) {
      shapes.push({ kind: 'line', points: [X(FIBA.board), cy - FIBA.boardHalf, X(FIBA.board), cy + FIBA.boardHalf] });
      shapes.push({ kind: 'circle', x: X(FIBA.basket), y: cy, r: FIBA.rim });
    }
  }
  return shapes;
}
