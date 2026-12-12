/**
 * Niveau d'animation de l'interface (F-IMM-05, NF-07).
 *
 * Trois sources, la plus restrictive l'emporte :
 *   1. l'option « Réduire les animations » (préférence enregistrée par le pont, initialisée
 *      depuis le réglage d'accessibilité du système, prefers-reduced-motion) ;
 *   2. les capacités de la machine (WebGL, nombre de cœurs, mémoire) ;
 *   3. la fluidité mesurée au démarrage (moins de 45 images/s → mode dégradé).
 *
 * Effets : animations « full » ou « reduced » (contenus affichés sans mouvement) ;
 * scènes 3D « high », « low » (résolution et détails réduits), « static » (une seule image)
 * ou « off » (pas de WebGL : illustration de remplacement).
 */
import { create } from 'zustand';
import { degradedReason, sceneQuality, type SceneQuality } from './motionRules';
import { usePreferences } from './preferences';

export { degradedReason, LOW_FPS, sceneQuality } from './motionRules';
export type { SceneQuality } from './motionRules';

export type AnimationLevel = 'full' | 'reduced';

const AUTO_KEY = 'bv.autoDegrade';

function readAuto(): boolean {
  try {
    return localStorage.getItem(AUTO_KEY) !== 'off';
  } catch {
    return true;
  }
}

interface Capabilities {
  /** Mode dégradé automatique autorisé (désactivable dans Paramètres, mémorisé sur l'appareil). */
  auto: boolean;
  setAuto: (auto: boolean) => void;
  webgl: boolean;
  cores: number | null;
  memoryGb: number | null;
  /** Images/s mesurées au démarrage (null tant que la mesure n'est pas terminée). */
  fps: number | null;
  /** Motif du mode dégradé automatique, ou null. */
  degradedReason: string | null;
}

export const useCapabilities = create<Capabilities>((set) => ({
  auto: typeof window === 'undefined' ? true : readAuto(),
  setAuto: (auto) => {
    try {
      localStorage.setItem(AUTO_KEY, auto ? 'on' : 'off');
    } catch {
      // stockage indisponible : réglage valable pour la session
    }
    set({ auto });
  },
  webgl: true,
  cores: null,
  memoryGb: null,
  fps: null,
  degradedReason: null,
}));

function hasWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') ?? c.getContext('webgl'));
  } catch {
    return false;
  }
}

/** Mesure la cadence d'affichage pendant ~1 s (après le premier rendu). */
function measureFps(durationMs = 1000): Promise<number> {
  return new Promise((resolve) => {
    let frames = 0;
    let start = 0;
    const tick = (t: number) => {
      if (!start) start = t;
      frames++;
      if (t - start < durationMs) requestAnimationFrame(tick);
      else resolve((frames - 1) * 1000 / (t - start));
    };
    requestAnimationFrame(tick);
  });
}

let probed = false;

/** Lance une seule fois la détection des capacités (au démarrage de l'application). */
export function probeCapabilities(): void {
  if (probed || typeof window === 'undefined') return;
  probed = true;
  const nav = navigator as Navigator & { deviceMemory?: number };
  const base = {
    webgl: hasWebGL(),
    cores: typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : null,
    memoryGb: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null,
    fps: null,
  };
  useCapabilities.setState({ ...base, degradedReason: degradedReason(base) });
  // Onglet masqué : requestAnimationFrame est suspendu, la mesure n'aurait pas de sens.
  if (document.visibilityState !== 'visible') return;
  setTimeout(() => {
    void measureFps().then((fps) => {
      const next = { ...useCapabilities.getState(), fps };
      useCapabilities.setState({ fps, degradedReason: degradedReason(next) });
    });
  }, 1500);
}

/** Mode dégradé effectif : un motif existe et l'utilisateur n'a pas désactivé l'automatisme. */
export function isDegraded(c: Pick<Capabilities, 'auto' | 'degradedReason'>): boolean {
  return c.auto && c.degradedReason !== null;
}

/** Niveau d'animation effectif. */
export function useAnimationLevel(): AnimationLevel {
  const reduced = usePreferences((s) => s.reducedMotion);
  const degraded = useCapabilities(isDegraded);
  return reduced || degraded ? 'reduced' : 'full';
}

/** Qualité des scènes 3D. */
export function useSceneQuality(): SceneQuality {
  const reduced = usePreferences((s) => s.reducedMotion);
  const webgl = useCapabilities((s) => s.webgl);
  const degraded = useCapabilities(isDegraded);
  return sceneQuality(webgl, reduced, degraded);
}
