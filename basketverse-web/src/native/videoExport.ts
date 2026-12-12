/**
 * Export de la vidéo annotée (F-VID-10). Le rendu réutilise le moteur commun : chaque image de la vidéo est
 * peinte avec les surimpressions (renderOverlays) et les sous-titres (renderCaptions) au temps exact de l'image,
 * comme dans le lecteur. Le son d'origine et la piste de commentaire (F-VID-09) sont mixés. L'enregistrement
 * (MediaRecorder, WebM) se fait en temps réel ; le fichier est ensuite confié au pont : JavaFX l'enregistre dans
 * la boîte de dialogue native et le convertit en MP4 avec FFmpeg, ou le navigateur le télécharge en WebM.
 */
import { bridge } from '@/bridge/client';
import { BridgeError } from '@/bridge/protocol';
import type { Overlay } from '@/engine/overlay';
import { renderCaptions } from '@/engine/renderCaptions';
import { renderOverlays } from '@/engine/renderOverlays';
import type { Interpolation } from '@/engine/timeline';
import { commentaryTime } from '@/pages/video/annotationModel';
import { safeFileName } from './exports';

/** Largeur logique de mise en page : les tailles des surimpressions (en px écran) gardent les proportions du lecteur. */
export const LAYOUT_WIDTH = 1280;
/** Morceaux envoyés au pont : 32 Mo avant base64 (contrat : 48 millions de caractères au plus). */
export const CHUNK_BYTES = 32 * 1024 * 1024;
/** Durée maximale d'un export (s) : au-delà, exporter plusieurs séquences. */
export const MAX_EXPORT_SECONDS = 15 * 60;

export interface ExportCaption { start: number; end: number; text: string }

export interface RenderOptions {
  src: string;
  from: number;
  to: number;
  maxWidth: number;
  overlays: readonly Overlay[];
  interpolation: Interpolation;
  captions: readonly ExportCaption[];
  fps: number;
  sound: boolean;
  commentary: { src: string; offset: number } | null;
  onProgress: (fraction: number) => void;
  signal: AbortSignal;
}

// ------------------------------------------------------------------ Fonctions pures (testées)

/** Taille de sortie : largeur paire au plus `maxWidth`, rapport d'aspect conservé. */
export function exportSize(width: number, height: number, maxWidth: number): { width: number; height: number } {
  const w = Math.max(2, Math.floor(Math.min(width, maxWidth) / 2) * 2);
  const h = Math.max(2, Math.round((height * w) / width / 2) * 2);
  return { width: w, height: h };
}

/** Séquence valide : bornée par la vidéo, au moins 1 s, au plus MAX_EXPORT_SECONDS. */
export function clampSegment(from: number, to: number, duration: number): { from: number; to: number } | null {
  const a = Math.max(0, Math.min(from, duration));
  const b = Math.max(0, Math.min(to, duration));
  if (b - a < 1 || b - a > MAX_EXPORT_SECONDS) return null;
  return { from: a, to: b };
}

/** Découpage d'un fichier en morceaux [début, fin[. */
export function chunkRanges(size: number, chunk = CHUNK_BYTES): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < size; i += chunk) out.push([i, Math.min(size, i + chunk)]);
  return out.length ? out : [[0, 0]];
}

