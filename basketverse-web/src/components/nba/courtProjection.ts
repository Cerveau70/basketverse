/**
 * Terrain vu en perspective (sans WebGL) : projette les coordonnées normalisées du tableau tactique.
 *  - HALF : caméra derrière la ligne médiane, panier au fond ;
 *  - FULL : caméra de retransmission, depuis la touche.
 */
import type { CourtMode } from '@/engine/tactic/court';

export const STAGE = { w: 400, h: 250 } as const;

export interface Projected { x: number; y: number; /** Échelle : 1 au premier plan, plus petite au fond */ s: number }
export type Projector = (x: number, y: number) => Projected;

interface Camera { k: number; near: number; far: number; width: number }
const CAMERAS: Record<CourtMode, Camera> = {
  HALF: { k: 0.5, near: 238, far: 54, width: 380 },
  FULL: { k: 0.35, near: 232, far: 56, width: 384 },
};

export function projector(mode: CourtMode): Projector {
  const c = CAMERAS[mode];
  const sFar = 1 / (1 + c.k);
  // Ligne d'horizon calée pour que la ligne de fond tombe à `far`
  const horizon = (c.far - c.near * sFar) / (1 - sFar);
  return (x, y) => {
    const depth = mode === 'HALF' ? (1 - x) * 2 : y; // 0 au fond, 1 devant
    const lateral = mode === 'HALF' ? y : x;
    const s = 1 / (1 + c.k * (1 - depth));
    return { x: STAGE.w / 2 + (lateral - 0.5) * c.width * s, y: horizon + (c.near - horizon) * s, s };
  };
}

export const toPath = (points: readonly Projected[], close = false) =>
  points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('') + (close ? 'Z' : '');
