import { describe, expect, it } from 'vitest';
import { degradedReason, sceneQuality } from './motionRules';

describe('mode dégradé automatique (F-IMM-05)', () => {
  const ok = { webgl: true, cores: 8, memoryGb: 8, fps: 60 };

  it('machine capable : pas de mode dégradé', () => {
    expect(degradedReason(ok)).toBeNull();
    expect(degradedReason({ ...ok, cores: null, memoryGb: null, fps: null })).toBeNull();
  });

  it('motifs de dégradation', () => {
    expect(degradedReason({ ...ok, webgl: false })).toBe('WebGL indisponible');
    expect(degradedReason({ ...ok, cores: 2 })).toBe('processeur à 2 cœurs');
    expect(degradedReason({ ...ok, cores: 1 })).toBe('processeur à 1 cœur');
    expect(degradedReason({ ...ok, memoryGb: 2 })).toBe('2 Go de mémoire');
    expect(degradedReason({ ...ok, fps: 31.6 })).toBe('affichage mesuré à 32 images/s');
    expect(degradedReason({ ...ok, fps: 45 })).toBeNull();
  });

  it('qualité des scènes 3D : la réduction des animations prime, sans WebGL pas de 3D', () => {
    expect(sceneQuality(true, false, false)).toBe('high');
    expect(sceneQuality(true, false, true)).toBe('low');
    expect(sceneQuality(true, true, false)).toBe('static');
    expect(sceneQuality(true, true, true)).toBe('static');
    expect(sceneQuality(false, false, false)).toBe('off');
  });
});
