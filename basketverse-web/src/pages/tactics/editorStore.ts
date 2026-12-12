/**
 * État du tableau tactique : document (fiche + étapes) avec annuler/rétablir (F-TAC-04), étape affichée,
 * sélection, outil, lecture (F-TAC-05). Les règles de cohérence restent vérifiées par le serveur à l'enregistrement.
 */
import { create } from 'zustand';
import { commit, createHistory, redo, undo, type History } from '@/engine/tactic/history';
import { LIMITS, newId, type ElementType, type DrawingType, type TacticDrawing, type TacticElement, type TacticStep } from '@/engine/tactic/model';
import type { TacticSheet, TacticView } from './tacticsApi';

export interface TacticDoc {
  sheet: TacticSheet;
  steps: TacticStep[];
}

export type Tool = 'select' | ElementType | DrawingType | 'erase';
export type Selection = { kind: 'element' | 'drawing'; id: string } | null;

interface EditorState {
  id: string | null;
  version: number | null;
  editable: boolean;
  history: History<TacticDoc>;
  saved: TacticDoc;
  stepIndex: number;
  /** Avancement dans l'étape affichée (0 : début, modifiable ; > 0 : lecture en cours ou en pause) */
  u: number;
  playing: boolean;
  speed: number;
  tool: Tool;
  selection: Selection;

  load: (view: TacticView) => void;
  reset: (doc: TacticDoc) => void;
  markSaved: (view: TacticView) => void;
  /** `coalesce` : saisies successives d'un même champ regroupées en une seule entrée d'annulation */
  apply: (fn: (doc: TacticDoc) => TacticDoc, coalesce?: string) => void;
  lastKey: string | null;
  undo: () => void;
  redo: () => void;
  goTo: (index: number) => void;
  setCursor: (index: number, u: number) => void;
  setPlaying: (p: boolean) => void;
  setSpeed: (s: number) => void;
  setTool: (t: Tool) => void;
  select: (s: Selection) => void;
}

export const emptyStep = (): TacticStep => ({ durationMs: 2000, elements: [], drawings: [] });

/** Nouveau système : cinq attaquants en place sur demi-terrain, ballon au meneur. */
export function newDoc(): TacticDoc {
  const players: TacticElement[] = [
    { id: 'p1', type: 'PLAYER', x: 0.66, y: 0.5, label: '1' },
    { id: 'p2', type: 'PLAYER', x: 0.8, y: 0.12, label: '2' },
    { id: 'p3', type: 'PLAYER', x: 0.8, y: 0.88, label: '3' },
    { id: 'p4', type: 'PLAYER', x: 0.88, y: 0.32, label: '4' },
    { id: 'p5', type: 'PLAYER', x: 0.88, y: 0.68, label: '5' },
  ];
  return {
    sheet: { name: 'Nouveau système', category: 'OFFENSE', courtMode: 'HALF', family: 'Systèmes' },
    steps: [{ ...emptyStep(), label: 'Mise en place', elements: [...players, { id: 'ball', type: 'BALL', x: 0.672, y: 0.53, holderId: 'p1' }] }],
  };
}

const docOf = (v: TacticView): TacticDoc => {
  const { steps, ...rest } = v;
  const sheet: TacticSheet = {
    name: rest.name, category: rest.category, family: rest.family, courtMode: rest.courtMode, objective: rest.objective,
    usageNotes: rest.usageNotes, advantages: rest.advantages, disadvantages: rest.disadvantages, vigilance: rest.vigilance,
  };
  return { sheet, steps };
};

const initialDoc = newDoc();

