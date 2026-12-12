/**
 * Animations procédurales du basketteur 3D : chaque action est une fonction pure du temps qui renvoie
 * les angles des articulations (radians) et la position du ballon dans le repère du joueur. Aucune
 * dépendance à three.js ni au navigateur : testé, et réutilisable par la landing, l'écran de
 * préchargement, l'inspecteur biomécanique et le replay tactique.
 *
 * Repère du joueur : il regarde vers +Z, Y vers le haut ; sa droite est en −X.
 * Indices des membres : 0 = gauche (+X), 1 = droite (−X).
 * Conventions des angles (identiques à Athlete.tsx) :
 *   - cuisse / épaule, rotation X négative = membre vers l'avant (bras levé : jusqu'à −π) ;
 *   - genou positif = jambe pliée vers l'arrière ; coude négatif = avant-bras plié vers l'avant ;
 *   - épaule, rotation Z × côté positive = bras écarté du corps.
 */

export type PlayerAction = 'idle' | 'run' | 'dribble' | 'shoot' | 'pass' | 'defend';

export const PLAYER_ACTIONS: readonly PlayerAction[] = ['idle', 'run', 'dribble', 'shoot', 'pass', 'defend'];

export type Pair = [number, number];

export interface Pose {
  /** Abaissement du bassin (m) : flexion des appuis */
  hipDrop: number;
  /** Hauteur du saut (m) */
  jump: number;
  /** Décalage latéral du joueur (m, repère local) : pas chassés en défense */
  shift: number;
  torsoPitch: number;
  torsoYaw: number;
  headPitch: number;
  thigh: Pair;
  /** Écartement des jambes (rotation Z des cuisses, vers l'extérieur) */
  spread: Pair;
  knee: Pair;
  shoulderPitch: Pair;
  shoulderRoll: Pair;
  elbow: Pair;
}

export interface BallLocal { x: number; y: number; z: number }

export const BALL_R = 0.12;
const TAU = Math.PI * 2;

/** Cycle de tir par défaut (s) : le ballon part au début du cycle (t ≡ 0). */
export const SHOOT_PERIOD = 3.2;
/** Un dribble = un aller-retour main → sol → main (s). */
export const DRIBBLE_PERIOD = 0.5;
export const PASS_PERIOD = 1.6;

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const clamp01 = (k: number) => Math.min(1, Math.max(0, k));
/** Courbe douce (accélère puis freine). */
const ease = (k: number) => {
  const x = clamp01(k);
  return x * x * (3 - 2 * x);
};
const mod = (t: number, p: number) => ((t % p) + p) % p;

function base(): Pose {
  return {
    hipDrop: 0.03, jump: 0, shift: 0, torsoPitch: 0.05, torsoYaw: 0, headPitch: 0,
    thigh: [-0.12, -0.12], spread: [0.04, 0.04], knee: [0.22, 0.22],
    shoulderPitch: [0.05, 0.05], shoulderRoll: [0.12, 0.12], elbow: [-0.25, -0.25],
  };
}

/** Mélange de deux poses (k = 0 → a, k = 1 → b) : transitions entre actions sans à-coup. */
export function mixPose(a: Pose, b: Pose, k: number): Pose {
  const t = clamp01(k);
  const pair = (x: Pair, y: Pair): Pair => [lerp(x[0], y[0], t), lerp(x[1], y[1], t)];
  return {
    hipDrop: lerp(a.hipDrop, b.hipDrop, t), jump: lerp(a.jump, b.jump, t), shift: lerp(a.shift, b.shift, t),
    torsoPitch: lerp(a.torsoPitch, b.torsoPitch, t), torsoYaw: lerp(a.torsoYaw, b.torsoYaw, t), headPitch: lerp(a.headPitch, b.headPitch, t),
    thigh: pair(a.thigh, b.thigh), spread: pair(a.spread, b.spread), knee: pair(a.knee, b.knee),
    shoulderPitch: pair(a.shoulderPitch, b.shoulderPitch), shoulderRoll: pair(a.shoulderRoll, b.shoulderRoll), elbow: pair(a.elbow, b.elbow),
  };
}

function idle(t: number): Pose {
  const p = base();
  const breath = Math.sin(t * 1.6);
  p.torsoPitch = 0.05 + breath * 0.012;
  p.shoulderRoll = [0.12 + breath * 0.02, 0.12 + breath * 0.02];
  p.headPitch = Math.sin(t * 0.4) * 0.05;
  p.torsoYaw = Math.sin(t * 0.3) * 0.06;
  return p;
}

