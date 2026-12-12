/**
 * Carte de tirs (F-MAT-05, F-IMM-02) sur le demi-terrain d'attaque, tracé depuis le profil de sport. Tirs réussis :
 * ronds pleins ; manqués : croix (la forme porte l'information, pas seulement la couleur). Carte de chaleur en
 * option. En saisie, un clic place un tir ; le serveur en déduit la valeur (2 ou 3 points).
 */
import { useEffect, useMemo, useRef } from 'react';
import { courtShapes } from '@/engine/tactic/court';
import type { FieldSpec } from '@/engine/tactic/model';
import { heatGrid, paintHeat, toAttackingHalf } from '@/three/heat';

export interface ChartShot { id?: string; x: number; y: number; made: boolean; title?: string }

export function ShotChart({ field, shots, heat, onPlace, highlight }: {
  field: FieldSpec; shots: ChartShot[]; heat: boolean; onPlace?: ((x: number, y: number) => void) | undefined; highlight?: string | null;
}) {
  const L = field.lengthM, W = field.widthM;
  const shapes = useMemo(() => courtShapes(field), [field]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (!canvas.current) return;
    const cols = 140, rows = Math.round((140 * W) / (L / 2));
    paintHeat(canvas.current, heat ? heatGrid(shots, cols, rows, L, W) : new Float32Array(cols * rows), cols, rows);
  }, [shots, heat, L, W]);

  const place = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!onPlace || !svg.current) return;
    const p = svg.current.createSVGPoint();
    p.x = e.clientX; p.y = e.clientY;
    const m = p.matrixTransform(svg.current.getScreenCTM()!.inverse());
    if (m.x < L / 2 || m.x > L || m.y < 0 || m.y > W) return;
    onPlace(m.x / L, m.y / W);
  };

  return (
    <div className="relative w-full overflow-hidden rounded-lg bg-[#e9c79a]" style={{ aspectRatio: `${L / 2} / ${W}` }}>
      <canvas ref={canvas} className="absolute inset-0 h-full w-full" style={{ imageRendering: 'auto' }} aria-hidden />
      <svg ref={svg} viewBox={`${L / 2} 0 ${L / 2} ${W}`} className={`absolute inset-0 h-full w-full ${onPlace ? 'cursor-crosshair' : ''}`}
        onClick={place} role={onPlace ? 'button' : 'img'} aria-label={onPlace ? 'Cliquez sur le terrain pour placer le tir' : `Carte de ${shots.length} tirs`}>
        <g fill="none" stroke="#ffffff" strokeWidth={0.06} opacity={0.95}>
          {shapes.map((s, i) => {
            if (s.kind === 'rect') return <rect key={i} x={s.x} y={s.y} width={s.w} height={s.h} fill={s.fill ? 'rgba(201,90,12,0.35)' : 'none'} />;
            if (s.kind === 'circle') return <circle key={i} cx={s.x} cy={s.y} r={s.r} />;
            return <polyline key={i} points={s.points.join(' ')} strokeDasharray={s.dash ? '0.3 0.3' : undefined} />;
          })}
        </g>
        {shots.map((raw, i) => {
          const s = toAttackingHalf(raw);
          const x = s.x * L, y = s.y * W;
          const hl = highlight && raw.id === highlight;
          return (
            <g key={raw.id ?? i}>
              {raw.title && <title>{raw.title}</title>}
              {s.made
                ? <circle cx={x} cy={y} r={hl ? 0.32 : 0.22} fill="#16a34a" stroke="#ffffff" strokeWidth={0.06} />
                : <path d={`M${x - 0.2} ${y - 0.2}L${x + 0.2} ${y + 0.2}M${x + 0.2} ${y - 0.2}L${x - 0.2} ${y + 0.2}`} stroke="#111827" strokeWidth={hl ? 0.14 : 0.09} />}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function ShotLegend({ heat }: { heat: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
      <span className="inline-flex items-center gap-1.5"><svg width="12" height="12" aria-hidden><circle cx="6" cy="6" r="5" fill="#16a34a" stroke="#fff" /></svg>Réussi</span>
      <span className="inline-flex items-center gap-1.5"><svg width="12" height="12" aria-hidden><path d="M2 2L10 10M10 2L2 10" stroke="currentColor" strokeWidth="2" /></svg>Manqué</span>
      {heat && (
        <span className="inline-flex items-center gap-1.5">Fréquence des tirs
          <span className="h-2 w-20 rounded-full" style={{ background: 'linear-gradient(90deg, rgb(254,237,222), rgb(253,174,107), rgb(241,105,19), rgb(140,45,4))' }} />
        </span>
      )}
    </div>
  );
}
