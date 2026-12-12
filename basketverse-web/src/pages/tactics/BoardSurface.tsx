/**
 * Présentation du tableau : sélecteur de surface (tableau blanc, tableau noir, parquet, vue 3D) et cadre de
 * tableau magnétique (profilé aluminium, ombre portée, posé sur le parquet). Rendu seulement.
 */
import { Box, PanelTop, Presentation, Rows3 } from 'lucide-react';
import type { ReactNode } from 'react';
import { radioGroup } from '@/lib/radioGroup';
import { cn } from '@/lib/utils';
import type { ViewMode } from '@/three/ViewModeToggle';
import { PENS, SKIN_LABELS, type BoardSkin } from './boardSkins';

export type Surface = BoardSkin | '3d';

const SURFACES: { id: Surface; label: string; icon: typeof Box }[] = [
  { id: 'whiteboard', label: SKIN_LABELS.whiteboard, icon: Presentation },
  { id: 'chalkboard', label: SKIN_LABELS.chalkboard, icon: PanelTop },
  { id: 'parquet', label: SKIN_LABELS.parquet, icon: Rows3 },
  { id: '3d', label: 'Vue 3D', icon: Box },
];

export function SurfaceSwitch({ skin, view, onSkin, onView, className }: {
  skin: BoardSkin;
  view: ViewMode;
  onSkin: (s: BoardSkin) => void;
  onView: (v: ViewMode) => void;
  className?: string | undefined;
}) {
  const current: Surface = view === '3d' ? '3d' : skin;
  return (
    <div className={cn('flex gap-0.5 rounded-lg bg-black/70 p-0.5 shadow-lg backdrop-blur', className)} role="radiogroup" {...radioGroup} aria-label="Surface du tableau">
      {SURFACES.map(({ id, label, icon: Icon }) => (
        <button key={id} type="button" role="radio" aria-checked={current === id} title={label}
          onClick={() => { if (id === '3d') onView('3d'); else { onSkin(id); onView('2d'); } }}
          className={cn('inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold transition-colors',
            current === id ? 'bg-primary text-primary-foreground' : 'text-white/85 hover:bg-white/15')}>
          <Icon className="size-3.5" aria-hidden /><span className="hidden sm:inline">{label}</span>
        </button>
      ))}
    </div>
  );
}

const PARQUET = `${import.meta.env.BASE_URL}textures/parquet.jpg`;

/** Cadre du tableau : parquet en fond, profilé aluminium, coins et ombre. La 3D occupe tout le cadre. */
export function BoardFrame({ skin, flat, children, className, label }: {
  skin: BoardSkin;
  /** Vue 3D : pas de cadre de tableau, la scène remplit l'espace */
  flat: boolean;
  children: ReactNode;
  className?: string | undefined;
  label: string;
}) {
  const framed = !flat && skin !== 'parquet';
  return (
    <section aria-label={label}
      className={cn('relative overflow-hidden rounded-xl border border-black/40 shadow-[0_18px_40px_-18px_rgba(0,0,0,0.7)]', className)}
      style={{ backgroundImage: `linear-gradient(rgba(20,12,4,0.25), rgba(20,12,4,0.45)), url(${PARQUET})`, backgroundSize: 'cover, 420px' }}>
      <div className={cn('absolute', framed ? 'inset-2 sm:inset-3' : 'inset-0')}>
        {framed && (
          <>
            {/* Profilé aluminium : dégradé brossé, liseré clair et ombre portée sur le parquet */}
            <div aria-hidden className="absolute inset-0 rounded-[10px] shadow-[0_14px_28px_-10px_rgba(0,0,0,0.75)]"
              style={{ background: 'linear-gradient(160deg, #f4f5f7 0%, #b9bdc4 35%, #e7e9ec 55%, #9aa0a8 100%)' }} />
            {(['left-0 top-0', 'right-0 top-0', 'left-0 bottom-0', 'right-0 bottom-0'] as const).map((pos) => (
              <span key={pos} aria-hidden className={cn('absolute z-[1] size-3 rounded-sm bg-[#2b2f35]', pos)} />
            ))}
          </>
        )}
        <div className={cn('absolute overflow-hidden', framed ? 'inset-[7px] rounded-[5px] shadow-[inset_0_1px_3px_rgba(0,0,0,0.35)]' : 'inset-0')}>
          {children}
        </div>
      </div>
    </section>
  );
}

/** Auget à feutres posé sur le bas du tableau : la couleur choisie s'applique aux prochains tracés. */
export function PenTray({ pen, onPen, autoInk, className }: {
  pen: string | null;
  onPen: (color: string | null) => void;
  /** Couleur du feutre « habillage » (noir au tableau blanc, craie au tableau noir) */
  autoInk: string;
  className?: string | undefined;
}) {
  return (
    <div role="radiogroup" {...radioGroup} aria-label="Couleur du feutre"
      className={cn('flex items-end gap-1 rounded-md border border-black/30 px-2 pb-1 pt-1.5 shadow-[0_6px_12px_-6px_rgba(0,0,0,0.6)]', className)}
      style={{ background: 'linear-gradient(180deg, #d9dce1 0%, #a9aeb6 100%)' }}>
      {PENS.map((p) => {
        const color = p.color ?? autoInk;
        const on = pen === p.color;
        return (
          <button key={p.id} type="button" role="radio" aria-checked={on} aria-label={`Feutre : ${p.label}`} title={p.label}
            onClick={() => onPen(p.color)}
            className={cn('flex h-9 w-5 flex-col items-center justify-end transition-transform focus-visible:outline-2 focus-visible:outline-primary',
              on ? '-translate-y-1.5' : 'hover:-translate-y-0.5')}>
            {/* Feutre couché vu de face : capuchon coloré et corps clair */}
            <span aria-hidden className="h-3 w-3.5 rounded-t-sm border border-black/30" style={{ backgroundColor: color }} />
            <span aria-hidden className="h-4 w-3.5 rounded-b-sm border border-t-0 border-black/25 bg-gradient-to-r from-white to-zinc-300">
              <span className="mx-auto mt-1 block h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }} />
            </span>
          </button>
        );
      })}
    </div>
  );
}
