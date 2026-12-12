import { describe, expect, it } from 'vitest';
import { courtShapes } from '@/engine/tactic/court';
import type { FieldSpec, TacticStep } from '@/engine/tactic/model';
import { ballHeight, ballState, floorShapes, hasHoops, HAND_HEIGHT, headingTo, strideAmount, toWorld, turnToward } from './scene3d';

const f: FieldSpec = { lengthM: 28, widthM: 15, markings: ['ligne_mediane', 'cercle_central', 'raquette', 'ligne_lancer_franc', 'ligne_3_points'] };

const step: TacticStep = {
  durationMs: 2000,
  elements: [
    { id: 'p1', type: 'PLAYER', x: 0.5, y: 0.5, label: '1' },
    { id: 'p2', type: 'PLAYER', x: 0.8, y: 0.5, label: '2' },
    { id: 'ball', type: 'BALL', x: 0.51, y: 0.5, holderId: 'p1' },
  ],
  drawings: [{ id: 'd1', type: 'PASS', points: [0.51, 0.5, 0.8, 0.5], elementId: 'ball' }],
};

describe('vue 3D — calculs', () => {
  it('place le centre du terrain à l’origine, en mètres', () => {
    expect(toWorld(f, 0.5, 0.5)).toEqual({ x: 0, z: 0 });
    expect(toWorld(f, 1, 0)).toEqual({ x: 14, z: -7.5 });
  });

  it('suit le ballon : en main, puis en vol pendant la passe', () => {
    const ball = step.elements[2]!;
    expect(ballState(step, ball, 0, f).mode).toBe('held');
    const mid = ballState(step, ball, 0.75, f);
    expect(mid.mode).toBe('flight');
    expect(ballHeight(mid, 0)).toBeGreaterThan(HAND_HEIGHT);
    expect(ballState({ ...step, drawings: [] }, { ...ball, holderId: undefined }, 0.5, f).mode).toBe('loose');
  });

  it('fait rebondir le ballon pendant un dribble', () => {
    const dribble: TacticStep = { ...step, drawings: [{ id: 'd', type: 'DRIBBLE', points: [0.5, 0.5, 0.6, 0.5], elementId: 'p1' }] };
    const s = ballState(dribble, step.elements[2]!, 0.5, f);
    expect(s.mode).toBe('dribble');
    expect(ballHeight(s, 0.25)).toBeLessThan(0.2);
  });

  it('oriente et fait tourner les joueurs par le plus court chemin', () => {
    expect(headingTo(0, 0, 0, 1)).toBeCloseTo(0);
    expect(headingTo(0, 0, 1, 0)).toBeCloseTo(Math.PI / 2);
    expect(turnToward(3, -3, 1)).toBeCloseTo(-3 + 2 * Math.PI);
    expect(strideAmount(0)).toBe(0);
    expect(strideAmount(10)).toBe(1);
  });

  it('ne peint pas le panneau ni l’arceau au sol', () => {
    const all = courtShapes(f);
    const floor = floorShapes(all, f);
    expect(floor.length).toBe(all.length - 4);
    expect(hasHoops(f)).toBe(true);
    expect(hasHoops({ lengthM: 105, widthM: 68 })).toBe(false);
  });
});
