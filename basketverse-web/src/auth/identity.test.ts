import { describe, expect, it } from 'vitest';
import { identityOf, initialsOf, splitDisplayName } from './identity';

const user = (displayName: string, admin = false) => ({ id: 'u', email: 'x@basketverse.local', displayName, admin });

describe('identité affichée', () => {
  it('sépare le nom de la précision entre parenthèses', () => {
    expect(splitDisplayName('Awa Coulibaly (entraîneure principale)')).toEqual({ name: 'Awa Coulibaly', note: 'entraîneure principale' });
    expect(splitDisplayName('  Yao   Koffi ')).toEqual({ name: 'Yao Koffi', note: null });
  });

  it('initiales cohérentes avec le nom, jamais avec la précision', () => {
    expect(initialsOf('Awa Coulibaly')).toBe('AC');
    expect(initialsOf('Jean-Marc Kouassi Yao')).toBe('JY');
    expect(initialsOf('Administrateur')).toBe('AD');
    expect(initialsOf('')).toBe('?');
  });

  it('le rôle vient de l\'équipe active, puis du statut administrateur', () => {
    const coach = identityOf(user('Awa Coulibaly (entraîneure principale)'), 'HEAD_COACH');
    expect(coach).toMatchObject({ name: 'Awa Coulibaly', firstName: 'Awa', initials: 'AC', role: 'Entraîneur principal' });
    expect(identityOf(user('Administrateur', true), null)).toMatchObject({ firstName: 'Administrateur', initials: 'AD', role: 'Administrateur' });
    expect(identityOf(user('Visiteur sans équipe'), null).role).toBe('Visiteur');
    expect(identityOf(null, null).initials).toBe('?');
  });
});
