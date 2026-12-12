import { describe, expect, it } from 'vitest';
import { cardRating } from './cardRating';

describe('note des cartes joueurs', () => {
  it('ramène la moyenne du profil sur 100, bornée à 99', () => {
    expect(cardRating(7.4, 10)).toBe(74);
    expect(cardRating(10, 10)).toBe(99);
    expect(cardRating(3, 5)).toBe(60);
  });
  it('sans évaluation, pas de note', () => {
    expect(cardRating(null, 10)).toBeNull();
    expect(cardRating(5, 0)).toBeNull();
  });
});
