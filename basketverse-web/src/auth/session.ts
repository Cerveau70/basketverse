import { create } from 'zustand';
import { api, login as apiLogin, logout as apiLogout, onSessionExpired, refreshSession, setAccessToken } from '@/api/client';
import type { Permission, TeamView, UserView } from '@/api/types';

type Status = 'unknown' | 'anonymous' | 'authenticated';

interface SessionState {
  status: Status;
  user: UserView | null;
  teams: TeamView[];
  teamId: string | null;
  bootstrap: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  selectTeam: (id: string) => void;
  /** Relit les équipes (ex. après la génération d'une application) */
  refreshTeams: () => Promise<void>;
}

async function loadTeams(): Promise<TeamView[]> {
  return api<TeamView[]>('/teams');
}

export const useSession = create<SessionState>((set, get) => ({
  status: 'unknown',
  user: null,
  teams: [],
  teamId: null,
  /** Au démarrage : session restaurée si le cookie de rafraîchissement est encore valide. */
  bootstrap: async () => {
    const t = await refreshSession();
    if (!t) {
      set({ status: 'anonymous', user: null, teams: [], teamId: null });
      return;
    }
    const teams = await loadTeams().catch(() => []);
    set({ status: 'authenticated', user: t.user, teams, teamId: teams[0]?.id ?? null });
  },
  login: async (email, password) => {
    const t = await apiLogin(email, password);
    const teams = await loadTeams();
    set({ status: 'authenticated', user: t.user, teams, teamId: teams[0]?.id ?? null });
  },
  logout: async () => {
    await apiLogout();
    set({ status: 'anonymous', user: null, teams: [], teamId: null });
  },
  selectTeam: (id) => {
    if (get().teams.some((t) => t.id === id)) set({ teamId: id });
  },
  refreshTeams: async () => {
    const teams = await loadTeams();
    set({ teams, teamId: teams.some((t) => t.id === get().teamId) ? get().teamId : teams[0]?.id ?? null });
  },
}));

onSessionExpired(() => {
  setAccessToken(null);
  useSession.setState({ status: 'anonymous', user: null, teams: [], teamId: null });
});

/** Équipe active et droits renvoyés par le serveur : l'interface ne calcule aucun droit elle-même (§7.1). */
export function useCurrentTeam(): { team: TeamView | null; can: (p: Permission) => boolean } {
  const team = useSession((s) => s.teams.find((t) => t.id === s.teamId) ?? null);
  return { team, can: (p) => team?.permissions.includes(p) ?? false };
}

/** Libellés des rôles : source unique dans identity.ts */
export { ROLE_TITLES as ROLE_LABELS } from './identity';
