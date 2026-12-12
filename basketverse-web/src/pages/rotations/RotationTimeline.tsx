/**
 * Chronologie des rotations (F-ROT-05) : une ligne par joueur, une case par minute, les périodes séparées.
 * Mode « Prévu » : le plan. Mode « Réalisé » : les minutes jouées ; les minutes à venir montrent le prévu en pâle.
 * Colonnes de droite (calculées par le serveur) : temps de jeu, temps sur le banc, temps réel, cible (F-ROT-02).
 */
import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router';
import { cn } from '@/lib/utils';
import type { Analysis, FormatView, Lineup, RosterPlayer } from './rotationApi';
import { slotLabel, stintsOf } from './rotationApi';
import { PlayerPhoto } from '../roster/PlayerPhoto';

export type Mode = 'planned' | 'actual';

export function RotationTimeline({ format, players, planned, actual, mode, analysis, highlight, selected, canEdit, playhead, photos, onCell }: {
  format: FormatView; players: RosterPlayer[]; planned: Lineup[]; actual: (Lineup | null)[]; mode: Mode; analysis: Analysis | null;
  highlight: Set<number>; selected: { playerId: string; slot: number } | null; canEdit: boolean;
  /** Minute affichée sur le terrain, repérée sur toute la hauteur */
  playhead: number;
  /** Joueurs qui ont une photo */
  photos: ReadonlySet<string>;
  onCell: (playerId: string, slot: number) => void;
}) {
  const S = format.slots;
  const slots = Array.from({ length: S }, (_, s) => s);
  const stat = (id: string) => analysis?.players.find((p) => p.playerId === id);
  const showActual = (analysis?.playedSlots ?? 0) > 0;
  const columns = `minmax(11rem, 13.5rem) repeat(${S}, minmax(0.75rem, 1fr)) 3.5rem 3rem ${showActual ? '3rem ' : ''}4.5rem`;
  const periodStart = (s: number) => s > 0 && s % format.periodMinutes === 0;
  const count = (s: number) => (mode === 'actual' && actual[s] ? actual[s]! : planned[s] ?? []).length;
  // Comme sur une feuille de rotation : le cinq de départ, puis les remplaçants dans l'ordre d'entrée, puis les absents
  const order = useMemo(() => {
    const starters = planned[0] ?? [];
    const entry = (id: string) => { const i = planned.findIndex((l) => l.includes(id)); return i < 0 ? S : i; };
    const total = (id: string) => planned.filter((l) => l.includes(id)).length;
    return [...players].sort((a, b) => Number(b.available) - Number(a.available) || Number(starters.includes(b.id)) - Number(starters.includes(a.id))
      || entry(a.id) - entry(b.id) || total(b.id) - total(a.id));
  }, [players, planned, S]);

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
      <div ref={gridRef} role="grid" aria-label="Chronologie des rotations : flèches pour parcourir, Entrée pour changer une case" className="grid min-w-[56rem] items-center text-sm" style={{ gridTemplateColumns: columns }}>
        {/* En-tête : périodes */}
        <div role="row" className="contents">
          <span role="columnheader" />
          {Array.from({ length: format.periods }, (_, q) => (
            <span key={q} role="columnheader" className={cn('border-b-2 border-chart-1 pb-1 text-center text-xs font-black uppercase tracking-wider', q > 0 && 'ml-1')}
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
          <span role="columnheader"><span className="sr-only">Minute</span></span>
          {slots.map((s) => (
            <span key={s} role="columnheader" aria-label={slotLabel(format, s)} className={cn('mt-1 text-center text-[10px] tabular-nums text-muted-foreground', periodStart(s) && 'ml-1', highlight.has(s) && 'rounded-sm bg-warning/30 text-foreground', s === playhead && 'rounded-sm bg-nba-red font-bold text-white')}>
              {(s % format.periodMinutes) + 1}
            </span>
          ))}
          <span role="columnheader" /><span role="columnheader" />{showActual && <span role="columnheader" />}<span role="columnheader" />
        </div>

        {order.map((p, row) => {
          const st = stat(p.id);
          const starter = planned[0]?.includes(p.id) ?? false;
          const shown = slots.map((s) => (mode === 'actual' && actual[s] ? actual[s] : planned[s]));
          const stints = stintsOf(shown, p.id);
          return (
            <div key={p.id} role="row" className="contents">
              <span role="rowheader" className={cn('flex min-w-0 items-center gap-2 border-t py-1 pr-3', !p.available && 'opacity-60')} title={p.available ? undefined : `Indisponible (${p.unavailableReason})`}>
                <PlayerPhoto playerId={p.id} hasPhoto={photos.has(p.id)} name={`${p.firstName} ${p.lastName}`} number={p.jerseyNumber} className={cn('size-9 ring-2', starter ? 'ring-chart-1' : 'ring-chart-2', !p.available && 'ring-border grayscale')} />
                <span className="min-w-0 leading-tight">
                  <Link to={`/effectif/${p.id}`} tabIndex={-1} className="block truncate font-semibold hover:underline">{p.lastName}</Link>
                  <span className="block truncate text-xs text-muted-foreground">{p.jerseyNumber != null ? `#${p.jerseyNumber} · ` : ''}{p.positions.map((c) => c.toUpperCase()).join('/')}</span>
                </span>
              </span>
              {slots.map((s) => {
                const locked = !canEdit || !p.available || planned.length === 0;
                const plannedOn = planned[s]?.includes(p.id) ?? false;
                const real = actual[s];
                const on = mode === 'actual' && real ? real.includes(p.id) : plannedOn;
                const pending = mode === 'actual' && !real;
                const differs = mode === 'actual' && real != null && real.includes(p.id) !== plannedOn;
                const isSel = selected?.playerId === p.id && selected.slot === s;
                const stint = stints.find((x) => x.start <= s && x.end >= s);
                const first = stint?.start === s || periodStart(s);
                const end = stint?.end === s || periodStart(s + 1);
                const state = on ? 'sur le terrain' : 'sur le banc';
                return (
                  <button key={s} type="button" role="gridcell" aria-disabled={locked || undefined} data-cell={`${row}:${s}`}
                    tabIndex={cur[0] === row && cur[1] === s ? 0 : -1}
                    aria-label={`${p.label}, ${slotLabel(format, s)}, ${pending ? 'prévu ' : ''}${state}${differs ? ', différent du prévu' : ''}`}
                    onClick={() => { setCursor([row, s]); if (!locked) onCell(p.id, s); }}
                    onKeyDown={(e) => onKey(e, row, s)}
                    className={cn('group/cell relative flex h-full min-h-11 items-center border-t focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring', locked && 'cursor-default', periodStart(s) && 'ml-1',
                      s === playhead && 'bg-nba-red/10', highlight.has(s) && 'bg-warning/25', isSel && 'z-10 outline outline-2 -outline-offset-2 outline-foreground')}>
                    <span aria-hidden="true" className={cn('h-7 w-full transition-colors',
                      on ? cn(starter ? 'bg-chart-1' : 'bg-chart-2', pending && 'opacity-35', !locked && 'group-hover/cell:brightness-125', first && 'rounded-l-md', end && 'rounded-r-md')
                        : !locked && 'group-hover/cell:rounded group-hover/cell:bg-muted-foreground/25',
                      differs && 'ring-2 ring-inset ring-warning')} />
                    {stint && stint.start === s && stint.length > 1 && (
                      <span aria-hidden="true" className={cn('pointer-events-none absolute left-1.5 z-[1] text-xs font-bold tabular-nums', pending ? 'text-foreground' : 'text-white')}>{stint.length}′</span>
                    )}
                  </button>
                );
              })}
              <span role="gridcell" className="flex h-full items-center justify-end border-t text-lg font-black tabular-nums">{p.available ? st?.plannedMinutes ?? '—' : '—'}</span>
              <span role="gridcell" className="flex h-full items-center justify-end border-t font-mono tabular-nums text-muted-foreground">{p.available ? st?.benchMinutes ?? '—' : '—'}</span>
              {showActual && <span role="gridcell" className="flex h-full items-center justify-end border-t font-mono tabular-nums">{st?.actualMinutes ?? '—'}</span>}
              <span role="gridcell" className={cn('flex h-full items-center justify-end border-t text-right text-xs tabular-nums', st?.targetStatus === 'OK' && 'text-success',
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
