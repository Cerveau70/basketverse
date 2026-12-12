/**
 * Chronologie des rotations (F-ROT-05) : une ligne par joueur, une case par minute, les périodes séparées.
 * Mode « Prévu » : le plan. Mode « Réalisé » : les minutes jouées ; les minutes à venir montrent le prévu en pâle.
 * Colonnes de droite (calculées par le serveur) : temps de jeu, temps sur le banc, temps réel, cible (F-ROT-02).
 */
import { useRef, useState, type KeyboardEvent } from 'react';
import { cn } from '@/lib/utils';
import type { Analysis, FormatView, Lineup, RosterPlayer } from './rotationApi';
import { slotLabel } from './rotationApi';

export type Mode = 'planned' | 'actual';

export function RotationTimeline({ format, players, planned, actual, mode, analysis, highlight, selected, canEdit, onCell }: {
  format: FormatView; players: RosterPlayer[]; planned: Lineup[]; actual: (Lineup | null)[]; mode: Mode; analysis: Analysis | null;
  highlight: Set<number>; selected: { playerId: string; slot: number } | null; canEdit: boolean;
  onCell: (playerId: string, slot: number) => void;
}) {
  const S = format.slots;
  const slots = Array.from({ length: S }, (_, s) => s);
  const stat = (id: string) => analysis?.players.find((p) => p.playerId === id);
  const showActual = (analysis?.playedSlots ?? 0) > 0;
  const columns = `minmax(8.5rem, 11rem) repeat(${S}, minmax(0.75rem, 1fr)) 3rem 3rem ${showActual ? '3rem ' : ''}4.5rem`;
  const periodStart = (s: number) => s > 0 && s % format.periodMinutes === 0;
  const count = (s: number) => (mode === 'actual' && actual[s] ? actual[s]! : planned[s] ?? []).length;
  const order = [...players].sort((a, b) => Number(b.available) - Number(a.available));

  // Grille ARIA (NF-07) : un seul arrêt de tabulation, déplacement aux flèches, Début/Fin sur la ligne,
  // Ctrl+Début/Fin aux coins. Les cases non modifiables restent atteignables pour être lues.
  const [cursor, setCursor] = useState<[number, number]>([0, 0]);
  const gridRef = useRef<HTMLDivElement>(null);
  // Effectif ou format changé : la case active reste dans la grille
  const cur = [Math.min(cursor[0], Math.max(0, order.length - 1)), Math.min(cursor[1], S - 1)] as const;
  const moveTo = (r: number, c: number) => {
    const row = Math.max(0, Math.min(order.length - 1, r));
    const col = Math.max(0, Math.min(S - 1, c));
    setCursor([row, col]);
    gridRef.current?.querySelector<HTMLElement>(`[data-cell="${row}:${col}"]`)?.focus();
  };
  const onKey = (e: KeyboardEvent, r: number, c: number) => {
    const ctrl = e.ctrlKey || e.metaKey;
    const next: Record<string, [number, number]> = {
      ArrowRight: [r, c + 1], ArrowLeft: [r, c - 1], ArrowDown: [r + 1, c], ArrowUp: [r - 1, c],
      Home: ctrl ? [0, 0] : [r, 0], End: ctrl ? [order.length - 1, S - 1] : [r, S - 1],
      PageDown: [r, c + format.periodMinutes], PageUp: [r, c - format.periodMinutes],
    };
    const to = next[e.key];
    if (!to) return;
    e.preventDefault();
    moveTo(to[0], to[1]);
  };

  return (
    <div className="overflow-x-auto">
      <div ref={gridRef} role="grid" aria-label="Chronologie des rotations : flèches pour parcourir, Entrée pour changer une case" className="grid min-w-[56rem] items-center gap-y-1 text-sm" style={{ gridTemplateColumns: columns }}>
        {/* En-tête : périodes */}
        <div role="row" className="contents">
          <span role="columnheader" />
          {Array.from({ length: format.periods }, (_, q) => (
            <span key={q} role="columnheader" className={cn('text-center text-xs font-medium text-muted-foreground', q > 0 && 'border-l-2 border-background')}
              style={{ gridColumn: `span ${format.periodMinutes}` }}>
              {format.periodLabel} {q + 1}
            </span>
          ))}
          <span role="columnheader" className="text-right text-xs text-muted-foreground" title="Temps de jeu prévu">Min</span>
          <span role="columnheader" className="text-right text-xs text-muted-foreground" title="Temps sur le banc">Banc</span>
          {showActual && <span role="columnheader" className="text-right text-xs text-muted-foreground" title="Temps de jeu réel">Réel</span>}
          <span role="columnheader" className="text-right text-xs text-muted-foreground">Cible</span>
        </div>
        {/* En-tête : minutes */}
        <div role="row" className="contents">
          <span role="columnheader" className="sr-only">Minute</span>
          {slots.map((s) => (
            <span key={s} role="columnheader" aria-label={slotLabel(format, s)} className={cn('text-center text-[10px] tabular-nums text-muted-foreground', periodStart(s) && 'ml-1', highlight.has(s) && 'rounded-sm bg-warning/30 text-foreground')}>
              {(s % format.periodMinutes) + 1}
            </span>
          ))}
          <span role="columnheader" /><span role="columnheader" />{showActual && <span role="columnheader" />}<span role="columnheader" />
        </div>

        {order.map((p, row) => {
          const st = stat(p.id);
          return (
            <div key={p.id} role="row" className="contents">
              <span role="rowheader" className={cn('truncate pr-2', !p.available && 'text-muted-foreground line-through')} title={p.available ? `${p.firstName} ${p.lastName}` : `Indisponible (${p.unavailableReason})`}>
                {p.label}
                {st?.starter && <span className="ml-1 text-[10px] font-semibold text-primary" title="Cinq de départ">5</span>}
              </span>
              {slots.map((s) => {
                const locked = !canEdit || !p.available || planned.length === 0;
                const plannedOn = planned[s]?.includes(p.id) ?? false;
                const real = actual[s];
                const on = mode === 'actual' && real ? real.includes(p.id) : plannedOn;
                const pending = mode === 'actual' && !real;
                const differs = mode === 'actual' && real != null && real.includes(p.id) !== plannedOn;
                const isSel = selected?.playerId === p.id && selected.slot === s;
                const state = on ? 'sur le terrain' : 'sur le banc';
                return (
                  <button key={s} type="button" role="gridcell" aria-disabled={locked || undefined} data-cell={`${row}:${s}`}
                    tabIndex={cur[0] === row && cur[1] === s ? 0 : -1}
                    aria-label={`${p.label}, ${slotLabel(format, s)}, ${pending ? 'prévu ' : ''}${state}${differs ? ', différent du prévu' : ''}`}
                    onClick={() => { setCursor([row, s]); if (!locked) onCell(p.id, s); }}
                    onKeyDown={(e) => onKey(e, row, s)}
                    className={cn('h-5 rounded-[3px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring', locked && 'cursor-default', periodStart(s) && 'ml-1',
                      on ? (pending ? 'bg-primary/30' : 'bg-primary hover:bg-primary/80') : (pending ? 'bg-muted/40' : 'bg-muted hover:bg-muted-foreground/30'),
                      differs && 'ring-2 ring-inset ring-warning', highlight.has(s) && !on && 'bg-warning/20',
                      isSel && 'outline outline-2 outline-offset-1 outline-foreground')} />
                );
              })}
              <span role="gridcell" className="text-right font-mono tabular-nums">{p.available ? st?.plannedMinutes ?? '—' : '—'}</span>
              <span role="gridcell" className="text-right font-mono tabular-nums text-muted-foreground">{p.available ? st?.benchMinutes ?? '—' : '—'}</span>
              {showActual && <span role="gridcell" className="text-right font-mono tabular-nums">{st?.actualMinutes ?? '—'}</span>}
              <span role="gridcell" className={cn('text-right text-xs tabular-nums', st?.targetStatus === 'OK' && 'text-success',
                (st?.targetStatus === 'BELOW' || st?.targetStatus === 'ABOVE') && 'font-semibold text-warning')}>
                {st?.targetMinutes != null ? `${st.targetMinutes} min` : p.available ? 'auto' : p.unavailableReason}
              </span>
            </div>
          );
        })}

        {/* Contrôle : joueurs sur le terrain par minute */}
        <div role="row" className="contents">
          <span role="rowheader" className="pt-1 text-xs text-muted-foreground">Sur le terrain</span>
          {slots.map((s) => {
            const n = count(s);
            return (
              <span key={s} role="gridcell" className={cn('pt-1 text-center text-[10px] tabular-nums', periodStart(s) && 'ml-1',
                n === format.lineupSize ? 'text-muted-foreground' : 'font-bold text-destructive')}>{planned.length ? n : ''}</span>
            );
          })}
          <span role="gridcell" /><span role="gridcell" />{showActual && <span role="gridcell" />}<span role="gridcell" />
        </div>
      </div>
    </div>
  );
}
