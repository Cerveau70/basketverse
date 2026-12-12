import { useEffect, useState } from 'react';
import { api, describeError } from '@/api/client';
import type { PlayerView } from '@/api/types';

/** Effectif de l'équipe active tel que le serveur l'autorise (un joueur ne reçoit que sa fiche). */
export function useRoster(teamId: string | undefined, reload = 0) {
  const [players, setPlayers] = useState<PlayerView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!teamId) return;
    let alive = true;
    setPlayers(null);
    setError(null);
    api<PlayerView[]>(`/teams/${teamId}/players`)
      .then((p) => alive && setPlayers(p))
      .catch((e: unknown) => alive && setError(describeError(e)));
    return () => {
      alive = false;
    };
  }, [teamId, reload]);
  return { players, error };
}

export const STATUS_LABELS: Record<PlayerView['status'], string> = {
  STARTER: 'Titulaire',
  SUBSTITUTE: 'Remplaçant',
  UNAVAILABLE: 'Indisponible',
};

export const HAND_LABELS: Record<NonNullable<PlayerView['dominantHand']>, string> = {
  LEFT: 'Gaucher',
  RIGHT: 'Droitier',
  BOTH: 'Ambidextre',
};
