/**
 * Appels de l'API des parcours multimédia (F-GEN-03, 06, 07). Corps des contenus, versions, correction des quiz
 * et progression sont validés et calculés par le serveur.
 */
import { api } from '@/api/client';

export type ContentKind = 'TEXT' | 'VIDEO' | 'AUDIO' | 'IMAGE' | 'QUIZ' | 'EXERCISE' | 'SCHEMA';

export interface QuizQuestion {
  prompt: string;
  choices: string[];
  /** Absent côté joueur : la correction reste sur le serveur */
  answer?: number | undefined;
  explanation?: string | undefined;
}

export interface ContentBody {
  markdown?: string;
  mediaId?: string;
  annotationId?: string;
  transcript?: string;
  caption?: string;
  questions?: QuizQuestion[];
  exerciseId?: string;
  tacticSystemId?: string;
}

export interface ContentSummary {
  id: string;
  kind: ContentKind;
  title: string;
  currentVersion: number;
  updatedAt: string;
  used: boolean;
}

export interface ContentView extends ContentSummary {
  body: ContentBody;
  versions: { version: number; createdAt: string }[];
}

export interface ContentInput {
  kind: ContentKind;
  title: string;
  body: ContentBody;
}

export interface PathSummary {
  id: string;
  title: string;
  description: string | null;
  objective: string | null;
  published: boolean;
  stepCount: number;
  updatedAt: string;
  stepsDone: number | null;
  playersStarted: number;
}

export interface StepView {
  id: string;
  contentId: string;
  kind: ContentKind;
  contentTitle: string;
  title: string | null;
  pinnedVersion: number | null;
  effectiveVersion: number;
  latestVersion: number;
  minSeconds: number;
}

export interface PathView {
  id: string;
  title: string;
  description: string | null;
  objective: string | null;
  published: boolean;
  version: number;
  editable: boolean;
  steps: StepView[];
}

export interface StepInput {
  stepId?: string | undefined;
  contentId: string;
  pinnedVersion?: number | null | undefined;
  title?: string | null | undefined;
  minSeconds?: number | undefined;
}

export interface PathInput {
  title: string;
  description?: string | null | undefined;
  objective?: string | null | undefined;
  published: boolean;
  version?: number | undefined;
  steps: StepInput[];
}

export interface StepProgress {
  status: 'IN_PROGRESS' | 'DONE';
  secondsSpent: number;
  quizScore: number | null;
  quizTotal: number | null;
  attempts: number;
  completedAt: string | null;
}

export interface PlayStep {
  id: string;
  kind: ContentKind;
  title: string;
  minSeconds: number;
  version: number;
  body: ContentBody;
  progress: StepProgress | null;
}

export interface PlayView {
  id: string;
  title: string;
  description: string | null;
  objective: string | null;
  stepsDone: number;
  total: number;
  secondsSpent: number;
  asPlayer: boolean;
  steps: PlayStep[];
}

export interface QuizResult {
  score: number;
  total: number;
  passed: boolean;
  answers: number[];
  explanations: (string | null)[];
}

export interface PlayerProgress {
  playerId: string;
  playerName: string;
  stepsDone: number;
  total: number;
  secondsSpent: number;
  quizPercent: number | null;
  lastActivity: string | null;
  completed: boolean;
}

const json = (body: unknown): RequestInit => ({ body: JSON.stringify(body) });

