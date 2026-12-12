import { describe, expect, it } from 'vitest';
import { avatarFor, crestFor, hash, inkFor, monogram } from './crest';

describe('blasons et avatars générés', () => {
  it('monogramme lisible, sans mots vides', () => {
    expect(monogram("Étoiles d'Abidjan")).toBe('ÉA');
    expect(monogram('Lions de la Lagune')).toBe('LL');
    expect(monogram('Panthers')).toBe('PA');
    expect(monogram('ASEC Mimosas Basket Club')).toBe('AMB');
  });

  it('même nom, même blason ; l\'accent de l\'application est respecté', () => {
    expect(crestFor('Étoiles d\'Abidjan')).toEqual(crestFor('étoiles d\'abidjan'));
    expect(crestFor('Étoiles', '#22c55e').secondary).toBe('#22c55e');
    expect(crestFor('Étoiles', 'pas-une-couleur').secondary).toMatch(/^#/);
    expect(hash('a')).not.toBe(hash('b'));
  });

  it('texte contrasté et silhouette stable', () => {
    expect(inkFor('#ff7a00')).toBe('#111111');
    expect(inkFor('#141416')).toBe('#ffffff');
    expect(avatarFor('p-1')).toEqual(avatarFor('p-1'));
  });
});
