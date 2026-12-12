/**
 * Éditeur d'annotations (F-VID-08) : transformations pures du document (surimpressions, images-clés,
 * marqueurs), testées à part. Les règles définitives (bornes, ordre, doublons) sont revérifiées par le serveur.
 */
import type { Overlay } from '@/engine/overlay';
import { normalizeKeyframes, type Keyframe } from '@/engine/timeline';
import type { AnnotationInput, AnnotationView, Caption, Marker, OverlayKind, OverlayStyle } from './videoApi';

export interface EditableOverlay {
  id: string;
  type: 'point' | 'curve';
  color: string;
  size: number;
  label?: string | undefined;
  style?: OverlayStyle | undefined;
  kind?: OverlayKind | undefined;
  reveal?: 'progressive' | 'full' | undefined;
  keyframes: Keyframe[];
}

export interface AnnotationDoc {
  title: string;
  interpolation: 'smooth' | 'linear';
  overlays: EditableOverlay[];
  markers: Marker[];
  /** Piste de commentaire (F-VID-09) */
  commentary: { mediaId: string | null; offset: number };
  /** Sous-titres pédagogiques triés par début */
  captions: Caption[];
}

export const PALETTE = ['#5b9bff', '#f0445c', '#facc15', '#16a34a', '#ff7a00', '#a855f7', '#ffffff'];

/** Style par défaut selon le type de tracé (F-VID-04). */
export const KIND_STYLE: Record<OverlayKind, OverlayStyle> = { movement: 'arrow', pass: 'dashed', dribble: 'arrow', run: 'dashed' };

let n = 0;
export const localId = () => `o${Date.now().toString(36)}${(n++).toString(36)}`;

export const emptyDoc = (title = 'Nouvelle analyse'): AnnotationDoc => ({ title, interpolation: 'smooth', overlays: [], markers: [], commentary: { mediaId: null, offset: 0 }, captions: [] });

export function docOf(v: AnnotationView): AnnotationDoc {
  return {
    title: v.title,
    interpolation: v.interpolation,
    overlays: v.overlays.map((o) => ({
      id: o.id, type: o.type, color: o.color, size: o.size, label: o.label ?? undefined, style: o.style ?? undefined,
      kind: o.kind ?? undefined, reveal: o.reveal ?? undefined, keyframes: o.keyframes,
    })),
    markers: v.markers,
    commentary: { mediaId: v.commentaryMediaId ?? null, offset: v.commentaryOffset ?? 0 },
    captions: v.captions ?? [],
  };
}

/** Surimpressions pour le moteur de rendu commun. */
export function toOverlays(doc: AnnotationDoc): Overlay[] {
  return doc.overlays.map((o) => ({
    id: o.id, type: o.type, color: o.color, size: o.size, keyframes: o.keyframes,
    ...(o.label ? { label: o.label } : {}), ...(o.style ? { style: o.style } : {}), ...(o.kind ? { kind: o.kind } : {}),
    ...(o.reveal ? { reveal: o.reveal } : {}),
  }));
}

export function toInput(doc: AnnotationDoc, version?: number): AnnotationInput {
  const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;
  return {
    title: doc.title.trim() || 'Analyse',
    interpolation: doc.interpolation,
    ...(version !== undefined ? { version } : {}),
    overlays: doc.overlays.filter((o) => o.keyframes.length > 0).map((o) => ({
      type: o.type, color: o.color, size: o.size, keyframes: o.keyframes.map((k) => ({ x: round(k.x, 5), y: round(k.y, 5), t: round(k.t, 4) })),
      ...(o.label ? { label: o.label.slice(0, 40) } : {}), ...(o.style ? { style: o.style } : {}),
      ...(o.kind ? { kind: o.kind } : {}), ...(o.reveal ? { reveal: o.reveal } : {}),
    })),
    markers: doc.markers.map((m) => ({ t: round(m.t, 4), label: m.label.slice(0, 60), ...(m.color ? { color: m.color } : {}) })),
    ...(doc.commentary.mediaId ? { commentaryMediaId: doc.commentary.mediaId, commentaryOffset: round(doc.commentary.offset, 3) } : {}),
    captions: doc.captions.map((c) => ({ start: round(c.start, 3), end: round(c.end, 3), text: c.text.trim().slice(0, 200) })),
  };
}

export function addOverlay(doc: AnnotationDoc, type: 'point' | 'curve'): { doc: AnnotationDoc; id: string } {
  const id = localId();
  const count = doc.overlays.filter((o) => o.type === type).length;
  const color = PALETTE[doc.overlays.length % PALETTE.length] as string;
  const o: EditableOverlay = type === 'point'
    ? { id, type, color, size: 22, label: `Joueur ${count + 1}`, keyframes: [] }
    : { id, type, color, size: 4, label: `Trajectoire ${count + 1}`, kind: 'movement', style: 'arrow', reveal: 'progressive', keyframes: [] };
  return { doc: { ...doc, overlays: [...doc.overlays, o] }, id };
}

