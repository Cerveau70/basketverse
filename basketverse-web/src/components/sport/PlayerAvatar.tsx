/**
 * Portrait sportif par défaut (SVG) quand le joueur n'a pas encore de photo : buste en maillot de l'équipe,
 * numéro sur la poitrine, teinte de peau et coupe stables (déduites de l'identifiant).
 */
import { useId } from 'react';
import { avatarFor } from '@/lib/crest';
import { cn } from '@/lib/utils';

export function PlayerAvatar({ playerId, number, jersey = '#17408b', className, label }: {
  playerId: string; number?: number | null | undefined; jersey?: string | undefined; className?: string | undefined; label?: string | undefined;
}) {
  const gid = useId().replace(/:/g, '');
  const a = avatarFor(playerId, jersey);
  const hair = '#151010';
  return (
    <svg viewBox="0 0 100 100" className={cn('block', className)} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}
      preserveAspectRatio="xMidYMax slice">
      <defs>
        <radialGradient id={`${gid}-bg`} cx="50%" cy="35%" r="75%">
          <stop offset="0" stopColor="#2a2a2f" />
          <stop offset="1" stopColor="#071226" />
        </radialGradient>
        <linearGradient id={`${gid}-skin`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={a.skin} />
          <stop offset="0.7" stopColor={a.skin} />
          <stop offset="1" stopColor="#000000" stopOpacity="0.35" />
        </linearGradient>
      </defs>
      <rect width="100" height="100" fill={`url(#${gid}-bg)`} />
      {/* Épaules et maillot sans manches */}
      <path d="M8 100 C10 80 22 72 36 69 L64 69 C78 72 90 80 92 100 Z" fill={a.skin} />
      <path d="M24 100 C25 86 30 76 38 71 C42 78 58 78 62 71 C70 76 75 86 76 100 Z" fill={a.jersey} />
      <path d="M38 71 C42 79 58 79 62 71" fill="none" stroke={a.ink} strokeOpacity="0.55" strokeWidth="2.5" />
      {number != null && (
        <text x="50" y="96" textAnchor="middle" fontFamily="Inter, system-ui, sans-serif" fontWeight="900" fontSize="17" fill={a.ink}>{number}</text>
      )}
      {/* Cou et tête */}
      <path d="M43 58 H57 V71 C54 74 46 74 43 71 Z" fill={a.skin} />
      <ellipse cx="50" cy="44" rx="15" ry="18" fill={`url(#${gid}-skin)`} />
      <ellipse cx="35.5" cy="46" rx="2.6" ry="4" fill={a.skin} />
      <ellipse cx="64.5" cy="46" rx="2.6" ry="4" fill={a.skin} />
      {a.hair === 'short' && <path d="M35 40 C35 26 65 26 65 40 C62 33 38 33 35 40 Z" fill={hair} />}
      {a.hair === 'buzz' && <path d="M35.5 40 C36 28 64 28 64.5 40 C60 35 40 35 35.5 40 Z" fill={hair} opacity="0.55" />}
      {a.hair === 'afro' && <path d="M33 44 C26 22 74 22 67 44 C66 34 58 30 50 30 C42 30 34 34 33 44 Z" fill={hair} />}
      {a.hair === 'braids' && (
        <g fill={hair}>
          <path d="M35 40 C35 26 65 26 65 40 C62 33 38 33 35 40 Z" />
          {[40, 45, 50, 55, 60].map((x) => <rect key={x} x={x - 1} y="28" width="2" height="8" rx="1" opacity="0.6" />)}
        </g>
      )}
      {/* Bandeau sportif */}
      <rect x="35" y="36" width="30" height="3.2" rx="1.6" fill={a.jersey} opacity="0.9" />
    </svg>
  );
}
