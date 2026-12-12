/**
 * Tirs du match (F-MAT-05, F-IMM-02) : carte des tirs placés, carte de chaleur 2D ou 3D, réussite par zone.
 * En saisie, un clic sur le terrain enregistre un tir du joueur choisi ; le serveur en déduit 2 ou 3 points.
 */
import { Box, Square } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { describeError } from '@/api/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import type { FieldSpec } from '@/engine/tactic/model';
import { cn } from '@/lib/utils';
import { zoneSummary } from '@/three/heat';
import { eventLabel, matchApi, pct, type MatchStats } from './matchApi';
import { ShotChart, ShotLegend } from './ShotChart';
import { radioGroup } from '@/lib/radioGroup';

const ShotHeat3D = lazy(() => import('@/three/ShotHeat3D'));

export function ShotViews({ field, shots, onPlace }: {
  field: FieldSpec; shots: { id?: string; x: number; y: number; made: boolean; type: string; title?: string }[];
  onPlace?: ((x: number, y: number) => void) | undefined;
}) {
  const [view, setView] = useState<'2d' | '3d'>('2d');
  const [heat, setHeat] = useState(true);
  const zones = zoneSummary(shots, field.lengthM, field.widthM);
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_18rem] [&>*]:min-w-0">
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-0.5 rounded-md border p-0.5" role="radiogroup" {...radioGroup} aria-label="Vue de la carte">
            {(['2d', '3d'] as const).map((m) => (
              <button key={m} type="button" role="radio" aria-checked={view === m} onClick={() => setView(m)}
                className={cn('inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-semibold', view === m ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted')}>
                {m === '2d' ? <Square className="size-3.5" /> : <Box className="size-3.5" />}{m === '2d' ? '2D' : '3D'}
              </button>
            ))}
          </div>
          {view === '2d' && (
            <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={heat} onChange={(e) => setHeat(e.target.checked)} />Carte de chaleur</label>
          )}
          <span className="ml-auto text-sm text-muted-foreground">{shots.length} tir(s) placé(s)</span>
        </div>
        {view === '2d' ? (
          <>
            <ShotChart field={field} shots={shots} heat={heat} onPlace={onPlace} />
            <ShotLegend heat={heat} />
          </>
        ) : (
          <div className="h-[30rem] overflow-hidden rounded-lg">
            <Suspense fallback={<div className="grid h-full place-items-center bg-[#0b0d12] text-sm text-white/70">Chargement de la vue 3D…</div>}>
              <ShotHeat3D field={field} shots={shots} />
            </Suspense>
          </div>
        )}
      </div>
      <Card className="h-fit">
        <CardHeader className="pb-2"><CardTitle className="text-sm">Réussite par zone</CardTitle></CardHeader>
        <CardContent>
          <table className="w-full text-sm tabular-nums">
            <tbody className="divide-y">
              {zones.map((z) => (
                <tr key={z.label}>
                  <td className="py-1.5">{z.label}</td>
                  <td className="text-right">{z.made}/{z.att}</td>
                  <td className="w-16 text-right font-medium">{pct(z.att ? Math.round((1000 * z.made) / z.att) / 10 : null)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}

export function GameShots({ data, field, onChange, onError }: { data: MatchStats; field: FieldSpec; onChange: (d: MatchStats) => void; onError: (m: string | null) => void }) {
  const edit = data.canEdit && data.played;
  const shooters = data.roster.filter((p) => p.available);
  const [player, setPlayer] = useState<string | null>(shooters[0]?.id ?? null);
  const [made, setMade] = useState(true);
  const [filter, setFilter] = useState<string>('');
  const fieldGoal = data.catalog.scoring.find((s) => s.fieldGoal);
  const name = (id: string | null) => (id ? data.roster.find((p) => p.id === id)?.label ?? data.players.find((x) => x.player.id === id)?.player.label ?? '' : 'Équipe');
  const shots = data.events.filter((e) => e.x != null && e.y != null && (!filter || e.playerId === filter))
    .map((e) => ({ id: e.id, x: e.x!, y: e.y!, made: !!e.made, type: e.type, title: `${name(e.playerId)} · ${eventLabel(data.catalog, e.type, e.made)}` }));

  const place = async (x: number, y: number) => {
    if (!fieldGoal) return;
    onError(null);
    try {
      await matchApi.addEvent(data.gameId, { playerId: player, type: fieldGoal.code, made, x, y });
      onChange(await matchApi.stats(data.gameId));
    } catch (e) { onError(describeError(e)); }
  };
  const lastPlaced = [...data.events].reverse().find((e) => e.x != null);

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Carte des tirs</CardTitle>
        <CardDescription>
          {edit ? 'Choisissez le tireur et le résultat, puis cliquez à l’endroit du tir : la valeur (2 ou 3 points) est déduite de la position par le serveur.'
            : 'Tirs placés sur le terrain pendant la saisie.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        {edit && (
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Tireur" className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={player ?? ''} onChange={(e) => setPlayer(e.target.value || null)}>
              {shooters.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
            <div className="flex gap-0.5 rounded-md border p-0.5" role="radiogroup" {...radioGroup} aria-label="Résultat du tir">
              {[true, false].map((m) => (
                <button key={String(m)} type="button" role="radio" aria-checked={made === m} onClick={() => setMade(m)}
                  className={cn('rounded px-3 py-1 text-sm', made === m ? (m ? 'bg-success text-background' : 'bg-foreground text-background') : 'text-muted-foreground hover:bg-muted')}>
                  {m ? 'Réussi' : 'Manqué'}
                </button>
              ))}
            </div>
            {lastPlaced && (
              <Button size="sm" variant="ghost" onClick={() => void matchApi.removeEvent(lastPlaced.id).then(() => matchApi.stats(data.gameId)).then(onChange).catch((e) => onError(describeError(e)))}>
                Retirer le dernier tir placé
              </Button>
            )}
          </div>
        )}
        {!data.ownOnly && (
          <select aria-label="Filtrer par joueur" className="h-9 w-56 rounded-md border border-input bg-background px-2 text-sm" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">Tous les joueurs</option>
            {data.roster.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        )}
        <ShotViews field={field} shots={shots} onPlace={edit ? (x, y) => void place(x, y) : undefined} />
      </CardContent>
    </Card>
  );
}
