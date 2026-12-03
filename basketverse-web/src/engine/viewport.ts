/**
 * Transformation de vue partagée par la vidéo et ses surimpressions (F-VID-06/07).
 *
 * Écran = translate(tx, ty) · scale(scale) · contenu. Le contenu occupe `content`
 * (rectangle de la vidéo à l'échelle 1, letterbox compris) dans la scène.
 */

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface Viewport {
  readonly scale: number;
  readonly tx: number;
  readonly ty: number;
}

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 8;
export const IDENTITY: Viewport = { scale: 1, tx: 0, ty: 0 };

/** Rectangle « contain » d'un média de taille (mw, mh) dans une scène (sw, sh). */
export function containRect(sw: number, sh: number, mw: number, mh: number): Rect {
  if (mw <= 0 || mh <= 0 || sw <= 0 || sh <= 0) return { x: 0, y: 0, width: sw, height: sh };
  const s = Math.min(sw / mw, sh / mh);
  const width = mw * s;
  const height = mh * s;
  return { x: (sw - width) / 2, y: (sh - height) / 2, width, height };
}

/** Coordonnées normalisées du média → pixels écran de la scène. */
export function mediaToScreen(vp: Viewport, content: Rect, nx: number, ny: number): { x: number; y: number } {
  return {
    x: vp.tx + vp.scale * (content.x + nx * content.width),
    y: vp.ty + vp.scale * (content.y + ny * content.height),
  };
}

/** Pixels écran → coordonnées normalisées du média (pour l'éditeur d'annotations, F-VID-08). */
export function screenToMedia(vp: Viewport, content: Rect, sx: number, sy: number): { x: number; y: number } {
  return {
    x: ((sx - vp.tx) / vp.scale - content.x) / content.width,
    y: ((sy - vp.ty) / vp.scale - content.y) / content.height,
  };
}

/**
 * Empêche de sortir du média : à l'échelle s, le contenu agrandi doit couvrir la scène
 * dans chaque axe où il est plus grand qu'elle, sinon il reste centré.
 */
export function clampViewport(vp: Viewport, stage: { width: number; height: number }, content: Rect): Viewport {
  const scale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, vp.scale));
  const clampAxis = (t: number, stageLen: number, cStart: number, cLen: number): number => {
    const scaledLen = cLen * scale;
    if (scaledLen <= stageLen) return (stageLen - scaledLen) / 2 - cStart * scale;
    const min = stageLen - (cStart + cLen) * scale;
    const max = -cStart * scale;
    return Math.min(max, Math.max(min, t));
  };
  return {
    scale,
    tx: clampAxis(vp.tx, stage.width, content.x, content.width),
    ty: clampAxis(vp.ty, stage.height, content.y, content.height),
  };
}

/** Zoom de facteur `factor` centré sur le point écran (cx, cy) — molette, pincement. */
export function zoomAt(vp: Viewport, cx: number, cy: number, factor: number): Viewport {
  const scale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, vp.scale * factor));
  const k = scale / vp.scale;
  return { scale, tx: cx - (cx - vp.tx) * k, ty: cy - (cy - vp.ty) * k };
}

/** Déplacement libre (panoramique). */
export function panBy(vp: Viewport, dx: number, dy: number): Viewport {
  return { scale: vp.scale, tx: vp.tx + dx, ty: vp.ty + dy };
}

/** Zoom pour que le rectangle écran `r` (sélection au lasso) remplisse la scène. */
export function zoomToRect(vp: Viewport, stage: { width: number; height: number }, r: Rect): Viewport {
  if (r.width < 4 || r.height < 4) return vp;
  const factor = Math.min(stage.width / r.width, stage.height / r.height);
  const scale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, vp.scale * factor));
  // Centre du rectangle en coordonnées « contenu à l'échelle 1 »
  const cx = (r.x + r.width / 2 - vp.tx) / vp.scale;
  const cy = (r.y + r.height / 2 - vp.ty) / vp.scale;
  return { scale, tx: stage.width / 2 - cx * scale, ty: stage.height / 2 - cy * scale };
}
