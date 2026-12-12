import { useCallback, useEffect, useRef } from 'react';
import { api, onMutation } from '@/api/client';
import { visibleNav } from '@/app/navigation';
import { identityOf } from '@/auth/identity';
import { useCurrentTeam, useSession } from '@/auth/session';
import { playSound } from '@/theme/sounds';
import { buildTour, tourKey } from './tours';
import { useTour } from './tourStore';

/** Construit la visite du rôle actif ; `launch` la démarre (menu du compte, Paramètres). */
export function useTourBuilder() {
  const { team, can } = useCurrentTeam();
  const user = useSession((s) => s.user);
  const teamCount = useSession((s) => s.teams.length);
  const start = useTour((s) => s.start);
  const make = useCallback(() => {
    if (!user) return null;
    const admin = !!user.admin;
    const items = visibleNav({ can, admin, modules: team?.app?.modules });
    return { key: tourKey(team?.role, admin), steps: buildTour({ role: team?.role, admin, displayName: identityOf(user, team?.role).name, teamCount, can, items }) };
  }, [user, team, teamCount, can]);
  const launch = useCallback(() => {
    const t = make();
    if (t) start(t.key, t.steps);
  }, [make, start]);
  return { make, launch, currentKey: user ? tourKey(team?.role, !!user.admin) : null, userId: user?.id };
}

/**
 * Visite de son rôle proposée automatiquement à la première connexion (une fois par visite et par
 * utilisateur, retenu par le serveur) ; `launch` la relance à tout moment (F-IMM-03).
 */
export function useTourLauncher(): () => void {
  const { make, launch, currentKey, userId } = useTourBuilder();
  const start = useTour((s) => s.start);
  const checked = useRef<string | null>(null);
  const makeRef = useRef(make);
  useEffect(() => {
    makeRef.current = make;
  });

  useEffect(() => {
    const t = makeRef.current();
    // Pas de proposition automatique sur un petit écran, ni deux fois pour la même visite pendant la session
    if (!t || checked.current === t.key || window.innerWidth < 768) return;
    let alive = true;
    api<{ key: string }[]>('/me/tours')
      .then((seen) => {
        if (!alive || checked.current === t.key) return;
        checked.current = t.key;
        if (seen.some((s) => s.key === t.key) || useTour.getState().key) return;
        setTimeout(() => alive && !useTour.getState().key && start(t.key, t.steps), 700);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [userId, currentKey, start]);

  // Retours sonores des écritures (F-IMM-04) : enregistré, ou refusé par le serveur
  useEffect(() => onMutation((ok) => playSound(ok ? 'success' : 'error')), []);

  return launch;
}
