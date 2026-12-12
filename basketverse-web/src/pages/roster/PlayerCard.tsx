/**
 * Carte joueur façon « trading card » (Effectif) : portrait, numéro géant en filigrane, poste, taille, main,
 * statut et note globale (dernière évaluation, calculée par le serveur). Toute la carte ouvre la fiche.
 */
import { Activity, Ruler, Hand } from 'lucide-react';
import { Link } from 'react-router';
import type { PlayerView } from '@/api/types';
import { cn } from '@/lib/utils';
import { HAND_LABELS, STATUS_LABELS } from '../useRoster';
import { PlayerPhoto } from './PlayerPhoto';

const STATUS_STYLE: Record<PlayerView['status'], string> = {
  STARTER: 'bg-nba-red text-white',
  SUBSTITUTE: 'bg-white/15 text-white',
  UNAVAILABLE: 'bg-red-600 text-white',
};

export function PlayerCard({ player, positions, rating, jersey, teamName }: {
  player: PlayerView;
  /** Libellés courts des postes (principal en premier) */
  positions: string[];
  rating: number | null;
  jersey: string;
  teamName: string;
}) {
  const name = `${player.firstName} ${player.lastName}`;
  const unavailable = player.status === 'UNAVAILABLE';
  const starter = player.status === 'STARTER';
  return (
    <Link
      data-theme="dark"
      to={`/effectif/${player.id}`}
      aria-label={`${name}, numéro ${player.jerseyNumber ?? 'non attribué'}, ${STATUS_LABELS[player.status]}${rating != null ? `, note ${rating}` : ''}`}
      className={cn(
        'group relative block aspect-[5/7] overflow-hidden rounded-xl border bg-[#0a1a38] text-white shadow-lg transition-transform duration-200',
        'hover:-translate-y-1 hover:shadow-[0_18px_40px_-12px_rgba(201,8,42,0.45)] focus-visible:-translate-y-1',
        starter ? 'border-primary/70' : 'border-white/10',
        unavailable && 'border-red-500/70',
      )}
    >
      {/* Fond : halo rouge et numéro géant en filigrane */}
      <div className="absolute inset-0 bg-[radial-gradient(120%_70%_at_50%_0%,rgba(201,8,42,0.28),transparent_60%)]" aria-hidden="true" />
      <span aria-hidden="true"
        className="pointer-events-none absolute -right-3 top-6 select-none font-black leading-none tracking-tighter text-white/[0.07] text-[9rem] tabular-nums">
        {player.jerseyNumber ?? ''}
      </span>

      {/* Portrait */}
      <div className="absolute inset-x-0 top-0 h-[64%]">
        <PlayerPhoto playerId={player.id} hasPhoto={player.hasPhoto} name={name} number={player.jerseyNumber} jersey={jersey} square
          className="size-full bg-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-[#0a1a38] via-[#0a1a38]/70 to-transparent" aria-hidden="true" />
      </div>

      {/* Note globale et poste */}
      <div className="absolute left-3 top-3 flex flex-col items-center rounded-lg bg-black/55 px-2.5 py-1.5 backdrop-blur-sm">
        <span className="text-2xl font-black leading-none tabular-nums text-primary">{rating ?? '—'}</span>
        <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-widest text-white/70">Note</span>
      </div>
      {positions[0] && (
        <span className="absolute right-3 top-3 rounded-md bg-white px-2 py-0.5 text-xs font-black tracking-wider text-black">{positions[0]}</span>
      )}

      {/* Bandeau d'informations */}
      <div className="absolute inset-x-0 bottom-0 p-3">
        <div className="flex items-end justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-xs uppercase tracking-[0.2em] text-white/60">{player.firstName}</p>
            <p className="truncate text-lg font-black uppercase leading-tight tracking-wide">{player.lastName}</p>
          </div>
          <span className="font-mono text-2xl font-black text-primary tabular-nums">#{player.jerseyNumber ?? '–'}</span>
        </div>
        <div className="mt-2 h-px bg-gradient-to-r from-primary via-white/20 to-transparent" aria-hidden="true" />
        <dl className="mt-2 grid grid-cols-3 gap-1 text-[11px]">
          <div className="flex items-center gap-1 text-white/80"><Ruler className="size-3 text-primary" aria-hidden="true" /><dt className="sr-only">Taille</dt><dd>{player.heightCm ? `${player.heightCm} cm` : '—'}</dd></div>
          {player.dominantHand && <div className="flex items-center gap-1 text-white/80"><Hand className="size-3 text-primary" aria-hidden="true" /><dt className="sr-only">Main</dt><dd className="truncate">{HAND_LABELS[player.dominantHand]}</dd></div>}
          <div className="flex items-center gap-1 text-white/80"><Activity className="size-3 text-primary" aria-hidden="true" /><dt className="sr-only">Postes</dt><dd className="truncate">{positions.join(' · ') || '—'}</dd></div>
        </dl>
        <div className="mt-2 flex items-center justify-between">
          <span className={cn('rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider', STATUS_STYLE[player.status])}>
            {STATUS_LABELS[player.status]}
          </span>
          {player.versatile && <span className="text-[10px] font-semibold uppercase tracking-wider text-primary" title={`Joue à plusieurs postes · ${teamName}`}>Polyvalent</span>}
        </div>
      </div>
    </Link>
  );
}
