import { useEffect, useState } from 'react';
import { api } from '@/api/client';

/** Profil de sport (contracts/sport-profile) : l'interface lit postes, compétences et vocabulaire ici (F-GEN-05). */
export interface SportProfile {
  code: string;
  version: number;
  name: string;
  positions: { code: string; label: string; shortLabel?: string; description?: string }[];
  lineupSize: number;
  skillCategories: { code: string; label: string; skills: { code: string; label: string }[] }[];
  rating: { min: number; max: number; improvementThreshold?: number };
  field: { type: string; lengthM: number; widthM: number; halfFieldAvailable: boolean; markings?: string[] };
  periods?: { count: number; minutes: number; label?: string };
  vocabulary: Record<string, string>;
  equipment: { code: string; label: string }[];
  sessionPhases: { code: string; label: string }[];
}

const cache = new Map<string, SportProfile>();

export function useSportProfile(code: string | undefined): SportProfile | null {
  const [profile, setProfile] = useState<SportProfile | null>(code ? cache.get(code) ?? null : null);
  useEffect(() => {
    if (!code) return;
    const cached = cache.get(code);
    if (cached) {
      setProfile(cached);
      return;
    }
    let alive = true;
    api<SportProfile>(`/sports/${encodeURIComponent(code)}`)
      .then((p) => {
        cache.set(code, p);
        if (alive) setProfile(p);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [code]);
  return profile;
}

export function positionLabel(profile: SportProfile | null, code: string, short = false): string {
  const p = profile?.positions.find((x) => x.code === code);
  if (!p) return code.toUpperCase();
  return short ? p.shortLabel ?? p.label : p.label;
}
