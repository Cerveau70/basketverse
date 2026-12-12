import { describe, expect, it } from 'vitest';
import { actualForSave, playAsPlanned, slotLabel, stateEnd, substitute } from './rotationApi';

const plan = [['a', 'b'], ['a', 'b'], ['a', 'c'], ['a', 'c'], ['b', 'c']];

describe('rotations — modifications manuelles', () => {
  it('trouve la fin de la séquence en cours', () => {
    expect(stateEnd(plan, 'b', 0)).toBe(1);
    expect(stateEnd(plan, 'a', 0)).toBe(3);
    expect(stateEnd(plan, 'c', 0)).toBe(1);
  });

  it('remplace un joueur sur une plage, seulement là où l’échange est possible', () => {
    const { next, changed } = substitute(plan, 0, 4, 'a', 'd');
    expect(changed).toBe(4);
    expect(next[0]).toEqual(['d', 'b']);
    expect(next[4]).toEqual(['b', 'c']);
    expect(plan[0]).toEqual(['a', 'b']);
    expect(substitute(plan, 2, 3, 'a', 'c').changed).toBe(0);
  });

  it('ne touche pas aux minutes non jouées du réalisé', () => {
    const actual = [['a', 'b'], null, null];
    expect(substitute(actual, 0, 2, 'a', 'z').next).toEqual([['z', 'b'], null, null]);
  });

  it('recopie le prévu dans le réalisé', () => {
    const actual = playAsPlanned(plan, [['x', 'y'], null, null, null, null], 2);
    expect(actual).toEqual([['x', 'y'], ['a', 'b'], ['a', 'c'], null, null]);
    expect(actualForSave([null, null])).toEqual([]);
  });

  it('libellé de minute selon le profil', () => {
    expect(slotLabel({ periods: 4, periodMinutes: 10, periodLabel: 'Quart-temps', lineupSize: 5, slots: 40 }, 12)).toBe("Q2 · 3'");
  });
});
