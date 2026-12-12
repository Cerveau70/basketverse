/** Appels de l'API du module vidéo (F-VID-01 à 08). Contrôles (type, taille, quota, consentement) faits par le serveur. */
import { api, apiUpload } from '@/api/client';
import type { Keyframe } from '@/engine/timeline';

export interface VideoView {
  id: string;
  teamId: string;
  title: string;
  originalName: string | null;
  contentType: 'video/mp4' | 'video/webm';
  sizeBytes: number;
  durationMs: number | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  createdAt: string;
  annotationCount: number;
  editable: boolean;
}

export interface Usage {
  usedBytes: number;
  quotaBytes: number;
  maxFileBytes: number;
}

export type OverlayStyle = 'solid' | 'dashed' | 'arrow';
export type OverlayKind = 'movement' | 'pass' | 'dribble' | 'run';

export interface OverlayView {
  id: string;
  type: 'point' | 'curve';
  color: string;
  size: number;
  label?: string | null | undefined;
  style?: OverlayStyle | null | undefined;
  kind?: OverlayKind | null | undefined;
  reveal?: 'progressive' | 'full' | null | undefined;
  keyframes: Keyframe[];
}

export interface Marker {
  t: number;
  label: string;
  color?: string | null | undefined;
}

export interface AnnotationView {
  id: string;
  mediaId: string;
  authorId: string | null;
  title: string;
  interpolation: 'smooth' | 'linear';
  version: number;
  updatedAt: string;
  editable: boolean;
  overlays: OverlayView[];
  markers: Marker[];
  /** Piste de commentaire (F-VID-09) : son de l'équipe, décalé de commentaryOffset secondes par rapport à la vidéo. */
  commentaryMediaId: string | null;
  commentaryOffset: number;
  captions: Caption[];
}

/** Sous-titre pédagogique affiché de start à end (secondes de la vidéo). */
export interface Caption {
  start: number;
  end: number;
  text: string;
}

export interface AnnotationInput {
  title: string;
  interpolation: 'smooth' | 'linear';
  version?: number;
  overlays: Omit<OverlayView, 'id'>[];
  markers: Marker[];
  commentaryMediaId?: string | undefined;
  commentaryOffset?: number | undefined;
  captions?: Caption[] | undefined;
}

export type MediaKind = 'VIDEO' | 'AUDIO' | 'IMAGE';

export interface MediaView {
  id: string;
  kind: MediaKind;
  title: string;
  contentType: string;
  sizeBytes: number;
  durationMs: number | null;
  createdAt: string;
}

export interface UploadMeta {
  title: string;
  fileName: string;
  consent: boolean;
  durationMs?: number | undefined;
  width?: number | undefined;
  height?: number | undefined;
  fps?: number | undefined;
}

const json = (body: unknown): RequestInit => ({ body: JSON.stringify(body) });

export const videoApi = {
  list: (teamId: string) => api<VideoView[]>(`/teams/${teamId}/videos`),
  usage: (teamId: string) => api<Usage>(`/teams/${teamId}/videos/usage`),
  get: (id: string) => api<VideoView>(`/videos/${id}`),
  rename: (id: string, title: string) => api<VideoView>(`/videos/${id}`, { method: 'PUT', ...json({ title }) }),
  remove: (id: string) => api<void>(`/videos/${id}`, { method: 'DELETE' }),
  streamUrl: (id: string) => api<{ url: string; expiresAt: string }>(`/videos/${id}/stream-url`),
  upload: (teamId: string, file: Blob, contentType: string, meta: UploadMeta, onProgress: (f: number) => void, signal?: AbortSignal) => {
    const q = new URLSearchParams({ title: meta.title, consent: String(meta.consent), fileName: meta.fileName });
    if (meta.durationMs) q.set('durationMs', String(Math.round(meta.durationMs)));
    if (meta.width) q.set('width', String(meta.width));
    if (meta.height) q.set('height', String(meta.height));
    if (meta.fps) q.set('fps', String(meta.fps));
    return apiUpload<VideoView>(`/teams/${teamId}/videos?${q.toString()}`, file, contentType, onProgress, signal);
  },

  media: (teamId: string, kind: MediaKind) => api<MediaView[]>(`/teams/${teamId}/media?kind=${kind}`),
  uploadMedia: (teamId: string, kind: 'AUDIO' | 'IMAGE', file: Blob, contentType: string, meta: { title: string; fileName: string; durationMs?: number | undefined },
    onProgress: (f: number) => void = () => undefined) => {
    const q = new URLSearchParams({ kind, title: meta.title, consent: 'true', fileName: meta.fileName });
    if (meta.durationMs) q.set('durationMs', String(Math.round(meta.durationMs)));
    return apiUpload<MediaView>(`/teams/${teamId}/media?${q.toString()}`, file, contentType || 'application/octet-stream', onProgress);
  },

  annotations: (videoId: string) => api<AnnotationView[]>(`/videos/${videoId}/annotations`),
  createAnnotation: (videoId: string, input: AnnotationInput) =>
    api<AnnotationView>(`/videos/${videoId}/annotations`, { method: 'POST', ...json(input) }),
  updateAnnotation: (id: string, input: AnnotationInput) => api<AnnotationView>(`/annotations/${id}`, { method: 'PUT', ...json(input) }),
  removeAnnotation: (id: string) => api<void>(`/annotations/${id}`, { method: 'DELETE' }),
};

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Go`;
  if (bytes >= 1024 ** 2) return `${Math.round(bytes / 1024 ** 2)} Mo`;
  if (bytes <= 0) return "0 Ko";
  return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
}

/** mm:ss,cc (ou h:mm:ss au-delà d'une heure). */
export function formatTime(s: number, cents = true): string {
  if (!Number.isFinite(s) || s < 0) s = 0;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const ss = cents ? sec.toFixed(2).padStart(5, '0').replace('.', ',') : String(Math.floor(sec)).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** Le lecteur de cette application sait-il lire ce type ? (le Chromium du desktop ne lit pas le H.264) */
export function canPlay(contentType: string): boolean {
  const v = document.createElement('video');
  const probe = contentType === 'video/webm' ? 'video/webm; codecs="vp9"' : 'video/mp4; codecs="avc1.42E01E"';
  return v.canPlayType(probe) !== '' || (contentType === 'video/webm' && v.canPlayType('video/webm; codecs="vp8"') !== '');
}