export const learningApi = {
  contents: (teamId: string) => api<ContentSummary[]>(`/teams/${teamId}/contents`),
  content: (id: string) => api<ContentView>(`/contents/${id}`),
  createContent: (teamId: string, input: ContentInput) => api<ContentView>(`/teams/${teamId}/contents`, { method: 'POST', ...json(input) }),
  updateContent: (id: string, input: ContentInput) => api<ContentView>(`/contents/${id}`, { method: 'PUT', ...json(input) }),
  removeContent: (id: string) => api<void>(`/contents/${id}`, { method: 'DELETE' }),

  paths: (teamId: string) => api<PathSummary[]>(`/teams/${teamId}/paths`),
  path: (id: string) => api<PathView>(`/paths/${id}`),
  createPath: (teamId: string, input: PathInput) => api<PathView>(`/teams/${teamId}/paths`, { method: 'POST', ...json(input) }),
  updatePath: (id: string, input: PathInput) => api<PathView>(`/paths/${id}`, { method: 'PUT', ...json(input) }),
  removePath: (id: string) => api<void>(`/paths/${id}`, { method: 'DELETE' }),

  play: (id: string) => api<PlayView>(`/paths/${id}/play`),
  time: (pathId: string, stepId: string, seconds: number) =>
    api<StepProgress>(`/paths/${pathId}/steps/${stepId}/time`, { method: 'POST', ...json({ seconds }) }),
  complete: (pathId: string, stepId: string) => api<StepProgress>(`/paths/${pathId}/steps/${stepId}/complete`, { method: 'POST' }),
  quiz: (pathId: string, stepId: string, answers: number[]) =>
    api<QuizResult>(`/paths/${pathId}/steps/${stepId}/quiz`, { method: 'POST', ...json({ answers }) }),
  progress: (pathId: string) => api<PlayerProgress[]>(`/paths/${pathId}/progress`),
};

export const KIND_LABELS: Record<ContentKind, string> = {
  TEXT: 'Texte', VIDEO: 'Vidéo', AUDIO: 'Son', IMAGE: 'Image', QUIZ: 'Quiz', EXERCISE: 'Exercice', SCHEMA: 'Schéma',
};

export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  const m = Math.floor(seconds / 60);
  if (m < 60) return `${m} min${seconds % 60 ? ` ${seconds % 60} s` : ''}`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}

/** Markdown minimal (titres, listes, gras, italique, citations) rendu en éléments sûrs, sans HTML injecté. */
export type MdBlock =
  | { type: 'h'; level: 1 | 2 | 3; text: string }
  | { type: 'p'; text: string }
  | { type: 'quote'; text: string }
  | { type: 'ul' | 'ol'; items: string[] };

export function parseMarkdown(src: string): MdBlock[] {
  const out: MdBlock[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push({ type: 'p', text: para.join(' ') });
    para = [];
  };
  for (const raw of src.split(/\r?\n/)) {
    const line = raw.trim();
    const h = /^(#{1,3})\s+(.*)$/.exec(line);
    const ul = /^[-*]\s+(.*)$/.exec(line);
    const ol = /^\d+[.)]\s+(.*)$/.exec(line);
    const q = /^>\s?(.*)$/.exec(line);
    if (!line) flush();
    else if (h) { flush(); out.push({ type: 'h', level: h[1]!.length as 1 | 2 | 3, text: h[2]! }); }
    else if (ul || ol) {
      flush();
      const type = ul ? 'ul' : 'ol';
      const item = (ul ?? ol)![1]!;
      const last = out[out.length - 1];
      if (last && last.type === type) last.items.push(item);
      else out.push({ type, items: [item] });
    } else if (q) { flush(); out.push({ type: 'quote', text: q[1]! }); }
    else para.push(line);
  }
  flush();
  return out;
}

/** Segments en ligne : **gras** et *italique*. */
export function inlineSegments(text: string): { text: string; bold?: boolean; italic?: boolean }[] {
  const parts: { text: string; bold?: boolean; italic?: boolean }[] = [];
  const re = /\*\*([^*]+)\*\*|\*([^*]+)\*/g;
  let i = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > i) parts.push({ text: text.slice(i, m.index) });
    parts.push(m[1] !== undefined ? { text: m[1], bold: true } : { text: m[2]!, italic: true });
    i = m.index + m[0].length;
  }
  if (i < text.length) parts.push({ text: text.slice(i) });
  return parts;
}
