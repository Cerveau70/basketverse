/** Profil d'une séance : largeur = durée, hauteur = intensité. Se lit comme un relief, de l'échauffement au retour au calme. */
import { cn } from '@/lib/utils';
import { KIND_STYLE, phaseMeta } from './sessionPlan';

export function SessionProfile({ phases, className, labels = false }: { phases: { phaseCode: string; label: string; minutes: number }[]; className?: string; labels?: boolean }) {
  const active = phases.filter((p) => p.minutes > 0);
  if (active.length === 0) return null;
  return (
    <div className={cn('flex h-16 items-end gap-0.5', className)} role="img" aria-label={`Profil de la séance : ${active.map((p) => `${p.label}, ${p.minutes} minutes`).join(' ; ')}`}>
      {active.map((p) => {
        const m = phaseMeta(p.phaseCode);
        return (
          <span key={p.phaseCode} title={`${p.label} : ${p.minutes} min`} className="relative min-w-1 rounded-t-sm transition-[flex-grow,height] duration-500" style={{ flexGrow: p.minutes, flexBasis: 0, height: `${m.intensity * 100}%`, background: KIND_STYLE[m.kind].color }}>
            {labels && p.minutes >= 8 && <span aria-hidden="true" className={cn('absolute inset-x-0 text-center text-[11px] font-bold tabular-nums', m.intensity > 0.3 ? 'top-1 text-white' : '-top-5')}>{p.minutes}′</span>}
          </span>
        );
      })}
    </div>
  );
}
