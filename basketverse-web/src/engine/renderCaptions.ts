/**
 * Sous-titres pédagogiques (F-VID-09) peints dans l'image, en bas, le plus récent en dessous. Partagé par le
 * lecteur (captures, fiches PDF) et l'export de la vidéo annotée (F-VID-10) : même rendu partout.
 */
export function renderCaptions(ctx: CanvasRenderingContext2D, texts: readonly string[], w: number, h: number): void {
  if (!texts.length) return;
  const fontSize = Math.max(14, Math.min(28, w / 36));
  ctx.save();
  ctx.font = `600 ${fontSize}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let y = h - fontSize * 1.4;
  for (const text of [...texts].reverse()) {
    const width = Math.min(w - 24, ctx.measureText(text).width + fontSize * 1.2);
    ctx.fillStyle = 'rgba(0,0,0,0.72)';
    ctx.fillRect(w / 2 - width / 2, y - fontSize * 0.8, width, fontSize * 1.6);
    ctx.fillStyle = '#fff';
    ctx.fillText(text, w / 2, y, w - 36);
    y -= fontSize * 1.9;
  }
  ctx.restore();
}
