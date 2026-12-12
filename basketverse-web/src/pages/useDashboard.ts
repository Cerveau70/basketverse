import { useEffect, useState } from 'react';
import { api, describeError } from '@/api/client';
import type { DashboardView } from '@/api/types';
import { useLiveRefresh } from '@/realtime/useRealtime';

/**
 * Indicateurs du tableau de bord pour l'équipe active (GET /teams/{id}/dashboard), rechargés en direct
 * dès qu'un membre de l'équipe modifie une donnée (canal temps réel, phase 6b) — sans effacer l'affichage.
 */
export function useDashboard(teamId: string | undefined, reload = 0) {
  const [data, setData] = useState<DashboardView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const live = useLiveRefresh(teamId);
  useEffect(() => {
    setData(null);
  }, [teamId]);
  useEffect(() => {
    if (!teamId) return;
    let alive = true;
    setError(null);
    api<DashboardView>(`/teams/${teamId}/dashboard`)
      .then((d) => alive && setData(d))
      .catch((e: unknown) => alive && setError(describeError(e)));
    return () => {
      alive = false;
    };
  }, [teamId, reload, live]);
  return { data, error };
}
