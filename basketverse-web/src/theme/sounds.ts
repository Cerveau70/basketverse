/**
 * Retours sonores d'interface (F-IMM-04) : sons brefs et discrets, synthétisés à la volée (Web Audio), donc
 * sans fichier à télécharger. Joués uniquement si l'option « Sons d'interface » est activée (désactivée par
 * défaut) ; mêmes sons dans le navigateur et dans l'application desktop (NF-10).
 */
import { usePreferences } from './preferences';

import { notesFor, type SoundKind } from './soundNotes';

export type { SoundKind };

export const MASTER_VOLUME = 0.08;
let ctx: AudioContext | null = null;
let lastAt = 0;

/** Joue un son si l'option est active ; silencieux sans Web Audio. Anti-rafale : 60 ms entre deux sons. */
export function playSound(kind: SoundKind, force = false): void {
  if (!force && !usePreferences.getState().sounds) return;
  const AC = typeof window === 'undefined' ? undefined : (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
  if (!AC) return;
  const now = performance.now();
  if (now - lastAt < 60) return;
  lastAt = now;
  try {
    ctx ??= new AC();
    if (ctx.state === 'suspended') void ctx.resume();
    const t0 = ctx.currentTime + 0.01;
    const master = ctx.createGain();
    master.gain.value = MASTER_VOLUME;
    master.connect(ctx.destination);
    for (const note of notesFor(kind)) {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = note.wave;
      osc.frequency.value = note.freq;
      // Enveloppe douce : attaque 8 ms, extinction exponentielle (pas de clic)
      env.gain.setValueAtTime(0.0001, t0 + note.start);
      env.gain.exponentialRampToValueAtTime(note.gain, t0 + note.start + 0.008);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + note.start + note.dur);
      osc.connect(env).connect(master);
      osc.start(t0 + note.start);
      osc.stop(t0 + note.start + note.dur + 0.02);
    }
  } catch {
    // Audio indisponible (politique du navigateur…) : l'interface reste muette
  }
}
