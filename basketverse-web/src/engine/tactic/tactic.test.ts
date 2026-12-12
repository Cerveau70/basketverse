import { describe, expect, it } from 'vitest';
import { commit, createHistory, redo, undo } from './history';
import { courtShapes, courtWindow } from './court';
import { distM, type FieldSpec, type TacticStep } from './model';
import { densePath, lengthM, partialPath, pointAlong, screenBar, simplify, zigzag } from './paths';
import { PASS_START, frameAt, locate, nextStepFrom, startOf, totalDuration } from './playback';

const F: FieldSpec = { lengthM: 28, widthM: 15, markings: ['ligne_mediane', 'cercle_central', 'raquette', 'ligne_3_points', 'ligne_lancer_franc', 'zone_non_charge'] };
const near = (a: { x: number; y: number }, x: number, y: number, m = 0.05) => expect(distM(F, a.x, a.y, x, y)).toBeLessThan(m);

describe('tracés', () => {
  it('passe exactement par les extrémités et lisse les tracés à main levée', () => {
    const pts = [0.5, 0.5, 0.6, 0.3, 0.7, 0.5];
    const d = densePath(pts, F);
    expect(d.slice(0, 2)).toEqual([0.5, 0.5]);
    expect(d.slice(-2)).toEqual([0.7, 0.5]);
    expect(d.length).toBeGreaterThan(20);
    expect(densePath([0.1, 0.1, 0.2, 0.2], F)).toEqual([0.1, 0.1, 0.2, 0.2]);
  });

  it('positionne à une fraction de la longueur', () => {
    const line = [0.5, 0.5, 0.75, 0.5]; // 7 m
    expect(lengthM(line, F)).toBeCloseTo(7, 6);
    near(pointAlong(line, 0.5, F), 0.625, 0.5, 1e-6);
    near(pointAlong(line, 1.4, F), 0.75, 0.5, 1e-6);
    const part = partialPath(line, 0.25, F);
    near({ x: part[part.length - 2] as number, y: part[part.length - 1] as number }, 0.5625, 0.5, 1e-6);
  });

  it('dessine le zigzag du dribble autour du tracé et finit droit sur la cible', () => {
    const line = [0.5, 0.5, 0.75, 0.5];
    const z = zigzag(line, F);
    expect(z.slice(-2)).toEqual([0.75, 0.5]);
    const ys = z.filter((_, i) => i % 2 === 1).map((y) => Math.abs(y - 0.5) * F.widthM);
    expect(Math.max(...ys)).toBeGreaterThan(0.15);
    expect(Math.max(...ys)).toBeLessThanOrEqual(0.2201);
  });

  it('pose la barre de l\'écran perpendiculaire au tracé', () => {
    const bar = screenBar([0.5, 0.5, 0.6, 0.5], F);
    expect(bar[0]).toBeCloseTo(0.6, 6);
    expect(bar[2]).toBeCloseTo(0.6, 6);
    expect(Math.abs(((bar[1] as number) - (bar[3] as number)) * F.widthM)).toBeCloseTo(0.9, 6);
  });

  it('simplifie un tracé à main levée sans perdre l\'angle', () => {
    const pts: number[] = [];
    for (let i = 0; i <= 10; i++) pts.push(0.5 + i * 0.01, 0.5);
    for (let i = 1; i <= 10; i++) pts.push(0.6, 0.5 + i * 0.02);
    const s = simplify(pts, F);
    expect(s).toEqual([0.5, 0.5, 0.6, 0.5, 0.6, 0.7]);
  });
});

const step1: TacticStep = {
  durationMs: 2000,
  elements: [
    { id: 'p1', type: 'PLAYER', x: 0.6, y: 0.5, label: '1' },
    { id: 'p2', type: 'PLAYER', x: 0.85, y: 0.1, label: '2' },
    { id: 'x1', type: 'OPPONENT', x: 0.7, y: 0.5, label: 'X1' },
    { id: 'b', type: 'BALL', x: 0.61, y: 0.52, holderId: 'p1' },
  ],
  drawings: [
    { id: 'd', type: 'DRIBBLE', points: [0.6, 0.5, 0.7, 0.3], elementId: 'p1' },
    { id: 'pa', type: 'PASS', points: [0.71, 0.32, 0.85, 0.1], elementId: 'b' },
    { id: 't', type: 'TEXT', points: [0.6, 0.9], text: 'Lire' },
  ],
};

