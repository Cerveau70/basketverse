/**
 * Blason d'équipe généré (SVG) : forme, emblème et couleurs stables, déduits du nom de l'équipe.
 * Un logo fourni (`logoUrl`) le remplace dès qu'il existe.
 */
import { useId } from 'react';
import { crestFor, inkFor, type CrestEmblem, type CrestShape } from '@/lib/crest';
import { cn } from '@/lib/utils';

const OUTLINES: Record<CrestShape, string> = {
  shield: 'M50 4 L92 16 V50 C92 74 74 90 50 97 C26 90 8 74 8 50 V16 Z',
  round: 'M50 4 A46 46 0 1 1 49.99 4 Z',
  hex: 'M50 4 L90 27 V73 L50 96 L10 73 V27 Z',
};

function Emblem({ kind, color }: { kind: CrestEmblem; color: string }) {
  switch (kind) {
    case 'ball':
      return (
        <g fill="none" stroke={color} strokeWidth="2.4" opacity="0.9">
          <circle cx="50" cy="30" r="11" />
          <path d="M39 30 H61 M50 19 V41 M42 22 C47 27 47 33 42 38 M58 22 C53 27 53 33 58 38" />
        </g>
      );
    case 'star':
      return <path d="M50 18 L53.5 26.5 L62.5 27 L55.5 32.8 L57.8 41.5 L50 36.6 L42.2 41.5 L44.5 32.8 L37.5 27 L46.5 26.5 Z" fill={color} opacity="0.95" />;
    case 'hoop':
      return (
        <g fill="none" stroke={color} strokeWidth="2.4" opacity="0.9">
          <rect x="38" y="15" width="24" height="15" rx="1.5" />
          <ellipse cx="50" cy="33" rx="8" ry="2.6" />
          <path d="M43 34 L46 42 M50 35.5 V43 M57 34 L54 42" strokeWidth="1.5" />
        </g>
      );
    case 'flame':
      return <path d="M50 15 C56 23 61 27 59 35 C58 40 54 43 50 43 C45 43 41 39 41 34 C41 29 45 27 46 22 C48 26 50 27 51 25 C52 22 51 18 50 15 Z" fill={color} opacity="0.95" />;
  }
}

export function TeamCrest({ name, accent, logoUrl, className, title }: {
  name: string; accent?: string | null | undefined; logoUrl?: string | null | undefined; className?: string | undefined; title?: string | undefined;
}) {
  const gid = useId().replace(/:/g, '');
  const c = crestFor(name, accent);
  const label = title ?? `Blason de ${name}`;
  if (logoUrl) {
    return <img src={logoUrl} alt={label} className={cn('inline-block shrink-0 object-contain', className)} />;
  }
  const ink = inkFor(c.primary);
  const mono = c.monogram;
  return (
    <svg viewBox="0 0 100 100" role="img" aria-label={label} className={cn('inline-block shrink-0', className)}>
      <defs>
        <linearGradient id={`${gid}-bg`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={c.primary} stopOpacity="0.85" />
          <stop offset="1" stopColor={c.primary} />
        </linearGradient>
        <linearGradient id={`${gid}-shine`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.22" />
          <stop offset="0.5" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={OUTLINES[c.shape]} fill={`url(#${gid}-bg)`} stroke={c.secondary} strokeWidth="5" strokeLinejoin="round" />
      <path d={OUTLINES[c.shape]} fill={`url(#${gid}-shine)`} transform="translate(50 50) scale(0.86) translate(-50 -50)" />
      <Emblem kind={c.emblem} color={c.secondary} />
      {/* Bande et monogramme */}
      <rect x="14" y="50" width="72" height="4" fill={c.secondary} opacity="0.85" />
      <text x="50" y="80" textAnchor="middle" fontFamily="Inter, system-ui, sans-serif" fontWeight="900"
        fontSize={mono.length > 2 ? 21 : 26} letterSpacing="1" fill={ink === '#ffffff' ? '#ffffff' : '#111111'}>
        {mono}
      </text>
    </svg>
  );
}
