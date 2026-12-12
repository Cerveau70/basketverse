/** Partitions des retours sonores (F-IMM-04) : données pures, sans dépendance au navigateur. */
/** tap : clic · step : étape · success : validation · error · notify · whistle : coup de sifflet · bounce : rebond de ballon */
export type SoundKind = 'tap' | 'step' | 'success' | 'error' | 'notify' | 'whistle' | 'bounce';

export interface Note { freq: number; start: number; dur: number; wave: OscillatorType; gain: number }

/** Partition de chaque son : quelques notes courtes (< 0,4 s), volume faible. Pure, testée. */
export function notesFor(kind: SoundKind): Note[] {
  const n = (freq: number, start: number, dur: number, wave: OscillatorType = 'sine', gain = 1): Note => ({ freq, start, dur, wave, gain });
  switch (kind) {
    case 'tap': return [n(880, 0, 0.05, 'triangle', 0.5)];
    case 'step': return [n(660, 0, 0.07, 'sine', 0.7), n(990, 0.05, 0.09, 'sine', 0.5)];
    case 'success': return [n(523.25, 0, 0.1), n(659.25, 0.08, 0.1), n(783.99, 0.16, 0.18)];
    case 'error': return [n(220, 0, 0.12, 'triangle'), n(174.61, 0.1, 0.18, 'triangle')];
    case 'notify': return [n(1046.5, 0, 0.08, 'sine', 0.4), n(1318.5, 0.07, 0.12, 'sine', 0.35)];
    // Sifflet d'arbitre : deux trilles aiguës rapprochées, timbre doux pour rester discret
    case 'whistle': return [n(1760, 0, 0.09, 'triangle', 0.45), n(1864.7, 0.1, 0.07, 'triangle', 0.4), n(1760, 0.18, 0.16, 'triangle', 0.45)];
    // Rebond : impact grave puis rebond plus court et plus faible
    case 'bounce': return [n(165, 0, 0.09, 'sine', 0.9), n(196, 0.16, 0.06, 'sine', 0.5)];
  }
}
