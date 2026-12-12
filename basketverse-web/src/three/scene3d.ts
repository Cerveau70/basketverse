/**
 * Calculs purs de la vue 3D (F-IMM-02) : passage des coordonnées du tableau tactique (0–1, vue de dessus) au
 * monde 3D en mètres, état du ballon (en main, dribble, passe en l'air, au sol) et allure des joueurs.
 * La position au sol vient toujours du moteur commun (frameAt, F-TAC-07) : la 3D n'invente aucun déplacement.
 */
import type { CourtShape } from '@/engine/tactic/court';
import type { FieldSpec, TacticElement, TacticStep } from '@/engine/tactic/model';
import { drawingProgress } from '@/engine/tactic/playback';

/** Monde 3D : X dans la longueur (centre du terrain en 0), Z dans la largeur, Y vers le haut. */
export function toWorld(f: FieldSpec, x: number, y: number): { x: number; z: number } {
  return { x: (x - 0.5) * f.lengthM, z: (y - 0.5) * f.widthM };
}

export type BallMode = 'held' | 'dribble' | 'flight' | 'loose';

export interface BallState {
  mode: BallMode;
  /** Avancement de la passe (0–1) en vol */
  progress: number;
  /** Hauteur maximale de la trajectoire de passe au-dessus de la hauteur de main (m) */
  arc: number;
}

export const HAND_HEIGHT = 1.05;
export const BALL_RADIUS = 0.12;

/** État du ballon à l'instant u de l'étape. */
export function ballState(step: TacticStep, ball: TacticElement, u: number, f: FieldSpec): BallState {
  const pass = step.drawings.find((d) => d.elementId === ball.id && d.type === 'PASS');
  if (pass && u > 0) {
    const p = drawingProgress(step, pass, u);
    if (p > 0 && p < 1) {
      let len = 0;
      for (let i = 2; i < pass.points.length; i += 2) {
        len += Math.hypot((pass.points[i]! - pass.points[i - 2]!) * f.lengthM, (pass.points[i + 1]! - pass.points[i - 1]!) * f.widthM);
      }
      return { mode: 'flight', progress: p, arc: Math.min(1.6, 0.1 * len) };
    }
  }
  if (!ball.holderId) return { mode: 'loose', progress: 0, arc: 0 };
  const run = step.drawings.find((d) => d.elementId === ball.holderId && d.type === 'DRIBBLE');
  if (run && u > 0) {
    const p = drawingProgress(step, run, u);
    if (p > 0 && p < 1) return { mode: 'dribble', progress: p, arc: 0 };
  }
  return { mode: 'held', progress: 0, arc: 0 };
}

/** Hauteur du centre du ballon (m). `time` en secondes fait rebondir le dribble (2 rebonds par seconde). */
export function ballHeight(s: BallState, time: number): number {
  switch (s.mode) {
    case 'flight': return HAND_HEIGHT + 0.25 + s.arc * Math.sin(Math.PI * s.progress);
    case 'dribble': return BALL_RADIUS + (HAND_HEIGHT - 0.25 - BALL_RADIUS) * Math.abs(Math.cos(Math.PI * 2 * time));
    case 'held': return HAND_HEIGHT;
    default: return BALL_RADIUS;
  }
}

/** Angle (radians, autour de Y) d'un joueur qui regarde de (x,z) vers (tx,tz). */
export function headingTo(x: number, z: number, tx: number, tz: number): number {
  return Math.atan2(tx - x, tz - z);
}

/** Rapproche un angle d'un autre par le plus court chemin (k entre 0 et 1). */
export function turnToward(current: number, target: number, k: number): number {
  let d = target - current;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return current + d * Math.min(1, Math.max(0, k));
}

/** Amplitude de la foulée (0 à l'arrêt, 1 en sprint) selon la vitesse en m/s. */
export function strideAmount(speed: number): number {
  return Math.min(1, Math.max(0, (speed - 0.15) / 5));
}

/**
 * Tracés peints au sol : on garde raquettes, lignes et cercle central du profil, mais pas la projection
 * du panneau ni de l'arceau que la vue de dessus dessine (en 3D, ce sont de vrais objets).
 */
export function floorShapes(shapes: CourtShape[], f: FieldSpec): CourtShape[] {
  return shapes.filter((s) => {
    if (s.kind === 'circle') return s.r > 0.5;
    if (s.kind === 'line' && s.points.length === 4) {
      const [x0, , x1] = s.points;
      const board = (x: number) => Math.abs(x - 1.2) < 0.01 || Math.abs(x - (f.lengthM - 1.2)) < 0.01;
      if (x0 === x1 && board(x0!)) return false;
    }
    return true;
  });
}

/** Un panier se dessine aux deux extrémités quand le profil a des marquages de basket (raquette ou ligne à 3 points). */
export function hasHoops(f: FieldSpec): boolean {
  const m = new Set(f.markings ?? []);
  return m.has('raquette') || m.has('ligne_3_points');
}

/** Teinte de peau stable par joueur (palette réaliste, choisie par hachage de l'identifiant). */
const SKIN = ['#3b2219', '#4a2c20', '#5c3a26', '#6f4630', '#8a5a3c', '#a26b47', '#c28a63', '#d9a77f', '#e8bfa0', '#f1cdb3'];
export function skinTone(id: string): string {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return SKIN[h % SKIN.length]!;
}
