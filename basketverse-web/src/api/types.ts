/** Types des réponses de l'API (contrat : contracts/openapi/openapi.yaml). */

export type TeamRole = 'HEAD_COACH' | 'ASSISTANT_COACH' | 'PHYSICAL_TRAINER' | 'PLAYER';

export type Permission =
  | 'TEAM_READ' | 'ROSTER_READ' | 'ROSTER_WRITE' | 'MEMBERS_MANAGE' | 'TACTICS_WRITE' | 'SESSIONS_WRITE'
  | 'MATCHES_WRITE' | 'ROTATIONS_WRITE' | 'EVALUATIONS_WRITE' | 'PHYSICAL_EVALUATIONS_WRITE' | 'UNAVAILABILITY_WRITE';

export interface UserView {
  id: string;
  email: string;
  displayName: string;
  admin: boolean;
}

export interface TokenResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  user: UserView;
}

export interface TeamView {
  id: string;
  name: string;
  category: string | null;
  season: string | null;
  sport: { code: string; version: number; name: string };
  role: TeamRole | null;
  permissions: Permission[];
  playerId: string | null;
}

export interface PlayerView {
  id: string;
  teamId: string;
  firstName: string;
  lastName: string;
  jerseyNumber: number | null;
  heightCm: number | null;
  dominantHand: 'LEFT' | 'RIGHT' | 'BOTH' | null;
  status: 'STARTER' | 'SUBSTITUTE' | 'UNAVAILABLE';
  joinedOn: string | null;
  positions: { code: string; main: boolean }[];
  strengths: string | null;
  weaknesses: string | null;
}

/** Erreur normalisée RFC 9457 renvoyée par le backend (§10). */
export interface Problem {
  type?: string;
  title?: string;
  status: number;
  detail?: string;
  code: string;
  traceId?: string;
}
