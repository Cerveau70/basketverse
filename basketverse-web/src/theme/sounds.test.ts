import { describe, expect, it } from 'vitest';
import { notesFor, type SoundKind } from './soundNotes';

describe('sons d\'interface (F-IMM-04)', () => {
  it('chaque son est bref, audible et doux', () => {
    for (const k of ['tap', 'step', 'success', 'error', 'notify', 'whistle', 'bounce'] as SoundKind[]) {
      const notes = notesFor(k);
      expect(notes.length).toBeGreaterThan(0);
      const end = Math.max(...notes.map((n) => n.start + n.dur));
      expect(end).toBeLessThanOrEqual(0.4);
      for (const n of notes) {
        expect(n.freq).toBeGreaterThanOrEqual(150);
        expect(n.freq).toBeLessThanOrEqual(2000);
        expect(n.gain).toBeLessThanOrEqual(1);
      }
    }
  });
  it('le succès monte, l\'erreur descend', () => {
    const up = notesFor('success').map((n) => n.freq);
    const down = notesFor('error').map((n) => n.freq);
    expect(up).toEqual([...up].sort((a, b) => a - b));
    expect(down).toEqual([...down].sort((a, b) => b - a));
  });
});