function run(t: number): Pose {
  const ph = t * 9;
  const sw = Math.sin(ph);
  const p = base();
  p.hipDrop = 0.06 - Math.abs(Math.cos(ph)) * 0.05;
  p.torsoPitch = 0.28;
  for (const i of [0, 1] as const) {
    const side = i === 0 ? 1 : -1;
    p.thigh[i] = -side * sw * 0.8;
    p.knee[i] = Math.max(0, side * Math.cos(ph) * 1.15) + 0.15;
    p.shoulderPitch[i] = side * sw * 0.75;
    p.shoulderRoll[i] = 0.1;
    p.elbow[i] = -1.25;
  }
  return p;
}

/** Dribble main droite (main gauche en protection), deux rebonds par seconde. */
function dribble(t: number, hand: 0 | 1): Pose {
  const u = mod(t, DRIBBLE_PERIOD) / DRIBBLE_PERIOD;
  const guard = hand === 1 ? 0 : 1;
  const p = base();
  p.hipDrop = 0.13 + Math.abs(Math.sin(Math.PI * u)) * 0.015;
  p.torsoPitch = 0.32;
  p.headPitch = -0.22; // tête levée : il lit le jeu, pas le ballon
  p.thigh = [-0.5, -0.42];
  p.spread = [0.12, 0.12];
  p.knee = [0.85, 0.78];
  p.shoulderPitch[guard] = -0.7;
  p.shoulderRoll[guard] = 0.35;
  p.elbow[guard] = -1.0;
  // La main accompagne le ballon : haute quand il revient (u = 0), basse quand elle le pousse
  p.shoulderPitch[hand] = -0.35 - 0.22 * Math.cos(TAU * u);
  p.shoulderRoll[hand] = 0.22;
  p.elbow[hand] = -0.55 - 0.3 * Math.cos(TAU * u);
  return p;
}

/**
 * Tir en suspension, ballon lâché au début du cycle :
 *   [P−0,6 ; P[ prise d'appel (flexion, ballon monté au-dessus du front) ;
 *   [P−0,15 ; 0,35[ en l'air, extension du bras au lâcher (t ≡ 0) ;
 *   [0,35 ; 1,4[ réception, bras accompagné puis relâché ; ensuite, ballon tenu, prêt à tirer.
 */
function shoot(t: number, hand: 0 | 1, period: number): Pose {
  const s = mod(t, period);
  const p = base();
  const other = hand === 1 ? 0 : 1;
  const air = mod(s + 0.15, period);
  p.jump = air < 0.5 ? 0.42 * Math.sin((Math.PI * air) / 0.5) : 0;
  const ready = { sp: -0.95, el: -1.35 };
  const set = { sp: -2.55, el: -1.7 };
  const follow = { sp: -2.85, el: -0.05 };
  let sp: number;
  let el: number;
  let crouch: number;
  if (s >= period - 0.6) {
    const k = ease((s - (period - 0.6)) / 0.45);
    sp = lerp(ready.sp, set.sp, k);
    el = lerp(ready.el, set.el, k);
    const g = (s - (period - 0.6)) / 0.6;
    crouch = Math.sin(Math.PI * Math.min(1, g / 0.75)) * (g < 0.75 ? 1 : 0);
  } else if (s < 0.35) {
    const k = ease(s / 0.12);
    sp = lerp(set.sp, follow.sp, k);
    el = lerp(set.el, follow.el, k);
    crouch = 0;
  } else if (s < 1.4) {
    const k = ease((s - 0.75) / 0.65);
    sp = lerp(follow.sp, ready.sp, k);
    el = lerp(follow.el, ready.el, k);
    const land = (s - 0.35) / 1.05;
    crouch = land < 0.3 ? Math.sin((Math.PI * land) / 0.3) * 0.7 : 0;
  } else {
    sp = ready.sp;
    el = ready.el;
    crouch = 0.15 + Math.sin(t * 2) * 0.02;
  }
  p.hipDrop = 0.04 + crouch * 0.16;
  p.thigh = [-0.15 - crouch * 0.6, -0.15 - crouch * 0.6];
  p.knee = [0.2 + crouch * 1.1, 0.2 + crouch * 1.1];
  p.torsoPitch = 0.06 + crouch * 0.18;
  p.headPitch = -0.12;
  p.shoulderPitch[hand] = sp;
  p.elbow[hand] = el;
  p.shoulderRoll[hand] = 0.05;
  // Main d'appui : guide le ballon, puis se retire au lâcher
  const guideOff = s < 0.35 || s >= 1.4 ? 0 : 0.5;
  p.shoulderPitch[other] = Math.max(sp + 0.25, -2.4) + guideOff;
  p.elbow[other] = el * 0.9;
  p.shoulderRoll[other] = 0.3;
  return p;
}