/** Format d'enregistrement : VP9 + Opus si possible, sinon VP8, sinon WebM par défaut. */
export function pickMimeType(isSupported: (t: string) => boolean): string {
  for (const t of ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']) if (isSupported(t)) return t;
  return '';
}

/** Débit vidéo visé selon la résolution (bonne qualité d'analyse, fichier raisonnable). */
export function bitrateFor(width: number, height: number): number {
  return Math.round(Math.min(12_000_000, Math.max(2_500_000, width * height * 4)));
}

/** Sous-titres affichés à l'instant t. */
export function captionsAt(captions: readonly ExportCaption[], t: number): string[] {
  return captions.filter((c) => t >= c.start && t < c.end).map((c) => c.text);
}

// ------------------------------------------------------------------ Rendu

function once(target: EventTarget, event: string, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(new DOMException('Export annulé', 'AbortError'));
    target.addEventListener(event, () => { signal.removeEventListener('abort', onAbort); resolve(); }, { once: true });
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Rend la séquence [from, to] en WebM. À appeler directement depuis un clic : le contexte audio et la lecture
 * démarrent pendant l'activation de l'utilisateur. La fenêtre doit rester visible pendant l'export.
 */
export async function renderAnnotatedVideo(o: RenderOptions): Promise<Blob> {
  if (typeof MediaRecorder === 'undefined' || !('captureStream' in HTMLCanvasElement.prototype)) {
    throw new Error('Ce navigateur ne sait pas enregistrer une vidéo (MediaRecorder indisponible).');
  }
  const audio = new AudioContext();
  const video = document.createElement('video');
  video.crossOrigin = 'anonymous';
  video.preload = 'auto';
  video.playsInline = true;
  video.src = o.src;
  const comment = o.commentary ? Object.assign(document.createElement('audio'), { crossOrigin: 'anonymous', preload: 'auto', src: o.commentary.src }) : null;
  const cleanup: (() => void)[] = [() => { video.pause(); video.removeAttribute('src'); video.load(); }, () => void audio.close()];
  try {
    if (video.readyState < 1) await once(video, 'loadedmetadata', o.signal);
    const size = exportSize(video.videoWidth || 1280, video.videoHeight || 720, o.maxWidth);
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d')!;
    const scale = size.width / LAYOUT_WIDTH;
    const layout = { x: 0, y: 0, width: LAYOUT_WIDTH, height: size.height / scale };
    const vp = { scale: 1, tx: 0, ty: 0 };

    // Son : vidéo d'origine et commentaire mixés dans une piste (sans sortie sur les haut-parleurs)
    const dest = audio.createMediaStreamDestination();
    if (o.sound) audio.createMediaElementSource(video).connect(dest);
    if (comment) {
      if (comment.readyState < 1) await once(comment, 'loadedmetadata', o.signal);
      audio.createMediaElementSource(comment).connect(dest);
      cleanup.push(() => comment.pause());
    }
    const tracks = [...canvas.captureStream(o.fps > 0 ? Math.min(60, o.fps) : 30).getVideoTracks()];
    if (o.sound || comment) tracks.push(...dest.stream.getAudioTracks());
    const mimeType = pickMimeType((t) => MediaRecorder.isTypeSupported(t));
    const recorder = new MediaRecorder(new MediaStream(tracks), { ...(mimeType ? { mimeType } : {}), videoBitsPerSecond: bitrateFor(size.width, size.height), audioBitsPerSecond: 160_000 });
    const parts: Blob[] = [];
    recorder.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };

    video.currentTime = o.from;
    await once(video, 'seeked', o.signal);

    const paint = (t: number) => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, size.width, size.height);
      ctx.drawImage(video, 0, 0, size.width, size.height);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      renderOverlays(ctx, o.overlays, t, vp, layout, o.interpolation, 0.5 / (o.fps || 30));
      renderCaptions(ctx, captionsAt(o.captions, t), layout.width, layout.height);
      o.onProgress(Math.min(1, Math.max(0, (t - o.from) / (o.to - o.from))));
    };
    paint(o.from);

    const done = new Promise<void>((resolve, reject) => {
      recorder.onstop = () => resolve();
      recorder.onerror = () => reject(new Error('Enregistrement interrompu'));
    });
    const syncCommentary = () => {
      if (!comment || !o.commentary) return;
      const target = commentaryTime(video.currentTime, o.commentary.offset, comment.duration);
      if (target === null) { if (!comment.paused) comment.pause(); return; }
      if (Math.abs(comment.currentTime - target) > 0.15) comment.currentTime = target;
      if (comment.paused) void comment.play().catch(() => undefined);
    };

    recorder.start(1000);
    await audio.resume();
    await video.play();
    await new Promise<void>((resolve, reject) => {
      const finish = () => resolve();
      o.signal.addEventListener('abort', () => reject(new DOMException('Export annulé', 'AbortError')), { once: true });
      const step = (t: number) => {
        if (o.signal.aborted) return;
        if (t >= o.to || video.ended) { paint(Math.min(t, o.to)); finish(); return; }
        paint(t);
        syncCommentary();
      };
      const hasVfc = typeof (video as { requestVideoFrameCallback?: unknown }).requestVideoFrameCallback === 'function';
      if (hasVfc) {
        const onFrame: VideoFrameRequestCallback = (_now, meta) => { step(meta.mediaTime); if (meta.mediaTime < o.to && !video.ended && !o.signal.aborted) video.requestVideoFrameCallback(onFrame); };
        video.requestVideoFrameCallback(onFrame);
        video.addEventListener('ended', finish, { once: true });
        const guard = window.setInterval(() => { if (video.currentTime >= o.to) { window.clearInterval(guard); finish(); } }, 100);
        cleanup.push(() => window.clearInterval(guard));
      } else {
        const loop = () => { step(video.currentTime); if (video.currentTime < o.to && !video.ended && !o.signal.aborted) requestAnimationFrame(loop); };
        requestAnimationFrame(loop);
      }
    });
    video.pause();
    comment?.pause();
    recorder.stop();
    await done;
    o.onProgress(1);
    return new Blob(parts, { type: 'video/webm' });
  } finally {
    for (const c of cleanup) { try { c(); } catch { /* déjà libéré */ } }
  }
}

// ------------------------------------------------------------------ Enregistrement

async function base64(blob: Blob): Promise<string> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
}

/**
 * Confie le fichier au pont par morceaux. Desktop : boîte de dialogue native, conversion MP4 par FFmpeg.
 * Navigateur : téléchargement WebM. Renvoie le nom du fichier écrit, ou null si l'utilisateur a annulé.
 */
export async function saveVideoExport(blob: Blob, name: string, format: 'webm' | 'mp4', onSend?: (fraction: number) => void): Promise<string | null> {
  const exportId = `exp-${crypto.randomUUID()}`;
  const ranges = chunkRanges(blob.size);
  try {
    let path: string | undefined;
    for (let i = 0; i < ranges.length; i++) {
      const [a, b] = ranges[i]!;
      const last = i === ranges.length - 1;
      const r = await bridge.call('video.export', { exportId, index: i, last, chunk: await base64(blob.slice(a, b)), format, suggestedName: safeFileName(name) },
        last ? 600_000 : 120_000);
      onSend?.((i + 1) / ranges.length);
      path = r.path;
    }
    return path ?? null;
  } catch (e) {
    if (e instanceof BridgeError && e.code === 'CANCELLED') return null;
    throw e;
  }
}
