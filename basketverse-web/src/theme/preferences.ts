import { create } from 'zustand';
import { bridge } from '@/bridge/client';

export type Theme = 'dark' | 'light';

interface PreferencesState {
  theme: Theme;
  reducedMotion: boolean;
  sounds: boolean;
  loaded: boolean;
  setTheme: (t: Theme) => void;
  setReducedMotion: (v: boolean) => void;
  setSounds: (v: boolean) => void;
  load: () => Promise<void>;
}

/** Applique les préférences au document : thème et réduction des animations (NF-07, F-IMM-05). */
function apply(theme: Theme, reducedMotion: boolean): void {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.dataset.reducedMotion = String(reducedMotion);
}

/**
 * Préférences d'interface, stockées par le pont : préférences natives en desktop,
 * stockage du navigateur sinon (prefs.get / prefs.set, §8.1).
 */
export const usePreferences = create<PreferencesState>((set, get) => ({
  theme: 'light',
  reducedMotion: typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true,
  sounds: false,
  loaded: false,
  setTheme: (theme) => {
    set({ theme });
    apply(theme, get().reducedMotion);
    void bridge.call('prefs.set', { key: 'theme', value: theme }).catch(() => undefined);
  },
  setReducedMotion: (reducedMotion) => {
    set({ reducedMotion });
    apply(get().theme, reducedMotion);
    void bridge.call('prefs.set', { key: 'reducedMotion', value: reducedMotion }).catch(() => undefined);
  },
  setSounds: (sounds) => {
    set({ sounds });
    void bridge.call('prefs.set', { key: 'sounds', value: sounds }).catch(() => undefined);
  },
  load: async () => {
    const read = async <T,>(key: 'theme' | 'reducedMotion' | 'sounds', ok: (v: unknown) => v is T): Promise<T | undefined> => {
      try {
        const r = await bridge.call('prefs.get', { key });
        return ok(r.value) ? r.value : undefined;
      } catch {
        return undefined;
      }
    };
    const [theme, reducedMotion, sounds] = await Promise.all([
      read<Theme>('theme', (v): v is Theme => v === 'dark' || v === 'light'),
      read<boolean>('reducedMotion', (v): v is boolean => typeof v === 'boolean'),
      read<boolean>('sounds', (v): v is boolean => typeof v === 'boolean'),
    ]);
    const s = get();
    const next = { theme: theme ?? s.theme, reducedMotion: reducedMotion ?? s.reducedMotion, sounds: sounds ?? s.sounds, loaded: true };
    set(next);
    apply(next.theme, next.reducedMotion);
  },
}));

apply('light', usePreferences.getState().reducedMotion);

/** Préférence changée depuis les menus natifs JavaFX (prefs.changed) : appliquée sans renvoi au pont. */
bridge.onEvent((e) => {
  if (e.type !== 'prefs.changed') return;
  const { key, value } = e.payload as { key?: string; value?: unknown };
  const s = usePreferences.getState();
  if (key === 'theme' && (value === 'dark' || value === 'light')) {
    usePreferences.setState({ theme: value });
    apply(value, s.reducedMotion);
  } else if (key === 'reducedMotion' && typeof value === 'boolean') {
    usePreferences.setState({ reducedMotion: value });
    apply(s.theme, value);
  } else if (key === 'sounds' && typeof value === 'boolean') {
    usePreferences.setState({ sounds: value });
  }
});
