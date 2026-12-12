import { describe, expect, it } from 'vitest';
import { libraryQuery } from './libraryApi';

describe('bibliothèque des systèmes (F-SYS-05)', () => {
  it('ne transmet que les filtres renseignés', () => {
    expect(libraryQuery({})).toBe('');
    expect(libraryQuery({ q: 'zone 2-3', category: 'DEFENSE', favoritesOnly: true, sort: 'recent' }))
      .toBe('?q=zone+2-3&category=DEFENSE&favoritesOnly=true&sort=recent');
    expect(libraryQuery({ sort: 'name', family: 'Systèmes' })).toBe('?family=Syst%C3%A8mes');
  });
});
