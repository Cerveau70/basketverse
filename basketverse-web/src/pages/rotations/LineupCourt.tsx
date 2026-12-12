/**
 * Le cinq sur le parquet, minute par minute : les joueurs entrent et sortent du banc pendant la lecture.
 * À droite, les relais en cours, l'équilibre du cinq (meneur, intérieur, taille) et le prochain changement.
 */
import { ArrowDownRight, ArrowUpRight, CircleCheck, Pause, Play, SkipBack, SkipForward, TriangleAlert } from 'lucide-react';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import type { PlayerView } from '@/api/types';
import { CourtStage } from '@/components/nba/CourtStage';
import { projector, STAGE } from '@/components/nba/courtProjection';
import type { FieldSpec } from '@/engine/tactic/model';
import { cn } from '@/lib/utils';
import { PlayerPhoto } from '../roster/PlayerPhoto';
import { assignPositions, slotLabel, stintsOf, type FormatView, type Lineup, type RosterPlayer } from './rotationApi';

/** Placement d'attaque par poste, du meneur (en tête de raquette) au pivot (poste bas). */
const SPOTS: [number, number][] = [[0.61, 0.5], [0.715, 0.15], [0.715, 0.85], [0.83, 0.33], [0.875, 0.64]];
const COURT_RATIO = STAGE.w / STAGE.h;
const project = projector('HALF');

