/** Règles du mode dégradé (F-IMM-05), sans dépendance au navigateur : testées unitairement. */

export type SceneQuality = 'high' | 'low' | 'static' | 'off';

/** En dessous de cette cadence mesurée, l'interface passe en mode dégradé. */
export const LOW_FPS = 45;

interface Measured {
  webgl: boolean;
  cores: number | null;
  memoryGb: number | null;
  fps: number | null;
}

/** Règle de décision, pure et testée. */
export function degradedReason(c: Measured): string | null {
  if (!c.webgl) return 'WebGL indisponible';
  if (c.cores !== null && c.cores <= 2) return `processeur à ${c.cores} cœur${c.cores > 1 ? 's' : ''}`;
  if (c.memoryGb !== null && c.memoryGb <= 2) return `${c.memoryGb} Go de mémoire`;
  if (c.fps !== null && c.fps < LOW_FPS) return `affichage mesuré à ${Math.round(c.fps)} images/s`;
  return null;
}

export function sceneQuality(webgl: boolean, reducedMotion: boolean, degraded: boolean): SceneQuality {
  if (!webgl) return 'off';
  if (reducedMotion) return 'static';
  return degraded ? 'low' : 'high';
}

