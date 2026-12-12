import { describe, expect, it } from 'vitest';
import { bitrateFor, captionsAt, chunkRanges, clampSegment, exportSize, MAX_EXPORT_SECONDS, pickMimeType } from './videoExport';

describe('export de la vidéo annotée — calculs', () => {
  it('garde le rapport d’aspect avec des dimensions paires', () => {
    expect(exportSize(3840, 2160, 1920)).toEqual({ width: 1920, height: 1080 });
    expect(exportSize(1281, 721, 1920)).toEqual({ width: 1280, height: 720 });
    expect(exportSize(1280, 720, 720)).toEqual({ width: 720, height: 406 });
  });

  it('borne la séquence', () => {
    expect(clampSegment(-5, 30, 24)).toEqual({ from: 0, to: 24 });
    expect(clampSegment(10, 10.5, 24)).toBeNull();
    expect(clampSegment(0, MAX_EXPORT_SECONDS + 10, 3600)).toBeNull();
  });

  it('découpe le fichier en morceaux', () => {
    expect(chunkRanges(10, 4)).toEqual([[0, 4], [4, 8], [8, 10]]);
    expect(chunkRanges(0, 4)).toEqual([[0, 0]]);
  });

  it('choisit le meilleur format disponible', () => {
    expect(pickMimeType((t) => t.includes('vp8'))).toBe('video/webm;codecs=vp8,opus');
    expect(pickMimeType(() => false)).toBe('');
    expect(bitrateFor(1920, 1080)).toBe(8_294_400);
  });

  it('affiche les sous-titres de l’instant', () => {
    const caps = [{ start: 1, end: 3, text: 'Écran' }, { start: 2, end: 4, text: 'Roll' }];
    expect(captionsAt(caps, 2.5)).toEqual(['Écran', 'Roll']);
    expect(captionsAt(caps, 3)).toEqual(['Roll']);
  });
});
