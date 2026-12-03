import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * NF-10 — une seule identité visuelle : les couleurs de styles/globals.css doivent rester
 * identiques aux jetons partagés avec JavaFX (contracts/design-tokens/tokens.json).
 */
const tokens = JSON.parse(readFileSync(join(__dirname, '..', '..', '..', 'contracts', 'design-tokens', 'tokens.json'), 'utf8')) as {
  brand: Record<string, string>;
  themes: Record<'dark' | 'light', Record<string, string>>;
};
const css = readFileSync(join(__dirname, '..', 'styles', 'globals.css'), 'utf8');

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`Bloc ${selector} introuvable`);
  const body = css.slice(start, css.indexOf('}', start));
  const vars: Record<string, string> = {};
  for (const m of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) vars[m[1] as string] = (m[2] as string).trim();
  return vars;
}

/** Résout var(--bv-orange-500) vers la valeur de la marque. */
function resolve(value: string, root: Record<string, string>): string {
  const ref = /^var\(--([\w-]+)\)$/.exec(value);
  return ref ? resolve(root[ref[1] as string] ?? value, root) : value.toLowerCase();
}

describe('jetons de design partagés', () => {
  const root = block(':root');
  const light = { ...root, ...block('[data-theme="light"]') };

  it.each(Object.entries(tokens.brand))('couleur de marque %s', (name, value) => {
    expect(root[`bv-${name}`]?.toLowerCase()).toBe(value);
  });

  it.each(Object.entries(tokens.themes.dark))('thème sombre : %s', (name, value) => {
    expect(resolve(root[name] ?? '(absent)', root)).toBe(value);
  });

  it.each(Object.entries(tokens.themes.light))('thème clair : %s', (name, value) => {
    expect(resolve(light[name] ?? '(absent)', root)).toBe(value);
  });
});