export function LineupCourt({ format, players, positions, lineups, roster, field, slot, onSlot }: {
  format: FormatView; players: RosterPlayer[]; positions: { code: string; label: string }[]; lineups: Lineup[];
  roster: PlayerView[]; field: FieldSpec; slot: number; onSlot: (s: number) => void;
}) {
  const [playing, setPlaying] = useState(false);
  const last = lineups.length - 1;
  useEffect(() => {
    if (!playing) return;
    if (slot >= last) {
      setPlaying(false);
      return;
    }
    const t = setTimeout(() => onSlot(slot + 1), 900);
    return () => clearTimeout(t);
  }, [playing, slot, last, onSlot]);

  const lineup = useMemo(() => lineups[slot] ?? [], [lineups, slot]);
  const codes = useMemo(() => positions.slice(0, format.lineupSize).map((p) => p.code), [positions, format.lineupSize]);
  const placed = useMemo(() => assignPositions(lineup, players, codes), [lineup, players, codes]);
  const bench = players.filter((p) => p.available && !lineup.includes(p.id));
  const view = (id: string) => roster.find((p) => p.id === id);
  const label = (id: string) => players.find((p) => p.id === id);

  const changes = useMemo(() => lineups.flatMap((l, s) => {
    const prev = lineups[s - 1];
    if (!prev) return [];
    const inn = l.filter((id) => !prev.includes(id));
    const out = prev.filter((id) => !l.includes(id));
    return inn.length || out.length ? [{ slot: s, in: inn, out }] : [];
  }), [lineups]);
  const now = changes.find((c) => c.slot === slot);
  const next = changes.find((c) => c.slot > slot);
  const previous = [...changes].reverse().find((c) => c.slot < slot);

  // Équilibre du cinq : un porteur de balle et un intérieur restent les deux repères d'une rotation
  const has = (...wanted: string[]) => lineup.some((id) => label(id)?.positions.some((c) => wanted.includes(c)));
  const heights = lineup.map((id) => view(id)?.heightCm).filter((h): h is number => h != null);
  const checks = codes.includes('pg') && codes.includes('c') ? [
    { ok: has('pg'), yes: 'Un meneur organise le jeu', no: 'Aucun meneur sur le terrain' },
    { ok: has('c', 'pf'), yes: 'Cercle et rebond protégés', no: 'Aucun intérieur sur le terrain' },
  ] : [];

  // Où dessiner chaque joueur : sur le terrain à son poste, sinon sur le banc. Un seul élément par joueur, qui glisse de l'un à l'autre.
  const benchRow = 0.83;
  const place = (id: string): { style: CSSProperties; on: boolean } => {
    const i = placed.indexOf(id);
    if (i >= 0) {
      const [x, y] = SPOTS[i % SPOTS.length]!;
      const p = project(x, y);
      return { on: true, style: { left: `${(p.x / STAGE.w) * 100}%`, top: `${(p.y / STAGE.h) * benchRow * 100}%`, width: `${14.5 * p.s}%`, zIndex: Math.round(p.y) } };
    }
    const b = bench.findIndex((p) => p.id === id);
    const w = Math.min(8, 96 / Math.max(1, bench.length));
    return { on: false, style: { left: `${50 + (b - (bench.length - 1) / 2) * w}%`, top: '96.5%', width: `${w * 0.82}%`, zIndex: 300 } };
  };

  return (
    <section data-theme="dark" aria-label="Le cinq sur le terrain" className="overflow-hidden rounded-xl border border-white/10 bg-[#071226] text-white shadow-lg">
      <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="relative">
          <div className="relative" style={{ aspectRatio: `${COURT_RATIO * benchRow}` }}>
            <div className="absolute inset-x-0 top-0" style={{ height: `${benchRow * 100}%` }}><CourtStage field={field} className="h-full" /></div>
            <p className="absolute left-3 top-3 z-10 rounded-md bg-[#071226]/85 px-3 py-1.5 leading-none">
              <span className="block text-[10px] font-bold uppercase tracking-widest text-white/70">{format.periodLabel} {Math.floor(slot / format.periodMinutes) + 1}</span>
              <span className="text-2xl font-black tabular-nums">{format.periodMinutes - (slot % format.periodMinutes)}:00</span>
            </p>
            <span aria-hidden="true" className="absolute inset-x-0 bottom-0 grid place-items-start bg-[#0d1d3a] pl-3 pt-1 text-[10px] font-bold uppercase tracking-widest text-white/60" style={{ height: `${(1 - benchRow) * 100}%` }}>Banc</span>
            {players.filter((p) => p.available).map((p) => {
              const at = place(p.id);
              const v = view(p.id);
              const entering = at.on && now?.in.includes(p.id);
              return (
                <div key={p.id} className="absolute -translate-x-1/2 -translate-y-full transition-all duration-700 ease-in-out motion-reduce:transition-none" style={at.style}>
                  <PlayerPhoto playerId={p.id} hasPhoto={v?.hasPhoto ?? false} name={`${p.firstName} ${p.lastName}`} number={p.jerseyNumber}
                    className={cn('aspect-square w-full border-2 bg-gradient-to-b from-[#dfe8f7] to-[#9db4d8] shadow-[0_6px_12px_rgba(0,0,0,0.45)] transition-colors',
                      entering ? 'border-emerald-400' : at.on ? 'border-white' : 'border-white/25')} />
                  {at.on && (
                    <span className="absolute left-1/2 top-full -mt-2 -translate-x-1/2 whitespace-nowrap rounded bg-[#071226] px-1.5 py-0.5 text-[10px] font-bold uppercase leading-tight shadow sm:text-xs">
                      <span className="text-[#8fbcff]">{codes[placed.indexOf(p.id)]?.toUpperCase()}</span> {p.lastName}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex items-center gap-2 border-t border-white/10 px-3 py-2.5">
            <button type="button" onClick={() => { if (slot >= last) onSlot(0); setPlaying((x) => !x); }} aria-label={playing ? 'Mettre en pause' : 'Dérouler le match'}
              className="grid size-10 shrink-0 place-items-center rounded-full bg-nba-red text-white transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
              {playing ? <Pause className="size-5" /> : <Play className="size-5 translate-x-px" />}
            </button>
            <button type="button" aria-label="Changement précédent" disabled={slot === 0} onClick={() => { setPlaying(false); onSlot(previous?.slot ?? 0); }} className="grid size-9 place-items-center rounded-md hover:bg-white/10 disabled:opacity-40"><SkipBack className="size-4" /></button>
            <input type="range" min={0} max={Math.max(0, last)} step={1} value={slot} aria-label="Minute du match" aria-valuetext={slotLabel(format, slot)}
              onChange={(e) => { setPlaying(false); onSlot(Number(e.target.value)); }} className="min-w-0 flex-1 accent-[#f0445c]" />
            <button type="button" aria-label="Changement suivant" disabled={!next} onClick={() => { setPlaying(false); if (next) onSlot(next.slot); }} className="grid size-9 place-items-center rounded-md hover:bg-white/10 disabled:opacity-40"><SkipForward className="size-4" /></button>
            <span className="w-16 shrink-0 text-right text-sm font-bold tabular-nums">{slotLabel(format, slot)}</span>
          </div>
        </div>

        <div className="flex flex-col gap-4 border-t border-white/10 p-4 lg:border-l lg:border-t-0">
          <div>
            <h3 className="mb-2 text-xs font-bold uppercase tracking-widest text-white/70">En jeu</h3>
            <ul className="grid gap-2">
              {placed.map((id, i) => {
                const p = id ? label(id) : undefined;
                if (!id || !p) return <li key={i} className="text-sm text-[#ff9aa8]">{codes[i]?.toUpperCase()} : poste vide</li>;
                const stint = stintsOf(lineups, id).find((s) => s.start <= slot && s.end >= slot);
                const run = stint ? slot - stint.start + 1 : 0;
                const total = lineups.slice(0, slot + 1).filter((l) => l.includes(id)).length;
                return (
                  <li key={id} className="grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-2 text-sm">
                    <span className="rounded bg-white/10 py-0.5 text-center text-xs font-bold">{codes[i]?.toUpperCase()}</span>
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{p.label}</span>
                      <span className="mt-1 block h-1 overflow-hidden rounded-full bg-white/15"><span className={cn('block h-full rounded-full transition-all duration-500', run > 8 ? 'bg-[#f0445c]' : 'bg-[#5b9bff]')} style={{ width: `${Math.min(100, run * 10)}%` }} /></span>
                    </span>
                    <span className="text-right text-xs leading-tight text-white/75"><span className="block font-bold tabular-nums text-white">{total} min</span>relais {run}′</span>
                  </li>
                );
              })}
            </ul>
          </div>

          <ul className="grid gap-1.5 border-t border-white/10 pt-3 text-sm">
            {checks.map((c) => (
              <li key={c.yes} className={cn('flex items-center gap-2', c.ok ? 'text-white/85' : 'font-semibold text-[#ff9aa8]')}>
                {c.ok ? <CircleCheck className="size-4 text-emerald-400" aria-hidden="true" /> : <TriangleAlert className="size-4" aria-hidden="true" />}{c.ok ? c.yes : c.no}
              </li>
            ))}
            {heights.length > 0 && <li className="text-white/75">Taille moyenne du cinq : <b className="text-white">{(heights.reduce((a, b) => a + b, 0) / heights.length / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m</b></li>}
          </ul>

          {(now ?? next) && (
            <div className="mt-auto rounded-lg bg-white/[0.07] p-3 text-sm" aria-live={playing ? 'off' : 'polite'}>
              <p className="mb-1 text-xs font-bold uppercase tracking-widest text-white/70">{now ? 'Changement en cours' : `Prochain changement · ${slotLabel(format, next!.slot)}`}</p>
              <p className="flex items-start gap-1.5 text-emerald-300"><ArrowUpRight className="mt-0.5 size-4 shrink-0" aria-label="Entrent" />{(now ?? next)!.in.map((id) => label(id)?.label ?? '?').join(', ')}</p>
              <p className="flex items-start gap-1.5 text-[#ff9aa8]"><ArrowDownRight className="mt-0.5 size-4 shrink-0" aria-label="Sortent" />{(now ?? next)!.out.map((id) => label(id)?.label ?? '?').join(', ')}</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
