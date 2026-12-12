/** Aperçu d'un système : chargé quand la carte devient visible, gardé en mémoire, animé au survol (ou en continu). */
import { useEffect, useMemo, useRef, useState } from 'react';
import { CourtStage } from '@/components/nba/CourtStage';
import { PlayDiagram } from '@/components/nba/PlayDiagram';
import type { CourtMode } from '@/engine/tactic/court';
import type { FieldSpec } from '@/engine/tactic/model';
import { cn } from '@/lib/utils';
import { useSportProfile } from '@/sport/useSportProfile';
import { tacticsApi, type TacticView } from '../tactics/tacticsApi';

const cache = new Map<string, Promise<TacticView>>();

/** Système complet ; une version enregistrée depuis (`stamp`) est relue. */
export function loadTactic(id: string, stamp = ''): Promise<TacticView> {
  const key = `${id}|${stamp}`;
  let p = cache.get(key);
  if (!p) {
    p = tacticsApi.get(id);
    cache.set(key, p);
    p.catch(() => cache.delete(key));
  }
  return p;
}

export function useField(sportCode: string | undefined): FieldSpec | null {
  const profile = useSportProfile(sportCode);
  return useMemo(() => (profile ? { lengthM: profile.field.lengthM, widthM: profile.field.widthM, markings: profile.field.markings ?? [] } : null), [profile]);
}

export function PlayPreview({ tacticId, stamp, sportCode, mode = 'HALF', playing = false, className }: {
  tacticId: string | null | undefined; stamp?: string | undefined; sportCode: string | undefined; mode?: CourtMode; playing?: boolean; className?: string | undefined;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [hover, setHover] = useState(false);
  const [tactic, setTactic] = useState<TacticView | null>(null);
  const field = useField(sportCode);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver((list) => setVisible(list.some((x) => x.isIntersecting)), { rootMargin: '150px' });
    io.observe(el);
    // Le survol de toute la carte lance la lecture, pas seulement celui du schéma
    const card = el.closest<HTMLElement>('[data-play-card]') ?? el;
    const on = () => setHover(true);
    const off = () => setHover(false);
    card.addEventListener('pointerenter', on);
    card.addEventListener('pointerleave', off);
    card.addEventListener('focusin', on);
    card.addEventListener('focusout', off);
    return () => {
      io.disconnect();
      card.removeEventListener('pointerenter', on);
      card.removeEventListener('pointerleave', off);
      card.removeEventListener('focusin', on);
      card.removeEventListener('focusout', off);
    };
  }, []);

  useEffect(() => {
    if (!visible || !tacticId) return;
    let alive = true;
    loadTactic(tacticId, stamp).then((t) => alive && setTactic(t)).catch(() => undefined);
    return () => { alive = false; };
  }, [visible, tacticId, stamp]);

  const ready = tactic && tactic.id === tacticId ? tactic : null;
  return (
    <div ref={ref} className={cn('aspect-[8/5] overflow-hidden bg-[#0a1a38]', className)} aria-hidden="true">
      {field && (ready
        ? <PlayDiagram steps={ready.steps} field={field} mode={ready.courtMode} playing={visible && (playing || hover)} className="h-full" />
        : <CourtStage field={field} mode={mode} className="h-full" />)}
    </div>
  );
}
