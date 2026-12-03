import type { Overlay } from './overlay';
import { pathUntil, sampleAt, type Interpolation } from './timeline';
import { mediaToScreen, type Rect, type Viewport } from './viewport';

/**
 * Dessine les surimpressions à l'instant `t` (horloge du média) dans le repère écran.
 * Les tailles restent constantes à l'écran quel que soit le zoom (lisibilité),
 * les positions suivent la vue (F-VID-07).
 */
export function renderOverlays(
  ctx: CanvasRenderingContext2D,
  overlays: readonly Overlay[],
  t: number,
  vp: Viewport,
  content: Rect,
  interpolation: Interpolation,
  edgeTolerance = 0,
): void {
  const toScreen = (x: number, y: number) => mediaToScreen(vp, content, x, y);

  for (const o of overlays) {
    if (o.type === 'curve') {
      const lastT = o.keyframes.at(-1)?.t ?? 0;
      const pts = pathUntil(o.keyframes, o.reveal === 'full' ? lastT : t, 1 / 60, interpolation).map((p) => toScreen(p.x, p.y));
      if (pts.length < 2) continue;
      ctx.save();
      ctx.strokeStyle = o.color;
      ctx.lineWidth = o.size;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.setLineDash(o.style === 'dashed' ? [o.size * 3, o.size * 2.5] : []);
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
      if (o.style === 'arrow') {
        const a = pts.at(-1);
        // Direction prise quelques échantillons en arrière pour une flèche stable
        const b = pts[Math.max(0, pts.length - 6)];
        if (a && b && (a.x !== b.x || a.y !== b.y)) {
          const ang = Math.atan2(a.y - b.y, a.x - b.x);
          const len = 8 + o.size * 3;
          ctx.setLineDash([]);
          ctx.fillStyle = o.color;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(a.x - len * Math.cos(ang - 0.45), a.y - len * Math.sin(ang - 0.45));
          ctx.lineTo(a.x - len * Math.cos(ang + 0.45), a.y - len * Math.sin(ang + 0.45));
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  // Les points sont dessinés après les courbes pour rester au premier plan.
  for (const o of overlays) {
    if (o.type !== 'point') continue;
    const p = sampleAt(o.keyframes, t, interpolation, edgeTolerance);
    if (!p) continue;
    const s = toScreen(p.x, p.y);
    const r = o.size / 2;
    ctx.save();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.65)';
    ctx.beginPath();
    ctx.arc(s.x, s.y, r + 1.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = o.color;
    ctx.beginPath();
    ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
    ctx.stroke();
    if (o.label) {
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.textBaseline = 'middle';
      const w = ctx.measureText(o.label).width;
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      ctx.fillRect(s.x + r + 6, s.y - 10, w + 10, 20);
      ctx.fillStyle = o.color;
      ctx.fillText(o.label, s.x + r + 11, s.y);
    }
    ctx.restore();
  }
}
