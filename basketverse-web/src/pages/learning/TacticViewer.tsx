/** Schéma animé d'un parcours (contenu « schéma ») : système du tableau tactique lu en boucle, sans édition. */
import type Konva from 'konva';
import { Loader2, Pause, Play, RotateCcw } from 'lucide-react';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { describeError } from '@/api/client';
import { Button } from '@/components/ui/button';
import type { FieldSpec } from '@/engine/tactic/model';
import { locate, startOf, totalDuration } from '@/engine/tactic/playback';
import { cn } from '@/lib/utils';
import { useSportProfile } from '@/sport/useSportProfile';
import { LazyTactic3DView, ViewModeToggle, type ViewMode } from '@/three/ViewModeToggle';
import { TacticBoard } from '../tactics/TacticBoard';
import { tacticsApi, type TacticView } from '../tactics/tacticsApi';

export function TacticViewer({ tacticId, sportCode, data, autoPlay = false }: { tacticId: string; sportCode: string | undefined; data?: TacticView | undefined; autoPlay?: boolean }) {
  const [tactic, setTactic] = useState<TacticView | null>(data ?? null);
  const [error, setError] = useState<string | null>(null);
  const [ms, setMs] = useState(0);
  const [playing, setPlaying] = useState(autoPlay);
  const [view, setView] = useState<ViewMode>('2d');
  const stageRef = useRef<Konva.Stage | null>(null);
  const profile = useSportProfile(sportCode);
  const field = useMemo<FieldSpec | null>(
    () => (profile ? { lengthM: profile.field.lengthM, widthM: profile.field.widthM, markings: profile.field.markings ?? [] } : null),
    [profile],
  );

  useEffect(() => {
    if (data && data.id === tacticId) {
      setTactic(data);
      return;
    }
    tacticsApi.get(tacticId).then(setTactic).catch((e) => setError(describeError(e)));
  }, [tacticId, data]);

  const total = tactic ? totalDuration(tactic.steps) : 0;
  useEffect(() => {
    if (!playing || !total) return;
    let raf = 0;
    let last = performance.now();
    const tick = (t: number) => {
      const dt = Math.min(100, t - last);
      last = t;
      setMs((m) => {
        const next = m + dt;
        if (next >= total) {
          setPlaying(false);
          return total;
        }
        return next;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, total]);

  if (error) return <p role="alert" className="text-sm text-destructive">{error}</p>;
  if (!tactic || !field) return <div className="grid h-64 place-items-center"><Loader2 className="animate-spin text-muted-foreground" aria-label="Chargement du schéma" /></div>;

  const at = locate(tactic.steps, Math.min(ms, total - 0.001));
  const step = tactic.steps[at.index] ?? tactic.steps[0]!;
  return (
    <div className="grid gap-2">
      <div className="relative h-[24rem] overflow-hidden rounded-lg border bg-card">
        {view === '2d' ? (
          <TacticBoard field={field} mode={tactic.courtMode} step={step} next={tactic.steps[at.index + 1]} u={ms >= total ? 1 : at.u}
            animating={playing || ms > 0} tool="select" selection={null} editable={false} stageRef={stageRef}
            onChange={() => undefined} onSelect={() => undefined} />
        ) : (
          <Suspense fallback={<div className="grid h-full place-items-center bg-[#0b0d12]"><Loader2 className="animate-spin text-white/70" aria-label="Chargement de la vue 3D" /></div>}>
            <LazyTactic3DView field={field} mode={tactic.courtMode} step={step} next={tactic.steps[at.index + 1]} u={ms >= total ? 1 : at.u}
              animating={playing || ms > 0} />
          </Suspense>
        )}
        <ViewModeToggle mode={view} onChange={setView} className="absolute right-3 top-3 z-10" />
      </div>
      <div className="flex items-center gap-2 text-sm">
        <Button size="sm" onClick={() => { if (ms >= total) setMs(0); setPlaying((p) => !p); }}>{playing ? <Pause /> : <Play />}{playing ? 'Pause' : 'Lire le schéma'}</Button>
        <Button size="sm" variant="outline" onClick={() => { setPlaying(false); setMs(0); }}><RotateCcw />Début</Button>
<span className="text-muted-foreground">{tactic.name} · étape {at.index + 1} sur {tactic.steps.length}</span>
      </div>
      {/* Les temps du système : un clic place la lecture au début de l'étape */}
      <ol className="flex gap-1.5 overflow-x-auto pb-1">
        {tactic.steps.map((s, i) => (
          <li key={i} className="min-w-0 flex-1 basis-32">
            <button type="button" aria-current={i === at.index ? 'step' : undefined} onClick={() => setMs(startOf(tactic.steps, i) + 1)}
              className={cn('flex h-full w-full items-start gap-2 rounded-md border px-2.5 py-2 text-left text-xs transition-colors', i === at.index ? 'border-primary bg-primary/10 font-semibold' : 'hover:bg-muted')}>
              <span className={cn('grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-bold', i === at.index ? 'bg-cta text-cta-foreground' : 'bg-muted')}>{i + 1}</span>{s.label ?? `Étape ${i + 1}`}
            </button>
          </li>
        ))}
      </ol>
      {step.note && <p className="rounded-md border-l-4 border-nba-red bg-muted px-3 py-2 text-sm" aria-live="polite">{step.note}</p>}
    </div>
  );
}