export const useEditor = create<EditorState>((set, get) => ({
  id: null,
  version: null,
  editable: true,
  history: createHistory(initialDoc),
  saved: initialDoc,
  stepIndex: 0,
  u: 0,
  playing: false,
  speed: 1,
  tool: 'select',
  selection: null,

  load: (view) => {
    const doc = docOf(view);
    set({ lastKey: null, id: view.id, version: view.version, editable: view.editable, history: createHistory(doc), saved: doc, stepIndex: 0, u: 0, playing: false, selection: null, tool: 'select' });
  },
  reset: (doc) => set({ lastKey: null, id: null, version: null, editable: true, history: createHistory(doc), saved: doc, stepIndex: 0, u: 0, playing: false, selection: null, tool: 'select' }),
  markSaved: (view) => set({ id: view.id, version: view.version, saved: get().history.present }),
  lastKey: null,
  apply: (fn, coalesce) => {
    const { history, editable, lastKey } = get();
    if (!editable) return;
    const next = fn(history.present);
    if (next === history.present) return;
    const stepIndex = Math.min(get().stepIndex, next.steps.length - 1);
    const merged = coalesce && coalesce === lastKey && history.past.length > 0;
    set({ history: merged ? { ...history, present: next, future: [] } : commit(history, next), stepIndex, u: 0, lastKey: coalesce ?? null });
  },
  undo: () => {
    const h = undo(get().history);
    set({ history: h, stepIndex: Math.min(get().stepIndex, h.present.steps.length - 1), u: 0, selection: null, lastKey: null });
  },
  redo: () => {
    const h = redo(get().history);
    set({ history: h, stepIndex: Math.min(get().stepIndex, h.present.steps.length - 1), u: 0, selection: null, lastKey: null });
  },
  goTo: (index) => set({ lastKey: null, stepIndex: Math.max(0, Math.min(index, get().history.present.steps.length - 1)), u: 0, playing: false, selection: null }),
  setCursor: (index, u) => set({ stepIndex: index, u }),
  setPlaying: (playing) => set({ playing, selection: playing ? null : get().selection }),
  setSpeed: (speed) => set({ speed }),
  setTool: (tool) => set({ tool, selection: tool === 'select' ? get().selection : null }),
  select: (selection) => set({ selection, lastKey: null }),
}));

export const isDirty = (s: Pick<EditorState, 'history' | 'saved'>) => s.history.present !== s.saved;

// ---------------------------------------------------------------- Transformations pures du document

export function mapStep(doc: TacticDoc, index: number, fn: (s: TacticStep) => TacticStep): TacticDoc {
  const cur = doc.steps[index];
  if (!cur) return doc;
  const next = fn(cur);
  if (next === cur) return doc;
  const steps = doc.steps.slice();
  steps[index] = next;
  return { ...doc, steps };
}

/** Numéro ou repère suivant libre pour un nouvel élément. */
export function nextLabel(step: TacticStep, type: ElementType): string | undefined {
  if (type !== 'PLAYER' && type !== 'OPPONENT') return undefined;
  const prefix = type === 'OPPONENT' ? 'X' : '';
  const used = new Set(step.elements.filter((e) => e.type === type).map((e) => e.label));
  for (let i = 1; i < 100; i++) if (!used.has(`${prefix}${i}`)) return `${prefix}${i}`;
  return undefined;
}

export function addElement(step: TacticStep, e: Omit<TacticElement, 'id'>): TacticStep {
  if (step.elements.length >= LIMITS.elements) return step;
  return { ...step, elements: [...step.elements, { ...e, id: newId(e.type === 'BALL' ? 'b' : 'e') }] };
}

/** Supprime un élément, les tracés qu'il suit et le lien du ballon qu'il portait. */
export function removeElement(step: TacticStep, id: string): TacticStep {
  return {
    ...step,
    elements: step.elements.filter((e) => e.id !== id).map((e) => (e.holderId === id ? { ...e, holderId: undefined } : e)),
    drawings: step.drawings.filter((d) => d.elementId !== id),
  };
}

export function addDrawing(step: TacticStep, d: Omit<TacticDrawing, 'id'>): TacticStep {
  if (step.drawings.length >= LIMITS.drawings) return step;
  return { ...step, drawings: [...step.drawings, { ...d, id: newId('d') }] };
}

export const removeDrawing = (step: TacticStep, id: string): TacticStep => ({ ...step, drawings: step.drawings.filter((d) => d.id !== id) });

export function updateElement(step: TacticStep, id: string, patch: Partial<TacticElement>): TacticStep {
  return { ...step, elements: step.elements.map((e) => (e.id === id ? { ...e, ...patch } : e)) };
}

export function updateDrawing(step: TacticStep, id: string, patch: Partial<TacticDrawing>): TacticStep {
  return { ...step, drawings: step.drawings.map((d) => (d.id === id ? { ...d, ...patch } : d)) };
}
