import { describe, expect, it } from 'vitest';
import { BALL_R, ballAt, DRIBBLE_HAND_Y, DRIBBLE_PERIOD, mixPose, PLAYER_ACTIONS, poseAt, SHOOT_PERIOD, type Pose } from './poses';

const numbers = (p: Pose) => [p.hipDrop, p.jump, p.shift, p.torsoPitch, p.torsoYaw, p.headPitch,
  ...p.thigh, ...p.spread, ...p.knee, ...p.shoulderPitch, ...p.shoulderRoll, ...p.elbow];

describe('animations procédurales du basketteur', () => {
  it('chaque action donne une pose finie et anatomiquement plausible', () => {
    for (const a of PLAYER_ACTIONS) {
      for (let t = 0; t < 4; t += 0.037) {
        const p = poseAt(a, t);
        for (const v of numbers(p)) expect(Number.isFinite(v)).toBe(true);
        for (const k of p.knee) { expect(k).toBeGreaterThanOrEqual(0); expect(k).toBeLessThan(2.4); }
        for (const e of p.elbow) { expect(e).toBeLessThanOrEqual(0.01); expect(e).toBeGreaterThan(-2.4); }
        for (const s of p.shoulderPitch) expect(s).toBeGreaterThan(-Math.PI);
        expect(p.jump).toBeGreaterThanOrEqual(0);
        expect(p.hipDrop).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('le tir : bras tendu au-dessus de la tête au lâcher, au sommet du saut', () => {
    const release = poseAt('shoot', SHOOT_PERIOD + 0.12);
    expect(release.shoulderPitch[1]).toBeLessThan(-2.6);
    expect(release.elbow[1]).toBeGreaterThan(-0.2);
    expect(release.jump).toBeGreaterThan(0.3);
    expect(poseAt('shoot', 2).jump).toBe(0);
    expect(ballAt('shoot', 0.1)).toBeNull();
    expect(ballAt('shoot', 2)).not.toBeNull();
  });

  it('le dribble : ballon dans la main en début de cycle, au sol à mi-cycle', () => {
    expect(ballAt('dribble', 0)!.y).toBeCloseTo(DRIBBLE_HAND_Y, 5);
    expect(ballAt('dribble', DRIBBLE_PERIOD / 2)!.y).toBeCloseTo(BALL_R, 5);
    expect(ballAt('dribble', 0, { hand: 0 })!.x).toBeGreaterThan(0);
    expect(ballAt('dribble', 0)!.x).toBeLessThan(0);
  });

  it('mélange de poses : extrémités exactes', () => {
    const a = poseAt('idle', 1);
    const b = poseAt('defend', 1);
    expect(mixPose(a, b, 0)).toEqual(a);
    expect(mixPose(a, b, 1)).toEqual(b);
    expect(mixPose(a, b, 0.5).knee[0]).toBeCloseTo((a.knee[0] + b.knee[0]) / 2);
  });
});
