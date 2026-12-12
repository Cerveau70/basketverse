/** Progression d'un parcours dessinée comme un tir : chaque étape est un point de la trajectoire, le panier est l'arrivée. */
import { useId } from 'react';
import { cn } from '@/lib/utils';

const W = 480;
const H = 150;
const START: [number, number] = [26, 128];
const TOP: [number, number] = [250, -62];
const END: [number, number] = [430, 62];
/** Point de la courbe (quadratique) à l'avancement t. */
const at = (t: number): [number, number] => [0, 1].map((k) => (1 - t) ** 2 * START[k]! + 2 * (1 - t) * t * TOP[k]! + t * t * END[k]!) as [number, number];
const curve = `M${START.join(' ')} Q${TOP.join(' ')} ${END.join(' ')}`;

export function JourneyArc({ total, done, current, className }: { total: number; done: number | null; current?: number | undefined; className?: string }) {
  const id = useId().replace(/:/g, '');
  const n = Math.max(1, total);
  const made = done ?? 0;
  const ball = made >= n ? 1 : (current ?? made) / n;
  const [bx, by] = at(ball);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={cn('block w-full', className)} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#c99a62" /><stop offset="1" stopColor="#eccb98" /></linearGradient>
      </defs>
      <path d={`M0 ${H} L34 124 H446 L${W} ${H} Z`} fill={`url(#${id}f)`} /><path d="M34 124 H446" stroke="#fff" strokeWidth="1.5" />
      {/* Panier */}
      <path d="M458 128 V44" stroke="#dfe8f7" strokeWidth="4" /><path d="M448 18 L456 24 V66 L448 60 Z" fill="#fff" stroke="#c9082a" strokeWidth="2" />
      <path d="M419 63 L424 84 H436 L441 63 M424 63 L434 84 M436 63 L426 84" fill="none" stroke="#fff" strokeWidth="1.2" /><ellipse cx="430" cy="62" rx="13" ry="4" fill="none" stroke="#ff7a00" strokeWidth="3" />
      <path d={curve} fill="none" stroke="#fff" strokeOpacity="0.35" strokeWidth="2.5" strokeDasharray="2 8" strokeLinecap="round" />
      <path d={curve} fill="none" stroke="#f0445c" strokeWidth="3.5" strokeLinecap="round" pathLength={1} strokeDasharray={`${ball} 2`} className="transition-[stroke-dasharray] duration-700" />
      {Array.from({ length: n }, (_, i) => {
        const [x, y] = at(i / n);
        const ok = i < made;
        return (
          <g key={i} transform={`translate(${x} ${y})`}>
            <circle r="10" fill={ok ? '#c9082a' : '#0d1d3a'} stroke="#fff" strokeWidth={i === current ? 3 : 1.6} />
            {ok ? <path d="M-4 0 L-1 3.4 L4.4 -3.2" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /> : <text textAnchor="middle" dominantBaseline="central" fontSize="10.5" fontWeight="800" fill="#fff">{i + 1}</text>}
          </g>
        );
      })}
      <g style={{ transform: `translate(${bx}px, ${by - (ball >= 1 ? 8 : 20)}px)` }} className="transition-transform duration-700 ease-out">
        <circle r="9" fill="#ff7a00" stroke="#3a1c00" strokeWidth="1.3" /><path d="M-9 0 H9 M0 -9 V9 M-6.4 -6.4 Q0 0 -6.4 6.4 M6.4 -6.4 Q0 0 6.4 6.4" fill="none" stroke="#3a1c00" strokeWidth="1" />
      </g>
    </svg>
  );
}
