/** Types des réponses de l'API (contrat : contracts/openapi/openapi.yaml). */

export type TeamRole = 'HEAD_COACH' | 'ASSISTANT_COACH' | 'PHYSICAL_TRAINER' | 'PLAYER';

export type Permission =
  | 'TEAM_READ' | 'ROSTER_READ' | 'ROSTER_WRITE' | 'MEMBERS_MANAGE' | 'TACTICS_WRITE' | 'SESSIONS_WRITE'
  | 'MATCHES_WRITE' | 'ROTATIONS_WRITE' | 'EVALUATIONS_WRITE' | 'PHYSICAL_EVALUATIONS_WRITE' | 'UNAVAILABILITY_WRITE' | 'MEDIA_WRITE';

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
  /** Application générée à laquelle appartient l'équipe (F-GEN-04) : marque, couleur et modules visibles */
  app?: { id: string; name: string; accentColor: string | null; modules: string[] } | null;
  /** Un logo réel est enregistré (GET /teams/{id}/logo) ; absent des anciens serveurs */
  hasLogo?: boolean;
}

export type UnavailabilityReason = 'INJURY' | 'ILLNESS' | 'SUSPENSION' | 'PERSONAL' | 'SELECTION' | 'OTHER';

export interface UnavailabilityInput {
  reason: UnavailabilityReason;
  note?: string | null;
  startDate: string;
  endDate?: string | null;
  expectedReturn?: string | null;
}

export interface UnavailabilityView extends UnavailabilityInput {
  id: string;
  /** En cours aujourd'hui : le joueur est alors indisponible (calculé par le serveur). */
  active: boolean;
}

export interface PlayerView {
  id: string;
  teamId: string;
  firstName: string;
  lastName: string;
  jerseyNumber: number | null;
  heightCm: number | null;
  dominantHand: 'LEFT' | 'RIGHT' | 'BOTH' | null;
  /** Statut effectif : UNAVAILABLE pendant une absence en cours. */
  status: 'STARTER' | 'SUBSTITUTE' | 'UNAVAILABLE';
  /** Rôle saisi par l'encadrement. */
  squadRole: 'STARTER' | 'SUBSTITUTE';
  joinedOn: string | null;
  positions: { code: string; main: boolean }[];
  /** Au moins deux postes (F-EFF-03). */
  versatile: boolean;
  strengths: string | null;
  weaknesses: string | null;
  objectives: string | null;
  hasPhoto: boolean;
  currentUnavailability: UnavailabilityView | null;
}

export interface PlayerInput {
  firstName: string;
  lastName: string;
  jerseyNumber: number | null;
  heightCm: number | null;
  dominantHand: PlayerView['dominantHand'];
  squadRole: PlayerView['squadRole'];
  joinedOn: string | null;
  positions: { code: string; main: boolean }[];
  strengths: string | null;
  weaknesses: string | null;
  objectives: string | null;
}

export interface HistoryView {
  id: string;
  occurredAt: string;
  kind: 'CREATED' | 'UPDATED' | 'DELETED' | 'PHOTO' | 'UNAVAILABILITY';
  summary: string;
}

/** Tableau de bord (§5.10) : indicateurs calculés par le serveur. */
export interface DashboardView {
  scope: 'TEAM' | 'PLAYER';
  roster: {
    total: number;
    starters: number;
    substitutes: number;
    unavailable: number;
    minPerPosition: number;
    positions: { code: string; label: string; main: number; versatile: number; understaffed: boolean }[];
    unavailablePlayers: { id: string; firstName: string; lastName: string; jerseyNumber: number | null }[];
  } | null;
  me: PlayerView | null;
  /** Systèmes de l'équipe les plus récemment modifiés */
  recentSystems?: { id: string; name: string; category: 'OFFENSE' | 'DEFENSE' }[] | undefined;
  /** Modules pas encore livrés. */
  /** Prochaine séance (durée calculée par le serveur) */
  nextSession?: { id: string; date: string; startTime: string | null; title: string; place: string | null; totalMinutes: number } | null | undefined;
  /** Joueur : ses exercices assignés ; encadrement : les assignations en cours */
  assignments?: { id: string; exerciseName: string; playerName: string; dueDate: string | null; done: boolean; overdue: boolean; skills: string[] }[] | undefined;
  pendingAssignments?: number | undefined;
  pendingModules: ('matches' | 'evaluations')[];
  /** Suivi (F-SUI) : niveau moyen, évolution, courbe ; encadrement : dernières évaluations de l'équipe */
  progress?: {
    overall: number | null;
    delta: number | null;
    series: { date: string; value: number }[];
    latest: { playerId: string; playerName: string; date: string; average: number | null; delta: number | null }[];
  } | null | undefined;
  /** Prochain match (F-MAT-01) et état de sa rotation (F-ROT) */
  nextGame?: {
    id: string; date: string; startTime: string | null; opponent: string; home: boolean; place: string | null; competition: string | null; hasRotation: boolean;
  } | null | undefined;
  /** Derniers résultats officiels (F-MAT-01) */
  results?: { gameId: string; date: string; opponent: string; home: boolean; ourScore: number; theirScore: number; outcome: 'WIN' | 'LOSS' | 'DRAW' }[] | undefined;
  /** Saison (F-MAT-04, R-06) */
  season?: {
    wins: number; losses: number; draws: number; pointsFor: number | null; pointsAgainst: number | null; gamesWithStats: number;
    strengths: { metric: string; label: string; value: number }[]; weaknesses: { metric: string; label: string; value: number }[];
    playerAverages: Record<string, number> | null;
  } | null | undefined;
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
