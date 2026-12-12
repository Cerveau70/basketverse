/** Appels de l'API du suivi des joueurs (F-SUI-01 à 05). Lacunes, moyennes et recommandations calculées par le serveur. */
import { api } from '@/api/client';

export type Reason = 'BELOW_THRESHOLD' | 'REGRESSION';
export type ObjectiveStatus = 'OPEN' | 'DONE' | 'ABANDONED';

export interface Rating { min: number; max: number; threshold: number }

export interface EvaluationView {
  id: string;
  playerId: string;
  date: string;
  evaluatorName: string | null;
  notes: string | null;
  scores: Record<string, number>;
  average: number | null;
  version: number;
  editable: boolean;
}

export interface EvaluationInput {
  date: string;
  notes?: string | null | undefined;
  scores: Record<string, number>;
  version?: number | undefined;
}

export interface SkillView { code: string; label: string; current: number | null; previous: number | null; delta: number | null; evaluatedOn: string | null }
export interface CategoryView { code: string; label: string; average: number | null; previousAverage: number | null; skills: SkillView[] }
export interface SeriesPoint { date: string; categories: Record<string, number>; overall: number }
export interface WeaknessView { skill: string; label: string; category: string; current: number; previous: number | null; reasons: Reason[] }
export interface RecommendationView {
  exerciseId: string; name: string; objective: string | null; durationMin: number; difficulty: number;
  skills: string[]; skillLabels: string[]; score: number; assigned: boolean;
}

export interface ObjectiveView {
  id: string; title: string; description: string | null; skillCode: string | null; skillLabel: string | null;
  targetValue: number | null; currentValue: number | null; progressPercent: number | null; reached: boolean;
  dueDate: string | null; overdue: boolean; status: ObjectiveStatus; version: number;
}

export interface ObjectiveInput {
  title: string;
  description?: string | null | undefined;
  skillCode?: string | null | undefined;
  targetValue?: number | null | undefined;
  dueDate?: string | null | undefined;
  status?: ObjectiveStatus | undefined;
  version?: number | undefined;
}

export interface ProgressReport {
  playerId: string;
  rating: Rating;
  evaluationCount: number;
  lastEvaluation: string | null;
  overall: number | null;
  overallDelta: number | null;
  categories: CategoryView[];
  series: SeriesPoint[];
  weaknesses: WeaknessView[];
  recommendations: RecommendationView[];
  objectives: ObjectiveView[];
  canEvaluate: boolean;
  physicalOnly: boolean;
  physicalSkills: string[];
}

export interface PlayerOverview {
  playerId: string; firstName: string; lastName: string; jerseyNumber: number | null; lastEvaluation: string | null;
  overall: number | null; overallDelta: number | null; weaknesses: number; openObjectives: number; overdueObjectives: number;
}

export interface LatestEvaluation { playerId: string; playerName: string; date: string; average: number | null; delta: number | null }

export interface TeamProgress { rating: Rating; players: PlayerOverview[]; weekly: SeriesPoint[]; latest: LatestEvaluation[] }

const json = (body: unknown): RequestInit => ({ body: JSON.stringify(body) });

export const progressApi = {
  report: (playerId: string) => api<ProgressReport>(`/players/${playerId}/progress`),
  team: (teamId: string) => api<TeamProgress>(`/teams/${teamId}/progress`),
  evaluations: (playerId: string) => api<EvaluationView[]>(`/players/${playerId}/evaluations`),
  createEvaluation: (playerId: string, e: EvaluationInput) => api<EvaluationView>(`/players/${playerId}/evaluations`, { method: 'POST', ...json(e) }),
  updateEvaluation: (id: string, e: EvaluationInput) => api<EvaluationView>(`/evaluations/${id}`, { method: 'PUT', ...json(e) }),
  removeEvaluation: (id: string) => api<void>(`/evaluations/${id}`, { method: 'DELETE' }),
  createObjective: (playerId: string, o: ObjectiveInput) => api<ObjectiveView>(`/players/${playerId}/objectives`, { method: 'POST', ...json(o) }),
  updateObjective: (id: string, o: ObjectiveInput) => api<ObjectiveView>(`/objectives/${id}`, { method: 'PUT', ...json(o) }),
  removeObjective: (id: string) => api<void>(`/objectives/${id}`, { method: 'DELETE' }),
};

export const fr1 = (v: number | null | undefined) => (v == null ? '—' : v.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
export const signed = (v: number | null | undefined) => (v == null ? '' : `${v > 0 ? '+' : v < 0 ? '−' : '±'}${fr1(Math.abs(v))}`);
export const frDate = (iso: string | null | undefined, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) =>
  iso ? new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', opts) : '—';

/** Notes saisies dans le formulaire : seules les valeurs renseignées et dans l'échelle sont envoyées. */
export function cleanScores(draft: Record<string, string>, rating: Rating): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(draft)) {
    if (v.trim() === '') continue;
    const n = Number(v);
    if (Number.isInteger(n) && n >= rating.min && n <= rating.max) out[k] = n;
  }
  return out;
}