/** Passe à deux mains depuis la poitrine. */
function pass(t: number): Pose {
  const u = mod(t, PASS_PERIOD) / PASS_PERIOD;
  const push = u < 0.25 ? ease(u / 0.25) : u < 0.55 ? 1 - ease((u - 0.25) / 0.3) : 0;
  const p = base();
  p.hipDrop = 0.08;
  p.torsoPitch = 0.12 + push * 0.12;
  p.thigh = [-0.55 * push - 0.15, 0.1 * push - 0.15];
  p.knee = [0.35, 0.3];
  for (const i of [0, 1] as const) {
    p.shoulderPitch[i] = lerp(-0.9, -1.45, push);
    p.elbow[i] = lerp(-1.6, -0.08, push);
    p.shoulderRoll[i] = lerp(0.35, 0.12, push);
  }
  return p;
}

/** Position défensive basse, bras écartés, pas chassés latéraux. */
function defend(t: number): Pose {
  const p = base();
  const slide = Math.sin(t * 2.4);
  p.shift = slide * 0.35;
  p.hipDrop = 0.2 + Math.abs(Math.cos(t * 4.8)) * 0.02;
  p.torsoPitch = 0.28;
  p.headPitch = -0.15;
  p.thigh = [-0.62, -0.62];
  p.spread = [0.28 + slide * 0.06, 0.28 - slide * 0.06];
  p.knee = [1.05, 1.05];
  p.shoulderPitch = [-0.45, -0.75 + Math.sin(t * 3) * 0.15];
  p.shoulderRoll = [0.95, 0.75];
  p.elbow = [-0.55, -0.7];
  return p;
}

export interface PoseOptions {
  /** Main forte : 1 = droite (défaut), 0 = gauche */
  hand?: 0 | 1;
  /** Durée du cycle de tir (s) */
  shootPeriod?: number;
}

export function poseAt(action: PlayerAction, t: number, opts: PoseOptions = {}): Pose {
  const hand = opts.hand ?? 1;
  switch (action) {
    case 'idle': return idle(t);
    case 'run': return run(t);
    case 'dribble': return dribble(t, hand);
    case 'shoot': return shoot(t, hand, opts.shootPeriod ?? SHOOT_PERIOD);
    case 'pass': return pass(t);
    case 'defend': return defend(t);
  }
}

/** Hauteur de la main au plus haut du dribble (m), joueur fléchi. */
export const DRIBBLE_HAND_Y = 0.86;

/**
 * Ballon dans le repère du joueur, ou null s'il n'est pas en sa possession (tir parti, défense).
 * Le dribble touche le sol à mi-cycle et revient dans la main au début du cycle.
 */
export function ballAt(action: PlayerAction, t: number, opts: PoseOptions = {}): BallLocal | null {
  const hand = opts.hand ?? 1;
  const sideX = hand === 1 ? -0.36 : 0.36;
  switch (action) {
    case 'dribble': {
      const u = mod(t, DRIBBLE_PERIOD) / DRIBBLE_PERIOD;
      return { x: sideX, y: BALL_R + (DRIBBLE_HAND_Y - BALL_R) * Math.abs(Math.cos(Math.PI * u)), z: 0.32 };
    }
    case 'shoot': {
      const period = opts.shootPeriod ?? SHOOT_PERIOD;
      const s = mod(t, period);
      if (s < 1.4) return null; // parti, puis rendu par la scène
      const jump = poseAt('shoot', t, opts).jump;
      const k = s >= period - 0.6 ? ease((s - (period - 0.6)) / 0.45) : 0;
      return { x: sideX * 0.35, y: lerp(1.3, 2.35, k) + jump, z: lerp(0.32, 0.12, k) };
    }
    case 'pass': {
      const u = mod(t, PASS_PERIOD) / PASS_PERIOD;
      if (u >= 0.25 && u < 0.85) return null;
      return { x: 0, y: 1.3, z: 0.34 };
    }
    case 'idle':
      return null;
    case 'run':
    case 'defend':
      return null;
  }
}