export const updateOverlay = (doc: AnnotationDoc, id: string, patch: Partial<EditableOverlay>): AnnotationDoc =>
  ({ ...doc, overlays: doc.overlays.map((o) => (o.id === id ? { ...o, ...patch } : o)) });

export const removeOverlay = (doc: AnnotationDoc, id: string): AnnotationDoc => ({ ...doc, overlays: doc.overlays.filter((o) => o.id !== id) });

/**
 * Pose une image-clé à l'instant t. Une image-clé à moins d'une demi-image (`tolerance`) est déplacée
 * au lieu d'être dupliquée : on corrige une position image par image sans créer de doublon.
 */
export function placeKeyframe(doc: AnnotationDoc, id: string, x: number, y: number, t: number, tolerance: number): AnnotationDoc {
  return {
    ...doc,
    overlays: doc.overlays.map((o) => {
      if (o.id !== id) return o;
      const near = o.keyframes.find((k) => Math.abs(k.t - t) <= tolerance);
      const k: Keyframe = { x: clamp(x), y: clamp(y), t: near ? near.t : Math.max(0, t) };
      return { ...o, keyframes: normalizeKeyframes([...o.keyframes.filter((q) => q !== near), k]) };
    }),
  };
}

export function removeKeyframe(doc: AnnotationDoc, id: string, t: number): AnnotationDoc {
  return updateOverlayKeyframes(doc, id, (ks) => ks.filter((k) => k.t !== t));
}

function updateOverlayKeyframes(doc: AnnotationDoc, id: string, fn: (k: Keyframe[]) => Keyframe[]): AnnotationDoc {
  return { ...doc, overlays: doc.overlays.map((o) => (o.id === id ? { ...o, keyframes: fn(o.keyframes) } : o)) };
}

export function addMarker(doc: AnnotationDoc, t: number, label: string, color?: string): AnnotationDoc {
  const markers = [...doc.markers, { t: Math.max(0, t), label: label.trim() || 'Repère', ...(color ? { color } : {}) }].sort((a, b) => a.t - b.t);
  return { ...doc, markers };
}

export const removeMarker = (doc: AnnotationDoc, index: number): AnnotationDoc => ({ ...doc, markers: doc.markers.filter((_, i) => i !== index) });

/** Problèmes bloquants avant l'enregistrement (le serveur refuserait). */
export function problems(doc: AnnotationDoc): string[] {
  const out: string[] = [];
  for (const o of doc.overlays) {
    if (o.type === 'curve' && o.keyframes.length === 1) out.push(`« ${o.label ?? 'Trajectoire'} » : une courbe demande au moins deux images-clés.`);
  }
  for (const c of doc.captions) {
    if (!c.text.trim()) out.push('Un sous-titre est vide.');
    else if (c.end <= c.start) out.push(`Sous-titre « ${c.text} » : la fin doit suivre le début.`);
  }
  return out;
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));

// ------------------------------------------------------------------ Sous-titres pédagogiques (F-VID-09)

const byStart = (l: Caption[]) => [...l].sort((a, b) => a.start - b.start);

export function addCaption(doc: AnnotationDoc, start: number, text: string, duration = 3): AnnotationDoc {
  const s = Math.max(0, start);
  return { ...doc, captions: byStart([...doc.captions, { start: s, end: s + duration, text }]) };
}

export function updateCaption(doc: AnnotationDoc, index: number, patch: Partial<Caption>): AnnotationDoc {
  return { ...doc, captions: byStart(doc.captions.map((c, i) => (i === index ? { ...c, ...patch } : c))) };
}

export const removeCaption = (doc: AnnotationDoc, index: number): AnnotationDoc => ({ ...doc, captions: doc.captions.filter((_, i) => i !== index) });

/** Sous-titres visibles à l'instant t (plusieurs peuvent se chevaucher). */
export function captionsAt(captions: readonly Caption[], t: number): Caption[] {
  return captions.filter((c) => t >= c.start && t < c.end);
}

/**
 * Position attendue de la piste de commentaire pour l'instant vidéo t, ou null si le son ne doit pas jouer.
 * Le lecteur corrige l'écart quand il dépasse une tolérance (dérive de lecture, changement de vitesse, déplacement).
 */
export function commentaryTime(t: number, offset: number, audioDuration: number): number | null {
  const a = t - offset;
  if (a < 0 || (Number.isFinite(audioDuration) && audioDuration > 0 && a >= audioDuration)) return null;
  return a;
}