describe('lecture des étapes', () => {
  it('fait suivre son tracé au joueur et porter le ballon avant la passe', () => {
    near(frameAt(step1, undefined, 0, F).elements[0]!, 0.6, 0.5);
    const mid = frameAt(step1, undefined, 0.4, F);
    const p1 = mid.elements[0]!;
    const ball = mid.elements[3]!;
    near(ball, p1.x + 0.01, p1.y + 0.02, 1e-6);
    // le porteur dribble pendant la première moitié de l'étape, puis passe
    expect(mid.reveal.d).toBeCloseTo(0.8, 6);
    near(frameAt(step1, undefined, 0.5, F).elements[0]!, 0.7, 0.3);
    expect(mid.reveal.pa).toBe(0);
    expect(mid.reveal.t).toBe(1);
    // le défenseur, sans tracé ni étape suivante, ne bouge pas
    near(mid.elements[2]!, 0.7, 0.5, 1e-9);
  });

  it('lance la passe à partir de la moitié de l\'étape et la termine sur le receveur', () => {
    const before = frameAt(step1, undefined, PASS_START - 0.01, F).elements[3]!;
    const end = frameAt(step1, undefined, 1, F);
    near(end.elements[0]!, 0.7, 0.3);
    near(end.elements[3]!, 0.85, 0.1);
    expect(distM(F, before.x, before.y, 0.85, 0.1)).toBeGreaterThan(3);
    expect(end.reveal.pa).toBe(1);
  });

  it('propose l\'étape suivante : positions en bout de tracé, ballon au receveur', () => {
    const next = nextStepFrom(step1, F);
    expect(next.drawings).toEqual([]);
    near(next.elements[0]!, 0.7, 0.3);
    expect(next.elements[3]!.holderId).toBe('p2');
    // et l'animation vers cette étape arrive exactement sur ses positions
    const f = frameAt(step1, next, 1, F);
    for (const [i, e] of f.elements.entries()) near(e, next.elements[i]!.x, next.elements[i]!.y, 1e-6);
  });

  it('rejoint en douceur une position déplacée à la main', () => {
    const a: TacticStep = { durationMs: 1000, elements: [{ id: 'c', type: 'CONE', x: 0.6, y: 0.5 }], drawings: [] };
    const b: TacticStep = { durationMs: 1000, elements: [{ id: 'c', type: 'CONE', x: 0.7, y: 0.5 }], drawings: [] };
    near(frameAt(a, b, 0.5, F).elements[0]!, 0.65, 0.5, 1e-6);
    expect(frameAt(a, b, 0.25, F).elements[0]!.x).toBeLessThan(0.625);
  });

  it('situe un instant dans la séquence', () => {
    const steps = [step1, { ...step1, durationMs: 1000 }, { ...step1, durationMs: 500 }];
    expect(totalDuration(steps)).toBe(3500);
    expect(locate(steps, 0)).toEqual({ index: 0, u: 0 });
    expect(locate(steps, 2500)).toEqual({ index: 1, u: 0.5 });
    expect(locate(steps, 9999)).toEqual({ index: 2, u: 1 });
    expect(startOf(steps, 2)).toBe(3000);
  });
});

describe('annuler / rétablir', () => {
  it('empile, annule, rétablit et oublie l\'avenir après une nouvelle action', () => {
    let h = createHistory(1);
    h = commit(h, 2);
    h = commit(h, 3);
    h = undo(h);
    expect(h.present).toBe(2);
    h = redo(h);
    expect(h.present).toBe(3);
    h = undo(undo(h));
    h = commit(h, 9);
    expect(h.present).toBe(9);
    expect(h.future).toEqual([]);
    expect(undo(h).present).toBe(1);
  });

  it('borne la pile', () => {
    let h = createHistory(0);
    for (let i = 1; i <= 150; i++) h = commit(h, i);
    expect(h.past.length).toBe(100);
  });
});

describe('terrain piloté par le profil', () => {
  it('dessine les marquages déclarés, ou un simple rectangle', () => {
    expect(courtShapes(F).length).toBeGreaterThan(15);
    expect(courtShapes({ lengthM: 40, widthM: 20 }).length).toBe(2);
    expect(courtWindow(F, 'HALF')).toEqual({ x0: 13, y0: -1, w: 16, h: 17 });
  });
});
