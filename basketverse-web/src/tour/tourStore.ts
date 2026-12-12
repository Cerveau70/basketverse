import { create } from 'zustand';
import { api } from '@/api/client';
import { playSound } from '@/theme/sounds';
import type { TourStep } from './tours';

interface TourState {
  key: string | null;
  steps: TourStep[];
  index: number;
  start: (key: string, steps: TourStep[]) => void;
  go: (delta: number) => void;
  end: (outcome: 'COMPLETED' | 'SKIPPED') => void;
}

/** Visite en cours (F-IMM-03) ; sa fin (terminée ou passée) est retenue par le serveur pour cet utilisateur. */
export const useTour = create<TourState>((set, get) => ({
  key: null,
  steps: [],
  index: 0,
  start: (key, steps) => {
    if (steps.length === 0) return;
    set({ key, steps, index: 0 });
    playSound('notify');
  },
  go: (delta) => {
    const { index, steps } = get();
    const next = index + delta;
    if (next < 0 || next >= steps.length) return;
    set({ index: next });
    playSound('step');
  },
  end: (outcome) => {
    const { key } = get();
    set({ key: null, steps: [], index: 0 });
    if (outcome === 'COMPLETED') playSound('success');
    if (key) {
      void api(`/me/tours/${encodeURIComponent(key)}`, { method: 'PUT', body: JSON.stringify({ outcome }) }).catch(() => undefined);
    }
  },
}));
