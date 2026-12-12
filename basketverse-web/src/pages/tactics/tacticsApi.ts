/** Appels de l'API du tableau tactique (F-TAC-04 à 06). Cohérence des étapes et droits vérifiés par le serveur. */
import { api } from '@/api/client';
import type { TacticStep } from '@/engine/tactic/model';

export type TacticCategory = 'OFFENSE' | 'DEFENSE';
export type CourtMode = 'FULL' | 'HALF';

export interface TacticSheet {
  name: string;
  category: TacticCategory;
  family?: string | null | undefined;
  courtMode: CourtMode;
  objective?: string | null | undefined;
  usageNotes?: string | null | undefined;
  advantages?: string | null | undefined;
  disadvantages?: string | null | undefined;
  vigilance?: string | null | undefined;
}

export interface TacticSummary {
  id: string;
  teamId: string | null;
  name: string;
  category: TacticCategory;
  family: string | null;
  courtMode: CourtMode;
  stepCount: number;
  totalDurationMs: number;
  updatedAt: string;
  library: boolean;
  sourceId: string | null;
}

export interface TacticView extends TacticSheet {
  id: string;
  teamId: string | null;
  sportCode: string;
  sourceId: string | null;
  library: boolean;
  editable: boolean;
  version: number;
  totalDurationMs: number;
  updatedAt: string;
  steps: TacticStep[];
}

export interface TacticInput extends TacticSheet {
  version?: number;
  steps: TacticStep[];
}

const json = (body: unknown): RequestInit => ({ body: JSON.stringify(body) });

export const tacticsApi = {
  list: (teamId: string) => api<TacticSummary[]>(`/teams/${teamId}/tactics`),
  get: (id: string) => api<TacticView>(`/tactics/${id}`),
  create: (teamId: string, input: TacticInput) => api<TacticView>(`/teams/${teamId}/tactics`, { method: 'POST', ...json(input) }),
  update: (id: string, input: TacticInput) => api<TacticView>(`/tactics/${id}`, { method: 'PUT', ...json(input) }),
  remove: (id: string) => api<void>(`/tactics/${id}`, { method: 'DELETE' }),
  duplicate: (id: string, teamId?: string) =>
    api<TacticView>(`/tactics/${id}/duplicate`, { method: 'POST', ...json(teamId ? { teamId } : {}) }),
};

export const CATEGORY_LABELS: Record<TacticCategory, string> = { OFFENSE: 'Offensif', DEFENSE: 'Défensif' };

/** Retire les champs absents pour un JSON conforme au schéma (pas de null dans les éléments). */
export function cleanSteps(steps: readonly TacticStep[]): TacticStep[] {
  const strip = <T extends object>(o: T): T =>
    Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '')) as T;
  return steps.map((s) => ({
    ...strip({ label: s.label?.trim(), note: s.note?.trim() }),
    durationMs: Math.round(s.durationMs),
    elements: s.elements.map((e) => strip({ ...e, x: round(e.x), y: round(e.y), w: e.w === undefined ? undefined : round(e.w), h: e.h === undefined ? undefined : round(e.h) })),
    drawings: s.drawings.map((d) => strip({ ...d, points: d.points.map(round) })),
  }));
}

const round = (v: number) => Math.min(1, Math.max(0, Math.round(v * 10000) / 10000));

export function formatDuration(ms: number): string {
  const s = Math.round(ms / 100) / 10;
  return `${s.toLocaleString('fr-FR')} s`;
}
