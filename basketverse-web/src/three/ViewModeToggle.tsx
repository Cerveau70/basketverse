/** Bascule vue de dessus (2D, édition) / vue 3D réaliste (lecture), et chargement différé du module 3D. */
import { Box, Square } from 'lucide-react';
import { lazy } from 'react';
import { cn } from '@/lib/utils';
import { radioGroup } from '@/lib/radioGroup';

export type ViewMode = '2d' | '3d';

/** Le moteur 3D (three.js) n'est téléchargé qu'à la première ouverture de la vue 3D. */
export const LazyTactic3DView = lazy(() => import('./Tactic3DView'));

export function ViewModeToggle({ mode, onChange, className }: { mode: ViewMode; onChange: (m: ViewMode) => void; className?: string }) {
  return (
    <div className={cn('flex gap-0.5 rounded-md bg-black/60 p-0.5 backdrop-blur', className)} role="radiogroup" {...radioGroup} aria-label="Vue du terrain">
      {(['2d', '3d'] as const).map((m) => (
        <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => onChange(m)}
          className={cn('inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-semibold transition-colors',
            mode === m ? 'bg-primary text-primary-foreground' : 'text-white hover:bg-white/15')}>
          {m === '2d' ? <Square className="size-3.5" /> : <Box className="size-3.5" />}{m === '2d' ? '2D' : '3D'}
        </button>
      ))}
    </div>
  );
}
