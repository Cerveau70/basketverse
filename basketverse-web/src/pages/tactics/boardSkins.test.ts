import { describe, expect, it } from 'vitest';
import { BOARD_SKINS, magnetShades, SKINS } from './boardSkins';

const lum = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
};

describe('habillages du tableau tactique', () => {
  it('chaque habillage a une encre lisible sur sa surface', () => {
    for (const s of BOARD_SKINS) {
      const p = SKINS[s];
      expect(Math.abs(lum(p.ink) - lum(p.floor))).toBeGreaterThan(0.5);
    }
  });

  it('relief des aimants : clair au-dessus, sombre en dessous', () => {
    const m = magnetShades('#f97316');
    expect(lum(m.light)).toBeGreaterThan(lum(m.base));
    expect(lum(m.dark)).toBeLessThan(lum(m.base));
    expect(magnetShades('pas une couleur').base).toBe('pas une couleur');
  });
});
