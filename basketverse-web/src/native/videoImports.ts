/**
 * Import vidéo (F-VID-01, phase 5) : choix du fichier par le pont, analyse et éventuelle conversion
 * par JavaFX (le Chromium embarqué ne lit pas le H.264), suivi de l'avancement (video.progress).
 */
import { create } from 'zustand';
import { bridge } from '@/bridge/client';
import { BridgeError, type VideoMetadata } from '@/bridge/protocol';

export const VIDEO_ACCEPT = ['.mp4', '.m4v', '.mov', '.webm', 'video/mp4', 'video/webm', 'video/quicktime'];

export interface VideoImportItem {
  id: string;
  metadata: VideoMetadata;
  progress: number;
  message?: string;
  /** Identifiant de la vidéo sur le serveur une fois envoyée à l'équipe (phase 6a) */
  uploadedAs?: string;
}

interface VideoImportsState {
  items: VideoImportItem[];
  selectedId: string | null;
  busy: boolean;
  error: string | null;
  select: (id: string) => void;
  clearError: () => void;
}

export const useVideoImports = create<VideoImportsState>((set) => ({
  items: [],
  selectedId: null,
  busy: false,
  error: null,
  select: (id) => set({ selectedId: id }),
  clearError: () => set({ error: null }),
}));

/** Vidéo prête sélectionnée (lecteur), ou null. */
export function selectedReadyVideo(s: VideoImportsState): VideoImportItem | null {
  const item = s.items.find((i) => i.id === s.selectedId);
  return item && item.metadata.status === 'ready' && item.metadata.url ? item : null;
}

/** Événements arrivés avant la réponse de video.import (ordre non garanti entre réponse et événements). */
const early = new Map<string, { status: VideoMetadata['status']; progress: number; metadata?: VideoMetadata; message?: string }>();

function upsert(id: string, patch: Partial<VideoImportItem> & { status?: VideoMetadata['status'] }) {
  useVideoImports.setState((s) => ({
    items: s.items.map((i) =>
      i.id !== id
        ? i
        : {
            ...i,
            ...(patch.progress !== undefined ? { progress: patch.progress } : {}),
            ...(patch.message !== undefined ? { message: patch.message } : {}),
            metadata: { ...i.metadata, ...patch.metadata, ...(patch.status ? { status: patch.status } : {}) },
          },
    ),
  }));
}

/** Notification système quand une conversion se termine alors que l'application n'a pas le focus. */
function notifyDone(item: VideoImportItem, ok: boolean) {
  if (bridge.runtime !== 'jcef' || document.hasFocus()) return;
  void bridge
    .call('notify.show', {
      title: ok ? 'Vidéo prête' : 'Import vidéo en échec',
      body: ok ? `« ${item.metadata.name} » est convertie et prête à l'analyse.` : `« ${item.metadata.name} » n'a pas pu être convertie.`,
      level: ok ? 'success' : 'error',
    })
    .catch(() => undefined);
}

let subscribed = false;
function subscribe() {
  if (subscribed) return;
  subscribed = true;
  bridge.onEvent((e) => {
    if (e.type !== 'video.progress') return;
    const p = e.payload;
    const known = useVideoImports.getState().items.find((i) => i.id === p.id);
    if (!known) {
      early.set(p.id, p);
      return;
    }
    upsert(p.id, { status: p.status, progress: p.progress, ...(p.metadata ? { metadata: p.metadata } : {}), ...(p.message ? { message: p.message } : {}) });
    if (p.status !== 'processing') {
      const done = useVideoImports.getState().items.find((i) => i.id === p.id);
      if (done) notifyDone(done, p.status === 'ready');
    }
  });
}

/**
 * Ouvre la boîte de dialogue, puis importe la vidéo choisie. Renvoie l'identifiant de l'import,
 * ou null si l'utilisateur a annulé. Une erreur est conservée dans l'état (error).
 */
export async function startVideoImport(): Promise<string | null> {
  subscribe();
  const state = useVideoImports.getState();
  if (state.busy) return null;
  useVideoImports.setState({ busy: true, error: null });
  try {
    const files = await bridge.openFile({ accept: VIDEO_ACCEPT, multiple: false });
    const file = files[0];
    if (!file) return null;
    const r = await bridge.call('video.import', { source: file.handle }, 120_000);
    const pending = early.get(r.id);
    early.delete(r.id);
    const item: VideoImportItem = {
      id: r.id,
      metadata: pending?.metadata ?? { ...r.metadata, ...(pending ? { status: pending.status } : {}) },
      progress: pending?.progress ?? (r.metadata.status === 'ready' ? 1 : 0),
      ...(pending?.message ? { message: pending.message } : {}),
    };
    useVideoImports.setState((s) => ({ items: [item, ...s.items], selectedId: r.id }));
    return r.id;
  } catch (e) {
    const message = e instanceof BridgeError ? e.message : 'Import impossible';
    useVideoImports.setState({ error: message });
    return null;
  } finally {
    useVideoImports.setState({ busy: false });
  }
}

/** Marque un import comme envoyé au serveur (bibliothèque de l'équipe). */
export function markUploaded(id: string, videoId: string) {
  useVideoImports.setState((s) => ({ items: s.items.map((i) => (i.id === id ? { ...i, uploadedAs: videoId } : i)) }));
}

/** Pour les tests. */
export function resetVideoImports() {
  early.clear();
  useVideoImports.setState({ items: [], selectedId: null, busy: false, error: null });
}
