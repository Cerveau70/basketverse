import { describe, expect, it } from 'vitest';
import { actualForSave, assignPositions, playAsPlanned, seasonTargets, slotLabel, stateEnd, stintsOf, substitute, type RosterPlayer } from './rotationApi';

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

const player = (id: string, ...positions: string[]): RosterPlayer => ({
  id, firstName: id, lastName: id, jerseyNumber: null, label: id, positions, mainPosition: positions[0] ?? null, available: true, unavailableReason: null,
});

describe('rotations — lecture du plan', () => {
  it('regroupe les minutes consécutives en relais', () => {
    expect(stintsOf(plan, 'b')).toEqual([{ start: 0, end: 1, length: 2 }, { start: 4, end: 4, length: 1 }]);
    expect(stintsOf([['a'], null, ['a']], 'a')).toHaveLength(2);
  });

  it('place chacun à son poste, puis à un poste secondaire', () => {
    const codes = ['pg', 'sg', 'sf', 'pf', 'c'];
    const roster = [player('a', 'c'), player('b', 'pg'), player('c', 'pg', 'sg'), player('d', 'pf'), player('e', 'sf')];
    expect(assignPositions(['a', 'b', 'c', 'd', 'e'], roster, codes)).toEqual(['b', 'c', 'e', 'd', 'a']);
    expect(assignPositions(['a'], roster, codes)).toEqual([null, null, null, null, 'a']);
  });

  it('ramène les minutes de la saison à la durée du match', () => {
    const f = { periods: 4, periodMinutes: 10, periodLabel: 'quart-temps', lineupSize: 5, slots: 40 };
    const roster = Array.from({ length: 12 }, (_, i) => player(`p${i}`, 'pg'));
    const t = seasonTargets(roster, (id) => 34 - 2 * Number(id.slice(1)), f);
    expect(Object.values(t).reduce((a, b) => a + b, 0)).toBe(200);
    expect(t.p0).toBeGreaterThan(t.p9!);
    expect(t.p11).toBe(0);
    expect(Math.max(...Object.values(t))).toBeLessThanOrEqual(36);
    expect(seasonTargets(roster.slice(0, 3), () => 30, f)).toEqual({});
  });
});
