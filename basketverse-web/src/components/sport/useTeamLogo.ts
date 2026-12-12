/** Logo réel de l'équipe courante (chargé avec l'authentification de l'API), ou `undefined` : le blason généré prend alors le relais. */
import { useEffect, useState } from 'react';
import { apiBlob } from '@/api/client';
import type { TeamView } from '@/api/types';

/** Un seul téléchargement par équipe, partagé par tous les écrans ; l'URL vit aussi longtemps que la page. */
const cache = new Map<string, Promise<string>>();

function loadLogo(teamId: string): Promise<string> {
  const known = cache.get(teamId);
  if (known) return known;
  const pending = apiBlob(`/teams/${teamId}/logo`).then((b) => URL.createObjectURL(b));
  cache.set(teamId, pending);
  // Un échec réseau ne doit pas priver l'équipe de son logo jusqu'au rechargement de la page
  pending.catch(() => cache.delete(teamId));
  return pending;
}

export function useTeamLogo(team: Pick<TeamView, 'id' | 'hasLogo'> | null | undefined): string | undefined {
  const [logo, setLogo] = useState<{ teamId: string; url: string } | null>(null);
  const teamId = team?.hasLogo ? team.id : undefined;
  useEffect(() => {
    if (!teamId) return;
    let alive = true;
    loadLogo(teamId).then((url) => alive && setLogo({ teamId, url })).catch(() => undefined);
    return () => { alive = false; };
  }, [teamId]);
  return logo && logo.teamId === teamId ? logo.url : undefined;
}
