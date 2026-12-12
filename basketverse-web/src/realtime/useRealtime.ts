import { useEffect, useRef, useState } from 'react';
import { realtime, type RealtimeStatus } from './realtime';

/**
 * Compteur qui s'incrémente quand l'équipe change côté serveur (domaines `topics`, tous si absent) ;
 * les rafales (saisie rapide en match) sont regroupées. À placer dans les dépendances d'un chargement.
 */
export function useLiveRefresh(teamId: string | undefined, topics?: string[], delayMs = 600): number {
  const [tick, setTick] = useState(0);
  const key = topics?.join(',') ?? '';
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!teamId) return;
    const release = realtime.acquire(teamId);
    const wanted = key ? key.split(',') : null;
    const off = realtime.onChange((s) => {
      if (wanted && !wanted.includes(s.topic)) return;
      if (pending.current) clearTimeout(pending.current);
      pending.current = setTimeout(() => setTick((t) => t + 1), delayMs);
    });
    return () => {
      off();
      release();
      if (pending.current) clearTimeout(pending.current);
    };
  }, [teamId, key, delayMs]);
  return tick;
}

export function useRealtimeStatus(): RealtimeStatus {
  const [s, setS] = useState(realtime.status);
  useEffect(() => realtime.onStatus(setS), []);
  return s;
}
