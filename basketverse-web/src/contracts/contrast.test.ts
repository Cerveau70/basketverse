import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * NF-07 — contrastes AA garantis par les jetons partagés (React et JavaFX) : tout texte ≥ 4,5:1 sur
 * les fonds où il apparaît, y compris les fonds teintés à 10–15 % de sa propre couleur (badges, menu
 * actif, messages) ; indicateur de focus ≥ 3:1 (WCAG 1.4.3 et 1.4.11). Changer une couleur qui casse
 * l'une de ces paires fait échouer ce test.
 */
const tokens = JSON.parse(readFileSync(join(__dirname, '..', '..', '..', 'contracts', 'design-tokens', 'tokens.json'), 'utf8')) as {
  themes: Record<'dark' | 'light', Record<string, string>>;
};

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lin = (c: number) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const lum = (h: string) => { const [r, g, b] = rgb(h).map(lin) as [number, number, number]; return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number]; return (x + 0.05) / (y + 0.05); };
/** Couleur `fg` à `alpha` sur `bg` (classes bg-xxx/10, bg-xxx/15). */
const tint = (fg: string, bg: string, alpha: number) =>
  '#' + rgb(fg).map((c, i) => Math.round(alpha * c + (1 - alpha) * (rgb(bg)[i] as number)).toString(16).padStart(2, '0')).join('');

describe.each(['dark', 'light'] as const)('contrastes AA — thème %s', (name) => {
  const t = tokens.themes[name] as Record<string, string>;
  const surfaces = ['background', 'card', 'popover', 'muted', 'accent', 'sidebar'].map((k) => t[k] as string);

  it('texte courant et secondaire', () => {
    for (const s of surfaces) {
      expect(contrast(t.foreground as string, s)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t['muted-foreground'] as string, s), `muted-foreground sur ${s}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(['primary', 'success', 'warning', 'destructive'])('%s : texte sur les fonds et sur sa teinte à 15 %%', (k) => {
    const c = t[k] as string;
    for (const s of [t.background, t.card] as string[]) {
      expect(contrast(c, s), `${k} sur ${s}`).toBeGreaterThanOrEqual(4.5);
      for (const a of [0.1, 0.15]) expect(contrast(c, tint(c, s, a)), `${k} sur sa teinte ${a} de ${s}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('boutons pleins : texte sur l\'accent, sur la couleur de suppression et de réussite', () => {
    expect(contrast(t['primary-foreground'] as string, t.primary as string)).toBeGreaterThanOrEqual(4.5);
    // Bouton « destructive » et « réussi » : texte à la couleur du fond de page
    expect(contrast(t.background as string, t.destructive as string)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.background as string, t.success as string)).toBeGreaterThanOrEqual(4.5);
  });

  it('indicateur de focus et contour des champs ≥ 3:1 (WCAG 1.4.11)', () => {
    for (const s of [t.background, t.card, t.popover] as string[]) {
      expect(contrast(t.primary as string, s), `focus sur ${s}`).toBeGreaterThanOrEqual(3);
      expect(contrast(t.input as string, s), `contour de champ sur ${s}`).toBeGreaterThanOrEqual(3);
    }
  });
});
