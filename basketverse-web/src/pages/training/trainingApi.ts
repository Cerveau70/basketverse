/** Appels de l'API Entraînements (F-ENT-01 à 04). Durées et règles calculées par le serveur. */
import { api } from '@/api/client';

export interface ExerciseInput {
  name: string;
  description?: string | null | undefined;
  objective?: string | null | undefined;
  durationMin: number;
  playersMin?: number | null | undefined;
  playersMax?: number | null | undefined;
  difficulty: number;
  instructions?: string | null | undefined;
  successCriteria?: string | null | undefined;
  tacticSystemId?: string | null | undefined;
  mediaId?: string | null | undefined;
  skills: string[];
  equipment: string[];
}

export interface ExerciseView extends ExerciseInput {
  id: string;
  teamId: string;
  updatedAt: string;
}

export interface BlockInput {
  phaseCode: string;
  exerciseId?: string | null | undefined;
  title?: string | null | undefined;
  durationMin: number;
  notes?: string | null | undefined;
}

export interface BlockView extends BlockInput {
  exerciseName: string | null;
}

export interface SessionInput {
  date: string;
  startTime?: string | null | undefined;
  title: string;
  place?: string | null | undefined;
  notes?: string | null | undefined;
  programId?: string | null | undefined;
  version?: number | undefined;
  blocks: BlockInput[];
}

export interface SessionView {
  id: string;
  teamId: string;
  date: string;
  startTime: string | null;
  title: string;
  place: string | null;
  notes: string | null;
  programId: string | null;
  version: number;
  totalMinutes: number;
  phases: { phaseCode: string; label: string; minutes: number }[];
  blocks: BlockView[];
  editable: boolean;
}

export interface ProgramView {
  id: string;
  name: string;
  weekStart: string;
  weekEnd: string;
  goals: string | null;
  sessionCount: number;
  totalMinutes: number;
}

export interface AssignmentView {
  id: string;
  playerId: string;
  playerName: string;
  exercise: ExerciseView;
  dueDate: string | null;
  note: string | null;
  status: 'ASSIGNED' | 'DONE';
  assignedAt: string;
  completedAt: string | null;
  playerFeedback: string | null;
  overdue: boolean;
}

const json = (body: unknown): RequestInit => ({ body: JSON.stringify(body) });

export const trainingApi = {
  exercises: (teamId: string) => api<ExerciseView[]>(`/teams/${teamId}/exercises`),
  createExercise: (teamId: string, e: ExerciseInput) => api<ExerciseView>(`/teams/${teamId}/exercises`, { method: 'POST', ...json(e) }),
  updateExercise: (id: string, e: ExerciseInput) => api<ExerciseView>(`/exercises/${id}`, { method: 'PUT', ...json(e) }),
  deleteExercise: (id: string) => api<void>(`/exercises/${id}`, { method: 'DELETE' }),

  sessions: (teamId: string, from: string, to: string) => api<SessionView[]>(`/teams/${teamId}/sessions?from=${from}&to=${to}`),
  session: (id: string) => api<SessionView>(`/sessions/${id}`),
  createSession: (teamId: string, s: SessionInput) => api<SessionView>(`/teams/${teamId}/sessions`, { method: 'POST', ...json(s) }),
  updateSession: (id: string, s: SessionInput) => api<SessionView>(`/sessions/${id}`, { method: 'PUT', ...json(s) }),
  duplicateSession: (id: string, date: string) => api<SessionView>(`/sessions/${id}/duplicate`, { method: 'POST', ...json({ date }) }),
  deleteSession: (id: string) => api<void>(`/sessions/${id}`, { method: 'DELETE' }),

  programs: (teamId: string) => api<ProgramView[]>(`/teams/${teamId}/programs`),
  createProgram: (teamId: string, p: { name: string; weekStart: string; goals?: string }) =>
    api<ProgramView>(`/teams/${teamId}/programs`, { method: 'POST', ...json(p) }),
  updateProgram: (id: string, p: { name: string; weekStart: string; goals?: string }) =>
    api<ProgramView>(`/programs/${id}`, { method: 'PUT', ...json(p) }),
  deleteProgram: (id: string) => api<void>(`/programs/${id}`, { method: 'DELETE' }),

  assignments: (teamId: string) => api<AssignmentView[]>(`/teams/${teamId}/assignments`),
  assign: (teamId: string, a: { exerciseId: string; playerIds: string[]; dueDate?: string; note?: string }) =>
    api<AssignmentView[]>(`/teams/${teamId}/assignments`, { method: 'POST', ...json(a) }),
  setStatus: (id: string, done: boolean, feedback?: string) =>
    api<AssignmentView>(`/assignments/${id}/status`, { method: 'PUT', ...json({ done, feedback }) }),
  unassign: (id: string) => api<void>(`/assignments/${id}`, { method: 'DELETE' }),
};

// ---------------------------------------------------------------- Dates (calendrier local, semaine du lundi)

export const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function parseIso(s: string): Date {
  const [y, m, d] = s.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
}

export function mondayOf(d: Date): Date {
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  r.setDate(r.getDate() - ((r.getDay() + 6) % 7));
  return r;
}

export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

export const frDay = (s: string, opts: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' }) =>
  parseIso(s).toLocaleDateString('fr-FR', opts);

export const frTime = (t: string | null) => (t ? t.slice(0, 5).replace(':', ' h ') : '');

export function minutes(m: number): string {
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h ? `${h} h${r ? ` ${String(r).padStart(2, '0')}` : ''}` : `${r} min`;
}

export const DIFFICULTY = ['', 'Très facile', 'Facile', 'Moyen', 'Difficile', 'Très difficile'];
