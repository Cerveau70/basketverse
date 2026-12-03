import { describe, expect, it } from 'vitest';
import { normalizeKeyframes, pathUntil, sampleAt, type Keyframe } from './timeline';
import { clampViewport, containRect, IDENTITY, MAX_ZOOM, mediaToScreen, panBy, screenToMedia, zoomAt, zoomToRect } from './viewport';

const kf: Keyframe[] = [
  { x: 0, y: 0, t: 0 },
  { x: 0.5, y: 0.5, t: 1 },
  { x: 1, y: 0, t: 2 },
];

describe('timeline', () => {
  it('passe exactement par chaque image-clé', () => {
    for (const k of kf) expect(sampleAt(kf, k.t)).toEqual({ x: k.x, y: k.y });
  });

  it('est invisible hors de sa durée de vie', () => {
    expect(sampleAt(kf, -0.01)).toBeNull();
    expect(sampleAt(kf, 2.01)).toBeNull();
  });

  it('tolère l\'arrondi d\'horodatage aux bornes', () => {
    expect(sampleAt(kf, 2.0004)).toBeNull();
    expect(sampleAt(kf, 2.0004, 'smooth', 1 / 60)).toEqual({ x: 1, y: 0 });
    expect(sampleAt(kf, -0.001, 'smooth', 1 / 60)).toEqual({ x: 0, y: 0 });
  });

  it('interpole linéairement à mi-segment', () => {
    expect(sampleAt(kf, 0.5, 'linear')).toEqual({ x: 0.25, y: 0.25 });
  });

  it('reproduit une trajectoire rectiligne uniforme sans dépassement', () => {
    const line: Keyframe[] = [0, 1, 2, 3].map((t) => ({ x: t / 3, y: 0.5, t }));
    for (let t = 0; t <= 3; t += 0.1) {
      const p = sampleAt(line, t);
      expect(p?.x).toBeCloseTo(t / 3, 6);
      expect(p?.y).toBeCloseTo(0.5, 6);
    }
  });

  it('trie les images-clés et garde la dernière valeur pour un même instant', () => {
    const n = normalizeKeyframes([{ x: 1, y: 1, t: 2 }, { x: 0, y: 0, t: 0 }, { x: 0.9, y: 0.9, t: 2 }]);
    expect(n.map((k) => k.t)).toEqual([0, 2]);
    expect(n[1]?.x).toBe(0.9);
  });

  it('le tracé progressif se termine à la position courante', () => {
    const path = pathUntil(kf, 1.5);
    expect(path.at(-1)).toEqual(sampleAt(kf, 1.5));
    expect(path[0]).toEqual({ x: 0, y: 0 });
  });
});

describe('viewport', () => {
  const stage = { width: 1000, height: 500 };
  const content = containRect(1000, 500, 1920, 1080); // letterbox horizontal

  it('calcule le rectangle contain', () => {
    expect(content.height).toBe(500);
    expect(content.width).toBeCloseTo(888.89, 1);
    expect(content.x).toBeCloseTo(55.56, 1);
  });

  it('aller-retour média → écran → média à tout zoom', () => {
    const vp = zoomAt(IDENTITY, 300, 200, 5);
    const s = mediaToScreen(vp, content, 0.3, 0.7);
    const m = screenToMedia(vp, content, s.x, s.y);
    expect(m.x).toBeCloseTo(0.3, 9);
    expect(m.y).toBeCloseTo(0.7, 9);
  });

  it('le point sous le curseur reste fixe pendant le zoom molette', () => {
    const before = screenToMedia(IDENTITY, content, 420, 310);
    const vp = zoomAt(IDENTITY, 420, 310, 3);
    const after = screenToMedia(vp, content, 420, 310);
    expect(after.x).toBeCloseTo(before.x, 9);
    expect(after.y).toBeCloseTo(before.y, 9);
  });

  it('borne le zoom à 8×', () => {
    expect(zoomAt(IDENTITY, 0, 0, 100).scale).toBe(MAX_ZOOM);
  });

  it('empêche de sortir du média', () => {
    const vp = clampViewport(panBy(zoomAt(IDENTITY, 500, 250, 4), 99999, 99999), stage, content);
    const topLeft = mediaToScreen(vp, content, 0, 0);
    expect(topLeft.x).toBeCloseTo(0, 6);
    expect(topLeft.y).toBeCloseTo(0, 6);
  });

  it('le zoom sur rectangle centre la zone sélectionnée', () => {
    const r = { x: 600, y: 100, width: 200, height: 100 };
    const vp = zoomToRect(IDENTITY, stage, r);
    expect(vp.scale).toBe(5);
    const centre = { x: (vp.tx + 700 * vp.scale), y: (vp.ty + 150 * vp.scale) };
    expect(centre.x).toBeCloseTo(500, 6);
    expect(centre.y).toBeCloseTo(250, 6);
  });
});
