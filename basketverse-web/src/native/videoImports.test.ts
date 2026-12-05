import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EventMessage, VideoMetadata } from '@/bridge/protocol';

const listeners = new Set<(e: EventMessage) => void>();
const mocks = vi.hoisted(() => ({ openFile: vi.fn(), call: vi.fn() }));

vi.mock('@/bridge/client', () => ({
  bridge: {
    runtime: 'browser',
    openFile: mocks.openFile,
    call: mocks.call,
    onEvent: (l: (e: EventMessage) => void) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
  },
}));

const { resetVideoImports, selectedReadyVideo, startVideoImport, useVideoImports } = await import('./videoImports');
const { BridgeError } = await import('@/bridge/protocol');

const ID = '4f1c2b3a-0000-4000-8000-000000000001';
const base: VideoMetadata = { name: 'match.mp4', sizeBytes: 10, status: 'processing', transcoded: true, durationMs: 1000 };

function emit(payload: Extract<EventMessage, { type: 'video.progress' }>['payload']) {
  listeners.forEach((l) => l({ v: 1, id: 'abcdef12-3456', kind: 'event', type: 'video.progress', payload }));
}

describe('import vidéo', () => {
  beforeEach(() => {
    resetVideoImports();
    mocks.openFile.mockReset().mockResolvedValue([{ handle: 'h-1', name: 'match.mp4', size: 10, mime: 'video/mp4', url: 'u' }]);
    mocks.call.mockReset();
  });

  it('suit la conversion jusqu’à « prête » puis sélectionne la vidéo', async () => {
    mocks.call.mockResolvedValue({ id: ID, metadata: base });
    expect(await startVideoImport()).toBe(ID);
    expect(mocks.call).toHaveBeenCalledWith('video.import', { source: 'h-1' }, 120_000);
    expect(selectedReadyVideo(useVideoImports.getState())).toBeNull();

    emit({ id: ID, status: 'processing', progress: 0.5 });
    expect(useVideoImports.getState().items[0]?.progress).toBe(0.5);

    emit({ id: ID, status: 'ready', progress: 1, metadata: { ...base, status: 'ready', url: 'http://127.0.0.1/local-media/x', videoCodec: 'vp9' } });
    const ready = selectedReadyVideo(useVideoImports.getState());
    expect(ready?.metadata.url).toBe('http://127.0.0.1/local-media/x');
    expect(ready?.metadata.videoCodec).toBe('vp9');
  });

  it('prend en compte un événement arrivé avant la réponse', async () => {
    mocks.call.mockImplementation(async () => {
      emit({ id: ID, status: 'processing', progress: 0.2 });
      return { id: ID, metadata: base };
    });
    await startVideoImport();
    expect(useVideoImports.getState().items[0]?.progress).toBe(0.2);
  });

  it('annulation de la boîte de dialogue : rien n’est importé', async () => {
    mocks.openFile.mockResolvedValue([]);
    expect(await startVideoImport()).toBeNull();
    expect(mocks.call).not.toHaveBeenCalled();
    expect(useVideoImports.getState().items).toHaveLength(0);
  });

  it('format refusé par JavaFX : message conservé pour l’affichage', async () => {
    mocks.call.mockRejectedValue(new BridgeError('INVALID_PAYLOAD', 'Format non pris en charge : MP4 (H.264) ou WebM attendu'));
    expect(await startVideoImport()).toBeNull();
    expect(useVideoImports.getState().error).toContain('MP4');
    expect(useVideoImports.getState().busy).toBe(false);
  });

  it('échec de conversion signalé', async () => {
    mocks.call.mockResolvedValue({ id: ID, metadata: base });
    await startVideoImport();
    emit({ id: ID, status: 'failed', progress: 0.3, message: 'La conversion de la vidéo a échoué' });
    const item = useVideoImports.getState().items[0];
    expect(item?.metadata.status).toBe('failed');
    expect(item?.message).toContain('échoué');
  });
});
