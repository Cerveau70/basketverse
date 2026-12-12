/** Séquence multi-étapes (F-TAC-05) : étapes, lecture, pause, précédente/suivante, réinitialisation, vitesse. */
import { ChevronLeft, ChevronRight, Copy, Pause, Play, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { LIMITS, type TacticStep } from '@/engine/tactic/model';
import { startOf, totalDuration } from '@/engine/tactic/playback';
import { cn } from '@/lib/utils';
import { formatDuration } from './tacticsApi';

export const SPEEDS = [0.5, 1, 1.5, 2] as const;

function Tip({ label, kbd, children }: { label: string; kbd?: string; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent>{label}{kbd && <span className="ml-2 text-muted-foreground">{kbd}</span>}</TooltipContent>
    </Tooltip>
  );
}

export function StepBar({ steps, index, u, playing, speed, editable, onGo, onPlay, onPause, onReset, onSpeed, onAddNext, onDuplicate, onDelete }: {
  steps: readonly TacticStep[];
  index: number;
  u: number;
  playing: boolean;
  speed: number;
  editable: boolean;
  onGo: (i: number) => void;
  onPlay: () => void;
  onPause: () => void;
  onReset: () => void;
  onSpeed: (s: number) => void;
  onAddNext: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const total = totalDuration(steps);
  const now = startOf(steps, index) + u * (steps[index]?.durationMs ?? 0);
  const full = steps.length >= LIMITS.steps;
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1" role="group" aria-label="Lecture">
          <Tip label="Réinitialiser" kbd="Début"><Button variant="outline" size="icon" aria-label="Réinitialiser" onClick={onReset}><RotateCcw /></Button></Tip>
          <Tip label="Étape précédente" kbd="←"><Button variant="outline" size="icon" aria-label="Étape précédente" disabled={index === 0 && u === 0} onClick={() => onGo(u > 0 ? index : index - 1)}><ChevronLeft /></Button></Tip>
          {playing
            ? <Tip label="Pause" kbd="Espace"><Button size="icon" aria-label="Pause" onClick={onPause}><Pause /></Button></Tip>
            : <Tip label="Lecture" kbd="Espace"><Button size="icon" aria-label="Lecture" onClick={onPlay}><Play /></Button></Tip>}
          <Tip label="Étape suivante" kbd="→"><Button variant="outline" size="icon" aria-label="Étape suivante" disabled={index >= steps.length - 1} onClick={() => onGo(index + 1)}><ChevronRight /></Button></Tip>
        </div>
        <label className="flex items-center gap-1.5 text-sm text-muted-foreground">
          Vitesse
          <select className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground" value={speed} onChange={(e) => onSpeed(Number(e.target.value))}>
            {SPEEDS.map((s) => <option key={s} value={s}>{s.toLocaleString('fr-FR')}×</option>)}
          </select>
        </label>
        <div className="min-w-32 flex-1">
          <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Avancement de la séquence"
            aria-valuemin={0} aria-valuemax={total} aria-valuenow={Math.round(now)} aria-valuetext={`${formatDuration(now)} sur ${formatDuration(total)}`}>
            <div className="h-full bg-primary" style={{ width: `${total ? (now / total) * 100 : 0}%` }} />
          </div>
        </div>
        <span className="text-sm tabular-nums text-muted-foreground">{formatDuration(now)} / {formatDuration(total)}</span>
        {editable && (
          <div className="flex items-center gap-1" role="group" aria-label="Étapes">
            <Tip label="Créer l'étape suivante : chaque élément part du bout de son tracé" kbd="N">
              <Button variant="outline" size="sm" disabled={full || playing} onClick={onAddNext}><Plus />Nouvelle étape</Button>
            </Tip>
            <Tip label="Dupliquer l'étape"><Button variant="ghost" size="icon" aria-label="Dupliquer l'étape" disabled={full || playing} onClick={onDuplicate}><Copy /></Button></Tip>
            <Tip label="Supprimer l'étape"><Button variant="ghost" size="icon" aria-label="Supprimer l'étape" disabled={steps.length <= 1 || playing} onClick={onDelete}><Trash2 /></Button></Tip>
          </div>
        )}
      </div>
      <ol className="flex gap-1.5 overflow-x-auto pb-1" aria-label="Étapes de la séquence">
        {steps.map((s, i) => (
          <li key={i}>
            <button type="button" onClick={() => onGo(i)} aria-current={i === index ? 'step' : undefined}
              className={cn('flex min-w-28 max-w-48 flex-col rounded-md border px-3 py-1.5 text-left text-xs transition-colors',
                i === index ? 'border-primary bg-primary/10' : 'hover:bg-muted')}>
              <span className="font-semibold">Étape {i + 1}</span>
              <span className="truncate text-muted-foreground">{s.label || `${s.drawings.length} tracé${s.drawings.length > 1 ? 's' : ''}`} · {formatDuration(s.durationMs)}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
