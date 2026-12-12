/** Schéma d'un exercice : le système du tableau tactique s'il en a un, sinon un schéma type selon la compétence travaillée. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { PlayDiagram } from '@/components/nba/PlayDiagram';
import { cn } from '@/lib/utils';
import { PlayPreview, useField } from '../library/PlayPreview';
import { drillSteps } from './sessionPlan';
import type { ExerciseView } from './trainingApi';

export function DrillCourt({ exercise, sportCode, playing = false, className }: { exercise: Pick<ExerciseView, 'tacticSystemId' | 'skills'>; sportCode: string | undefined; playing?: boolean; className?: string }) {
  const field = useField(sportCode);
  const steps = useMemo(() => drillSteps(exercise.skills), [exercise.skills]);
  const ref = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState(false);
  useEffect(() => {
    const card = ref.current?.closest<HTMLElement>('[data-play-card]');
    if (!card) return;
    const on = () => setHover(true);
    const off = () => setHover(false);
    card.addEventListener('pointerenter', on);
    card.addEventListener('pointerleave', off);
    return () => {
      card.removeEventListener('pointerenter', on);
      card.removeEventListener('pointerleave', off);
    };
  }, []);
  if (exercise.tacticSystemId) return <PlayPreview tacticId={exercise.tacticSystemId} sportCode={sportCode} playing={playing} className={className} />;
  return <div ref={ref} aria-hidden="true" className={cn('aspect-[8/5] overflow-hidden bg-[#0a1a38]', className)}>{field && <PlayDiagram steps={steps} field={field} mode="HALF" playing={playing || hover} className="h-full" />}</div>;
}
