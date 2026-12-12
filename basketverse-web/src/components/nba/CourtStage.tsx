/** Parquet en perspective : lignes réelles du profil de sport, raquette bleue, panier. Fond des rotations et des systèmes. */
import { useId, useMemo, type ReactNode } from 'react';
import { courtShapes, type CourtMode, type CourtShape } from '@/engine/tactic/court';
import type { FieldSpec } from '@/engine/tactic/model';
import { cn } from '@/lib/utils';
import { projector, STAGE, toPath, type Projector } from './courtProjection';

/** Contour d'une forme du terrain, découpé pour suivre la perspective. */
function outline(s: CourtShape, f: FieldSpec, p: Projector): string {
  const at = (x: number, y: number) => p(x / f.lengthM, y / f.widthM);
  if (s.kind === 'line') {
    const pts = [];
    for (let i = 0; i + 1 < s.points.length; i += 2) pts.push(at(s.points[i]!, s.points[i + 1]!));
    return toPath(pts);
  }
  if (s.kind === 'circle') {
    return toPath(Array.from({ length: 40 }, (_, i) => at(s.x + s.r * Math.cos((i / 40) * 2 * Math.PI), s.y + s.r * Math.sin((i / 40) * 2 * Math.PI))), true);
  }
  return toPath([at(s.x, s.y), at(s.x + s.w, s.y), at(s.x + s.w, s.y + s.h), at(s.x, s.y + s.h)], true);
}

function inView(s: CourtShape, f: FieldSpec, mode: CourtMode): boolean {
  if (mode === 'FULL') return true;
  const mid = f.lengthM / 2 - 0.01;
  if (s.kind === 'line') return s.points.every((v, i) => i % 2 === 1 || v >= mid);
  return s.kind === 'rect' && s.w < f.lengthM && s.x >= mid;
}

/** Panier debout : poteau, planche, cercle et filet. */
function Hoop({ p, mode, side }: { p: Projector; mode: CourtMode; side: 0 | 1 }) {
  if (mode === 'HALF') {
    const b = p(1 - 1.2 / 28, 0.5);
    return (
      <g transform={`translate(${b.x} ${b.y})`}>
        <path d="M0 -2 V-34" stroke="#0b1a33" strokeWidth="3.5" />
        <rect x="-21" y="-52" width="42" height="27" rx="1.5" fill="#f4f7fc" fillOpacity="0.92" stroke="#c9082a" strokeWidth="2" />
        <rect x="-7.5" y="-40" width="15" height="11" fill="none" stroke="#17408b" strokeWidth="1.5" />
        <path d="M-8 -26 L-4.5 -13 H4.5 L8 -26 M-4 -26 L2 -13 M4 -26 L-2 -13 M-6.6 -20 H6.6" fill="none" stroke="#fff" strokeWidth="1" />
        <ellipse cx="0" cy="-26" rx="8.5" ry="2.8" fill="none" stroke="#ff7a00" strokeWidth="2.4" />
      </g>
    );
  }
  const b = p(side === 0 ? 1.2 / 28 : 1 - 1.2 / 28, 0.5);
  const d = side === 0 ? 1 : -1;
  return (
    <g transform={`translate(${b.x} ${b.y}) scale(${d} 1)`}>
      <path d="M-9 0 V-24 L0 -28" fill="none" stroke="#0b1a33" strokeWidth="3" />
      <path d="M-2 -42 L3 -36 V-16 L-2 -22 Z" fill="#f4f7fc" stroke="#c9082a" strokeWidth="1.4" />
      <path d="M3 -21 L5 -11 H10 L12 -21" fill="none" stroke="#fff" strokeWidth="0.9" />
      <ellipse cx="7.5" cy="-21" rx="5" ry="2" fill="none" stroke="#ff7a00" strokeWidth="2" />
    </g>
  );
}

export function CourtStage({ field, mode = 'HALF', children, className, label }: {
  field: FieldSpec; mode?: CourtMode; children?: ReactNode; className?: string | undefined; label?: string | undefined;
}) {
  const id = useId().replace(/:/g, '');
  const { p, floor, shapes } = useMemo(() => {
    const pr = projector(mode);
    const x0 = mode === 'HALF' ? 0.5 : 0;
    return {
      p: pr,
      floor: toPath([pr(x0, 0), pr(1, 0), pr(1, 1), pr(x0, 1)], true),
      shapes: courtShapes(field).filter((s) => inView(s, field, mode)).map((s) => ({ s, d: outline(s, field, pr) })),
    };
  }, [field, mode]);
  // Lames du parquet
  const boards = useMemo(() => Array.from({ length: 15 }, (_, i) => {
    const k = (i + 1) / 16;
    return mode === 'HALF' ? toPath([p(0.5, k), p(1, k)]) : toPath([p(0, k), p(1, k)]);
  }).join(''), [p, mode]);
  return (
    <svg viewBox={`0 0 ${STAGE.w} ${STAGE.h}`} className={cn('block w-full bg-gradient-to-b from-[#0a1a38] to-[#17408b]', className)} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <defs>
        <linearGradient id={`${id}w`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#c99a62" /><stop offset="1" stopColor="#eccb98" /></linearGradient>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0a1a38" /><stop offset="1" stopColor="#17408b" /></linearGradient>
        <radialGradient id={`${id}l`} cx="50%" cy="20%" r="75%"><stop offset="0" stopColor="#fff" stopOpacity="0.3" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></radialGradient>
      </defs>
      <rect width={STAGE.w} height={STAGE.h} fill={`url(#${id}s)`} />
      <path d={floor} fill={`url(#${id}w)`} stroke="#fff" strokeWidth="2" strokeLinejoin="round" />
      <path d={boards} fill="none" stroke="#8a5a2b" strokeOpacity="0.18" strokeWidth="0.7" />
      {shapes.map(({ s, d }, i) => (
        <path key={i} d={d} fill={'fill' in s && s.fill ? '#17408b' : 'none'} fillOpacity="0.88" stroke="#fff" strokeWidth={1.5}
          strokeDasharray={s.kind === 'line' && s.dash ? '4 4' : undefined} strokeLinejoin="round" />
      ))}
      <path d={floor} fill={`url(#${id}l)`} />
      {mode === 'HALF' ? <Hoop p={p} mode={mode} side={1} /> : <><Hoop p={p} mode={mode} side={0} /><Hoop p={p} mode={mode} side={1} /></>}
      {children}
    </svg>
  );
}
