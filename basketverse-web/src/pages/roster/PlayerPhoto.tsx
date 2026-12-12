import { useEffect, useState } from 'react';
import { apiBlob } from '@/api/client';
import { PlayerAvatar } from '@/components/sport/PlayerAvatar';
import { cn } from '@/lib/utils';

/**
 * Photo du joueur (chargée avec l'authentification de l'API) ; à défaut, portrait sportif généré
 * (maillot de l'équipe et numéro), jamais de simples initiales.
 */
export function PlayerPhoto({ playerId, hasPhoto, name, version = 0, className, number, jersey, square = false }: {
  playerId: string; hasPhoto: boolean; name: string; version?: number; className?: string;
  /** Numéro de maillot affiché sur le portrait par défaut */
  number?: number | null | undefined;
  /** Couleur du maillot du portrait par défaut */
  jersey?: string | undefined;
  /** Cadre carré (cartes joueurs) au lieu du rond */
  square?: boolean;
}) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!hasPhoto) {
      setUrl(null);
      return;
    }
    let alive = true;
    let created: string | null = null;
    apiBlob(`/players/${playerId}/photo`)
      .then((b) => {
        created = URL.createObjectURL(b);
        if (alive) setUrl(created);
      })
      .catch(() => alive && setUrl(null));
    return () => {
      alive = false;
      if (created) URL.revokeObjectURL(created);
    };
  }, [playerId, hasPhoto, version]);

  return (
    <span className={cn('inline-flex shrink-0 items-center justify-center overflow-hidden bg-muted', square ? 'rounded-none' : 'rounded-full', className)}>
      {url
        ? <img src={url} alt={`Photo de ${name}`} className="size-full object-cover object-top" />
        : <PlayerAvatar playerId={playerId} number={number} jersey={jersey} className="size-full" label={`Portrait de ${name}`} />}
    </span>
  );
}
