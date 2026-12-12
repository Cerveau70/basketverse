import { describe, expect, it } from 'vitest';
import { heatColor, heatGrid, toAttackingHalf, zoneSummary } from './heat';

describe('carte de chaleur des tirs', () => {
  it('ramène les tirs dans le demi-terrain d’attaque', () => {
    expect(toAttackingHalf({ x: 0.2, y: 0.3 })).toEqual({ x: 0.8, y: 0.7 });
    expect(toAttackingHalf({ x: 0.9, y: 0.3 })).toEqual({ x: 0.9, y: 0.3 });
  });

  it('concentre la densité là où l’on tire', () => {
    const shots = Array.from({ length: 10 }, () => ({ x: 0.9, y: 0.5, made: true }));
    const g = heatGrid(shots, 28, 30, 28, 15);
    const at = (x: number, y: number) => g[Math.floor(y * 30) * 28 + Math.floor(((x - 0.5) / 0.5) * 28)]!;
    expect(at(0.9, 0.5)).toBeGreaterThan(0.9);
    expect(at(0.55, 0.05)).toBeLessThan(0.01);
    expect(heatColor(0)[3]).toBe(0);
    expect(heatColor(1)[3]).toBeGreaterThan(heatColor(0.4)[3]);
  });

  it('résume la réussite par zone', () => {
    const z = zoneSummary([
      { x: 0.93, y: 0.5, made: true, type: 'fg2' },
      { x: 0.75, y: 0.5, made: false, type: 'fg2' },
      { x: 0.7, y: 0.5, made: true, type: 'fg3' },
    ], 28, 15);
    expect(z.map((x) => [x.att, x.made])).toEqual([[1, 1], [1, 0], [1, 1]]);
  });
});
