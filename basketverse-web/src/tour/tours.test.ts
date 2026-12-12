import { describe, expect, it } from 'vitest';
import type { Permission } from '@/api/types';
import { visibleNav } from '@/app/navigation';
import { buildTour, placeCard, tourKey } from './tours';

const ctx = (role: 'HEAD_COACH' | 'ASSISTANT_COACH' | 'PLAYER' | null, perms: Permission[], admin = false, teamCount = 1) => {
  const can = (p: Permission) => perms.includes(p);
  return { role, admin, displayName: 'Awa Coulibaly', teamCount, can, items: visibleNav({ can, admin }) };
};
const COACH: Permission[] = ['TEAM_READ', 'ROSTER_READ', 'ROSTER_WRITE', 'TACTICS_WRITE', 'SESSIONS_WRITE', 'MATCHES_WRITE', 'ROTATIONS_WRITE', 'EVALUATIONS_WRITE', 'MEDIA_WRITE'];

describe('visites guidées par rôle (F-IMM-03)', () => {
  it('l\'entraîneur visite chaque module de l\'équipe, dans l\'ordre du menu', () => {
    const steps = buildTour(ctx('HEAD_COACH', COACH));
    expect(steps[0]?.title).toBe('Bienvenue, Awa');
    expect(steps.filter((s) => s.target?.startsWith('nav:')).map((s) => s.route))
      .toEqual(['/', '/effectif', '/tactique', '/bibliotheque', '/video', '/entrainements', '/parcours', '/matchs', '/rotations', '/suivi', '/parametres']);
    expect(steps.at(-1)?.target).toBe('account');
    expect(steps.some((s) => s.route === '/generateur' || s.route?.startsWith('/prototypes'))).toBe(false);
    expect(steps.find((s) => s.route === '/rotations')?.body).not.toContain('consultez');
  });
  it('le joueur ne visite que son espace, avec ses libellés', () => {
    const steps = buildTour(ctx('PLAYER', ['TEAM_READ']));
    const titles = steps.map((s) => s.title);
    expect(titles).toContain('Mon espace');
    expect(titles).toContain('Mes exercices');
    expect(titles).toContain('Ma progression');
    expect(steps.some((s) => ['/effectif', '/tactique', '/matchs', '/rotations'].includes(s.route ?? ''))).toBe(false);
  });
  it('l\'adjoint est prévenu des modules en lecture seule', () => {
    const steps = buildTour(ctx('ASSISTANT_COACH', COACH.filter((p) => p !== 'ROTATIONS_WRITE')));
    expect(steps.find((s) => s.route === '/rotations')?.body).toContain('vous les consultez');
  });
  it('l\'administrateur voit le générateur ; plusieurs équipes : le sélecteur est présenté', () => {
    const steps = buildTour(ctx(null, [], true, 3));
    expect(steps.some((s) => s.route === '/generateur')).toBe(true);
    expect(steps[1]?.target).toBe('team');
    expect(tourKey(null, true)).toBe('ADMIN_VISITOR-1');
    expect(tourKey('PLAYER', false)).toBe('PLAYER-1');
    expect(tourKey('PLAYER', false)).toMatch(/^[A-Z_]{2,40}-[0-9]{1,4}$/);
  });
});

describe('placement de la carte', () => {
  const view = { w: 1440, h: 900 };
  const card = { w: 352, h: 200 };
  it('à droite d\'une entrée du menu, dans la fenêtre', () => {
    const p = placeCard({ x: 2, y: 860, w: 250, h: 44 }, card, view);
    expect(p.placement).toBe('right');
    expect(p.y + card.h).toBeLessThanOrEqual(view.h - 16);
  });
  it('sous le bouton du compte (bord droit)', () => {
    const p = placeCard({ x: 1380, y: 8, w: 44, h: 44 }, card, view);
    expect(p.placement).toBe('bottom');
    expect(p.x + card.w).toBeLessThanOrEqual(view.w - 16);
  });
  it('centrée sans cible', () => {
    expect(placeCard(null, card, view)).toEqual({ x: 544, y: 350, placement: 'center' });
  });
});
