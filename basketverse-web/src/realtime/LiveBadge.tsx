import { useRealtimeStatus } from './useRealtime';

/** Indique si l'écran se met à jour en direct (canal temps réel connecté). */
export function LiveBadge() {
  const s = useRealtimeStatus();
  if (s === 'off') return null;
  const live = s === 'live';
  return (
    <span role="status" title={live ? 'Mise à jour automatique dès qu\'un membre de l\'équipe modifie une donnée' : 'Connexion au canal temps réel…'}
      className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium text-muted-foreground">
      <span className={`size-2 rounded-full ${live ? 'bg-emerald-500 motion-safe:animate-pulse' : 'bg-amber-500'}`} aria-hidden />
      {live ? 'En direct' : 'Reconnexion…'}
    </span>
  );
}
