/**
 * Console d'actions : on choisit le joueur, on tape l'action au moment où elle se produit (clic ou touche).
 * En dessous, la feuille d'actions : filtres, résumé, accès direct à l'image et lecture enchaînée des séquences.
 */
import { Check, ListVideo, Square, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { PlayerView } from '@/api/types';
import { cn } from '@/lib/utils';
import { PlayerPhoto } from '../roster/PlayerPhoto';
import { parseMarker, summarize, TAGS, tagColor, tagLabel, type GameEvent, type GameTag } from './gameTags';
import { formatTime, type Marker } from './videoApi';

type Filter = 'all' | 'attack' | 'defense';

export function GameTagPanel({ markers, players, editable, now, reelIndex, onTag, onRemove, onSeek, onReel, onStopReel }: {
  markers: Marker[]; players: PlayerView[]; editable: boolean; now: number;
  /** Action en cours de lecture enchaînée (null : lecture normale) */
  reelIndex: number | null;
  onTag: (label: string, color: string) => void; onRemove: (i: number) => void; onSeek: (t: number) => void;
  onReel: (events: GameEvent[]) => void; onStopReel: () => void;
}) {
  const [who, setWho] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [only, setOnly] = useState('');
  const events = useMemo(() => markers.map(parseMarker), [markers]);
  const shown = events.filter((e) => (filter === 'all' || e.tag?.side === filter) && (!only || e.player === only));
  const names = [...new Set(events.map((e) => e.player).filter((p): p is string => p !== null))].sort((a, b) => a.localeCompare(b, 'fr'));
  const sum = summarize(shown);
  const picked = players.find((p) => p.id === who);
  const name = picked?.lastName ?? null;
  const tag = (t: GameTag, made: boolean | null) => onTag(tagLabel(t, made, name), tagColor(t, made));

  // Raccourcis : la touche de l'action ; Maj pour un tir raté
  useEffect(() => {
    if (!editable) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || (el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.closest('[role="dialog"]')))) return;
      const t = TAGS.find((x) => x.key === e.key.toLowerCase());
      if (!t) return;
      e.preventDefault();
      onTag(tagLabel(t, t.shot ? !e.shiftKey : null, name), tagColor(t, t.shot ? !e.shiftKey : null));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editable, name, onTag]);

  const key = (t: GameTag) => <kbd aria-hidden="true" className="rounded border border-current/30 px-1 font-mono text-[10px] uppercase opacity-70">{t.key}</kbd>;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 text-sm">
      {editable && (
        <>
          <section aria-label="Joueur concerné">
            <p className="mb-1.5 flex items-baseline justify-between gap-2"><span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Joueur</span><span className="truncate font-semibold">{picked ? `#${picked.jerseyNumber ?? ''} ${picked.lastName}` : 'Action collective'}</span></p>
            <div className="flex gap-1.5 overflow-x-auto p-1 pb-2">
              <button type="button" aria-pressed={who === null} onClick={() => setWho(null)} className={cn('grid size-11 shrink-0 place-items-center rounded-full border text-[10px] font-bold uppercase', who === null ? 'ring-2 ring-nba-red' : 'text-muted-foreground')}>Équipe</button>
              {players.map((p) => (
                <button key={p.id} type="button" aria-pressed={who === p.id} aria-label={`${p.firstName} ${p.lastName}`} title={`${p.firstName} ${p.lastName}`} onClick={() => setWho(who === p.id ? null : p.id)}
                  className={cn('shrink-0 rounded-full transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-ring', who === p.id && 'ring-2 ring-nba-red')}>
                  <PlayerPhoto playerId={p.id} hasPhoto={p.hasPhoto} name={`${p.firstName} ${p.lastName}`} number={p.jerseyNumber} className="size-11" />
                </button>
              ))}
            </div>
          </section>
          {(['attack', 'defense'] as const).map((side) => (
            <section key={side} aria-label={side === 'attack' ? 'Attaque' : 'Défense'}>
              <p className="mb-1.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wider"><span aria-hidden="true" className={cn('h-3 w-1 -skew-x-12', side === 'attack' ? 'bg-chart-1' : 'bg-chart-2')} />{side === 'attack' ? 'Attaque' : 'Défense'}</p>
              <div className="grid grid-cols-2 gap-1.5">
                {TAGS.filter((t) => t.side === side).map((t) => t.shot ? (
                  <div key={t.code} className="flex items-stretch overflow-hidden rounded-md border">
                    <span className="flex min-w-0 flex-1 items-center justify-between gap-1 px-2 text-xs font-semibold">{t.short}{key(t)}</span>
                    <button type="button" aria-label={`${t.label} réussi`} onClick={() => tag(t, true)} className="grid w-9 place-items-center bg-emerald-700 text-white hover:bg-emerald-600 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white"><Check className="size-4" /></button>
                    <button type="button" aria-label={`${t.label} raté`} onClick={() => tag(t, false)} className="grid min-h-9 w-9 place-items-center bg-amber-700 text-white hover:bg-amber-600 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white"><X className="size-4" /></button>
                  </div>
                ) : (
                  <button key={t.code} type="button" onClick={() => tag(t, null)} aria-label={t.label}
                    className={cn('flex min-h-9 items-center justify-between gap-1 rounded-md px-2 text-left text-xs font-semibold text-white transition hover:brightness-125 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring', side === 'attack' ? 'bg-nba-blue' : 'bg-nba-red')}>{t.short}{key(t)}</button>
                ))}
              </div>
            </section>
          ))}
          <p className="text-xs text-muted-foreground">Au clavier : la lettre de l'action pendant la lecture. Pour un tir raté, ajoutez Maj.</p>
        </>
      )}

      <section aria-label="Feuille d'actions" className="grid grid-cols-[minmax(0,1fr)] gap-3 border-t pt-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {([['all', 'Tout'], ['attack', 'Attaque'], ['defense', 'Défense']] as const).map(([v, l]) => (
            <button key={v} type="button" aria-pressed={filter === v} onClick={() => setFilter(v)} className={cn('rounded-full border px-3 py-1 text-xs font-semibold', filter === v ? 'border-transparent bg-cta text-cta-foreground' : 'hover:bg-muted')}>{l}</button>
          ))}
          {names.length > 0 && (
            <select aria-label="Joueur affiché" value={only} onChange={(e) => setOnly(e.target.value)} className="ml-auto h-8 max-w-36 rounded-md border border-input bg-background px-2 text-xs">
              <option value="">Tous les joueurs</option>{names.map((n) => <option key={n}>{n}</option>)}
            </select>
          )}
        </div>
        {events.some((e) => e.tag) && (
          <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-lg border bg-border text-center">
            {([['Points', sum.points], ['Tirs', `${sum.made}/${sum.attempts}`], ['Rebonds', sum.rebounds], ['Passes D.', sum.assists], ['Balles perdues', sum.turnovers], ['Stops', sum.stops]] as const).map(([k, v]) => (
              <div key={k} className="flex flex-col-reverse bg-card px-1 py-1.5"><dt className="text-[10px] font-semibold uppercase text-muted-foreground">{k}</dt><dd className="text-lg font-black leading-tight tabular-nums">{v}</dd></div>
            ))}
          </dl>
        )}
        {reelIndex !== null
          ? <button type="button" onClick={onStopReel} className="flex items-center justify-center gap-2 rounded-md bg-nba-red py-2 font-semibold text-white"><Square className="size-4 fill-current" />Arrêter l'enchaînement</button>
          : <button type="button" disabled={shown.length === 0} onClick={() => onReel(shown)} className="flex items-center justify-center gap-2 rounded-md border py-2 font-semibold transition-colors hover:bg-muted disabled:opacity-50"><ListVideo className="size-4" />Enchaîner {shown.length > 1 ? `les ${shown.length} séquences` : 'la séquence'}</button>}
        {shown.length === 0 ? <p className="text-muted-foreground">{events.length === 0 ? (editable ? 'Lancez la vidéo et taguez la première action.' : 'Aucune action repérée.') : 'Aucune action pour ce filtre.'}</p> : (
          <ol className="grid">
            {shown.map((e) => (
              <li key={`${e.index}-${e.t}`} className={cn('flex items-center gap-2 rounded-md border-b px-1 py-0.5 last:border-b-0', (reelIndex === e.index || Math.abs(now - e.t) < 0.6) && 'bg-primary/10')}>
                <button type="button" onClick={() => onSeek(Math.max(0, e.t - 2))} className="flex min-w-0 flex-1 items-center gap-2 py-1.5 text-left hover:underline">
                  <span aria-hidden="true" className="h-6 w-1 shrink-0 rounded-full" style={{ background: e.color }} />
                  <span className="w-12 shrink-0 font-mono text-xs tabular-nums text-muted-foreground">{formatTime(e.t, false)}</span>
                  <span className="min-w-0 leading-tight"><span className="block truncate font-semibold">{e.tag ? `${e.tag.label}${e.made === null ? '' : e.made ? ' réussi' : ' raté'}` : e.label}</span>{e.player && <span className="block truncate text-xs text-muted-foreground">{e.player}</span>}</span>
                </button>
                {editable && <button type="button" aria-label={`Supprimer ${e.label} à ${formatTime(e.t, false)}`} onClick={() => onRemove(e.index)} className="grid size-8 shrink-0 place-items-center rounded text-muted-foreground hover:bg-destructive/10 hover:text-destructive"><Trash2 className="size-3.5" /></button>}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

/** Pistes du match sous le lecteur : attaque et défense sur toute la durée, avec la tête de lecture. */
export function GameTracks({ markers, duration, now, onSeek }: { markers: Marker[]; duration: number; now: number; onSeek: (t: number) => void }) {
  const events = useMemo(() => markers.map(parseMarker), [markers]);
  if (duration <= 0 || events.length === 0) return null;
  const rows = [
    { label: 'Attaque', list: events.filter((e) => e.tag?.side === 'attack') },
    { label: 'Défense', list: events.filter((e) => e.tag?.side === 'defense') },
    { label: 'Repères', list: events.filter((e) => !e.tag) },
  ].filter((r) => r.list.length > 0);
  return (
    <div className="mt-3 grid gap-1" aria-label="Pistes des actions">
      {rows.map((r) => (
        <div key={r.label} className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wide text-white/75">{r.label}</span>
          <div className="relative h-7 rounded bg-white/[0.07]">
            {r.list.map((e) => (
              <button key={`${e.index}-${e.t}`} type="button" title={`${e.label} · ${formatTime(e.t, false)}`} aria-label={`${e.label} à ${formatTime(e.t, false)}`} onClick={() => onSeek(Math.max(0, e.t - 2))}
                className="absolute inset-y-1 w-2 -translate-x-1/2 rounded-sm transition-transform hover:scale-y-125 focus-visible:outline-2 focus-visible:outline-white" style={{ left: `${Math.min(100, (e.t / duration) * 100)}%`, background: e.color }} />
            ))}
            <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-0.5 bg-white" style={{ left: `${Math.min(100, (now / duration) * 100)}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}
