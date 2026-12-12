import { useMemo } from 'react';
import { identityOf, type Identity } from './identity';
import { useCurrentTeam, useSession } from './session';

/** Identité de l'utilisateur connecté dans l'équipe active (voir identity.ts). */
export function useIdentity(): Identity {
  const user = useSession((s) => s.user);
  const { team } = useCurrentTeam();
  return useMemo(() => identityOf(user, team?.role), [user, team?.role]);
}
