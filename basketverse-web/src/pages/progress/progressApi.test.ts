import { describe, expect, it } from 'vitest';
import { cleanScores, signed } from './progressApi';

describe('suivi des joueurs (F-SUI-01)', () => {
  it('n\'envoie que les notes renseignées et valides', () => {
    expect(cleanScores({ tir: '7', passe: '', contre: '11', vitesse: '4.5', agilite: '1' }, { min: 1, max: 10, threshold: 5 }))
      .toEqual({ tir: 7, agilite: 1 });
  });
  it('affiche les évolutions signées', () => {
    expect(signed(0.8)).toBe('+0,8');
    expect(signed(-1.2)).toBe('−1,2');
    expect(signed(0)).toBe('±0,0');
    expect(signed(null)).toBe('');
  });
});
