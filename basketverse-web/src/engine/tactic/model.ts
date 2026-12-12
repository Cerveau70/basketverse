/**
 * Modèle du tableau tactique (F-TAC-02, F-TAC-03, F-TAC-05) — miroir du schéma TacticStep de l'OpenAPI.
 * Coordonnées normalisées 0–1 sur le terrain complet (x dans la longueur, y dans la largeur), comme les
 * surimpressions vidéo (décision D2) : le même moteur sert aux deux (F-TAC-07).
 */

export type ElementType = 'PLAYER' | 'OPPONENT' | 'BALL' | 'CONE' | 'ZONE_POSITION' | 'ZONE_SHOT' | 'ZONE_SCREEN';
export type DrawingType = 'MOVE' | 'PASS' | 'DRIBBLE' | 'RUN' | 'SCREEN' | 'TEXT';

export interface TacticElement {
  id: string;
  type: ElementType;
  x: number;
  y: number;
  label?: string | undefined;
  color?: string | undefined;
  w?: number | undefined;
  h?: number | undefined;
  /** Ballon : joueur qui le porte */
  holderId?: string | undefined;
}

export interface TacticDrawing {
  id: string;
  type: DrawingType;
  /** x0, y0, x1, y1… */
  points: number[];
  /** Élément qui suit le tracé pendant l'animation */
  elementId?: string | undefined;
  color?: string | undefined;
  text?: string | undefined;
}

export interface TacticStep {
  label?: string | undefined;
  note?: string | undefined;
  durationMs: number;
  elements: TacticElement[];
  drawings: TacticDrawing[];
}

/** Dimensions du terrain, lues dans le profil de sport (F-GEN-05). */
export interface FieldSpec {
  lengthM: number;
  widthM: number;
  markings?: readonly string[] | undefined;
}

export const LIMITS = { steps: 30, elements: 60, drawings: 80, minDurationMs: 300, maxDurationMs: 20000 } as const;

export const isZone = (t: ElementType) => t === 'ZONE_POSITION' || t === 'ZONE_SHOT' || t === 'ZONE_SCREEN';
export const canHoldBall = (t: ElementType) => t === 'PLAYER' || t === 'OPPONENT';
export const isLine = (t: DrawingType) => t !== 'TEXT';

let counter = 0;
/** Identifiant court, unique dans une étape (lettres, chiffres, tiret, souligné). */
export function newId(prefix: string): string {
  counter = (counter + 1) % 1296;
  return `${prefix}${Date.now().toString(36).slice(-5)}${counter.toString(36)}${Math.floor(Math.random() * 36).toString(36)}`;
}

/** Coordonnées normalisées → mètres. */
export const toM = (f: FieldSpec, x: number, y: number) => ({ x: x * f.lengthM, y: y * f.widthM });

export function distM(f: FieldSpec, ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot((ax - bx) * f.lengthM, (ay - by) * f.widthM);
}

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
