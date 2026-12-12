/**
 * Feuille de match (F-MAT-01 à 04) : score officiel, contrôle « points saisis = score », feuille de statistiques
 * calculée par le serveur et saisie rapide (chaque bouton crée un événement ; « Annuler » retire la dernière saisie).
 */
import { AlertTriangle, CheckCircle2, Loader2, Minus, Undo2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { describeError } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { eventLabel, lastEvent, matchApi, OUTCOME_LABEL, pct, type Line, type MatchStats } from './matchApi';
import { radioGroup } from '@/lib/radioGroup';

function cell(line: Line, key: string) {
  return line.values[key] ?? 0;
}

export function BoxScore({ data, onChange, onError }: { data: MatchStats; onChange: (d: MatchStats) => void; onError: (m: string | null) => void }) {
  const c = data.catalog;
  const [ours, setOurs] = useState(data.result.ourScore?.toString() ?? '');
  const [theirs, setTheirs] = useState(data.result.theirScore?.toString() ?? '');
  const [player, setPlayer] = useState<string | null>(data.roster.find((p) => p.available)?.id ?? null);
  const [busy, setBusy] = useState(false);
  const [minutes, setMinutes] = useState<Record<string, string>>({});
  useEffect(() => {
    setOurs(data.result.ourScore?.toString() ?? '');
    setTheirs(data.result.theirScore?.toString() ?? '');
  }, [data.result.ourScore, data.result.theirScore]);
  useEffect(() => {
    const m: Record<string, string> = {};
    for (const p of data.players) if (p.line.minutes != null) m[p.player.id] = String(p.line.minutes);
    setMinutes(m);
  }, [data.players]);

  const edit = data.canEdit && data.played;
  const refresh = async () => onChange(await matchApi.stats(data.gameId));
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    onError(null);
    try { await fn(); await refresh(); } catch (e) { onError(describeError(e)); } finally { setBusy(false); }
  };
  const add = (type: string, made: boolean | null) => run(() => matchApi.addEvent(data.gameId, { playerId: player, type, made }));
  const undo = () => {
    const last = [...data.events].reverse().find((e) => e.playerId === player && e.x == null && e.videoT == null);
    if (last) void run(() => matchApi.removeEvent(last.id));
  };
  const remove = (type: string, made: boolean | null) => {
    const e = lastEvent(data.events, player, type, made);
    if (e) void run(() => matchApi.removeEvent(e.id));
  };

  const rows = useMemo(() => {
    const out = [...data.players];
    // Joueurs disponibles sans statistiques, pour saisir leur temps de jeu
    if (edit && data.minutesSource !== 'ROTATION') {
      for (const p of data.roster) if (p.available && !out.some((x) => x.player.id === p.id)) {
        out.push({ player: p, line: { playerId: p.id, minutes: null, values: {}, pct: {} } });
      }
    }
    return out;
  }, [data, edit]);
  const selected = data.roster.find((p) => p.id === player);
  const counts = (type: string, made: boolean | null) =>
    data.events.filter((e) => e.playerId === player && e.type === type && (made === null || e.made === made)).length;

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Résultat</CardTitle>
          {!data.played && <CardDescription>Le résultat et les statistiques se saisissent après la rencontre.</CardDescription>}
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-4">
          <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); void run(() => matchApi.result(data.gameId, ours === '' ? null : Number(ours), theirs === '' ? null : Number(theirs))); }}>
            <label className="grid text-xs text-muted-foreground">Notre équipe
              <Input type="number" min={0} max={300} className="h-11 w-24 text-center text-2xl font-bold tabular-nums" value={ours} disabled={!edit} onChange={(e) => setOurs(e.target.value)} />
            </label>
            <span className="pt-4 text-2xl text-muted-foreground">–</span>
            <label className="grid text-xs text-muted-foreground">{data.game.opponent.name}
              <Input type="number" min={0} max={300} className="h-11 w-24 text-center text-2xl font-bold tabular-nums" value={theirs} disabled={!edit} onChange={(e) => setTheirs(e.target.value)} />
            </label>
            {edit && <Button type="submit" variant="outline" className="mt-4" disabled={busy}>Enregistrer le score</Button>}
          </form>
          {data.result.outcome && (
            <Badge variant={data.result.outcome === 'WIN' ? 'success' : data.result.outcome === 'LOSS' ? 'destructive' : 'secondary'} className="text-sm">
              {OUTCOME_LABEL[data.result.outcome]}
            </Badge>
          )}
          <div className="ml-auto text-sm">
            {data.scoreCheck === 'MATCH' && <p className="flex items-center gap-1.5 text-success"><CheckCircle2 className="size-4" />Les points saisis ({data.computedPoints}) correspondent au score officiel.</p>}
            {data.scoreCheck === 'MISMATCH' && (
              <p className="flex items-center gap-1.5 text-warning" role="status"><AlertTriangle className="size-4" />
                Points saisis : {data.computedPoints} pour un score officiel de {data.result.ourScore} :{' '}
                {data.computedPoints > (data.result.ourScore ?? 0)
                  ? `${data.computedPoints - (data.result.ourScore ?? 0)} point(s) saisi(s) en trop.`
                  : `il manque ${(data.result.ourScore ?? 0) - data.computedPoints} point(s) dans la saisie.`}
              </p>
            )}
            {data.scoreCheck === 'NO_EVENTS' && <p className="text-muted-foreground">Aucune statistique saisie pour ce match.</p>}
          </div>
        </CardContent>
      </Card>

      {edit && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Saisie rapide</CardTitle>
            <CardDescription>Choisissez un joueur (ou « Équipe »), puis un événement. Chaque clic est enregistré et la feuille se recalcule.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            <div className="flex flex-wrap gap-1.5" role="radiogroup" {...radioGroup} aria-label="Joueur">
              {data.roster.filter((p) => p.available).map((p) => (
                <button key={p.id} type="button" role="radio" aria-checked={player === p.id} onClick={() => setPlayer(p.id)}
                  className={cn('rounded-full border px-3 py-1 text-sm', player === p.id ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted')}>
                  {p.label}
                </button>
              ))}
              <button type="button" role="radio" aria-checked={player === null} onClick={() => setPlayer(null)}
                className={cn('rounded-full border px-3 py-1 text-sm', player === null ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted')}>
                Équipe
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {c.scoring.map((s) => (
                <div key={s.code} className="flex items-center gap-1 rounded-md border p-1">
                  <span className="px-1 text-xs font-semibold">{s.shortLabel}</span>
                  <Button size="sm" className="h-8" disabled={busy} onClick={() => void add(s.code, true)} aria-label={`${eventLabel(c, s.code, true)} pour ${selected?.label ?? "l'équipe"}`}>Réussi</Button>
                  <Button size="sm" variant="outline" className="h-8" disabled={busy} onClick={() => void add(s.code, false)} aria-label={`${eventLabel(c, s.code, false)} pour ${selected?.label ?? "l'équipe"}`}>Manqué</Button>
                  <span className="w-12 text-center text-xs tabular-nums text-muted-foreground">{counts(s.code, true)}/{counts(s.code, null)}</span>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {c.counters.map((k) => (
                <div key={k.code} className="flex items-center rounded-md border">
                  <Button size="sm" variant="ghost" className="h-8 rounded-r-none" disabled={busy} onClick={() => void add(k.code, null)}>+ {k.label}</Button>
                  <span className="w-6 text-center text-xs tabular-nums">{counts(k.code, null)}</span>
                  <Button size="icon" variant="ghost" className="size-8 rounded-l-none" disabled={busy || counts(k.code, null) === 0} aria-label={`Retirer un(e) ${k.label.toLowerCase()}`}
                    onClick={() => remove(k.code, null)}><Minus /></Button>
                </div>
              ))}
              <Button size="sm" variant="ghost" disabled={busy} onClick={undo}><Undo2 />Annuler la dernière saisie</Button>
              {busy && <Loader2 className="size-4 animate-spin self-center text-muted-foreground" aria-label="Enregistrement" />}
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Feuille de statistiques</CardTitle>
          <CardDescription>
            Calculée par le serveur à partir des {data.events.length} événements saisis. Temps de jeu :{' '}
            {data.minutesSource === 'ROTATION' ? 'réalisé de la rotation' : data.minutesSource === 'MANUAL' ? 'saisi à la main' : 'non renseigné'}.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[56rem] text-sm tabular-nums">
            <thead>
              <tr className="border-b text-xs text-muted-foreground">
                <th className="py-2 text-left font-medium">Joueur</th>
                <th className="text-right font-medium" title="Minutes">MIN</th>
                <th className="text-right font-medium" title="Points">PTS</th>
                {c.scoring.map((s) => <th key={s.code} className="text-right font-medium" title={s.label}>{s.shortLabel}</th>)}
                {c.fieldGoal && <th className="text-right font-medium" title={c.fieldGoal.label}>{c.fieldGoal.shortLabel} %</th>}
                {c.counters.map((k) => <th key={k.code} className="text-right font-medium" title={k.label}>{k.shortLabel}</th>)}
                {c.totals.map((t) => <th key={t.code} className="text-right font-medium" title={t.label}>{t.shortLabel}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map(({ player: p, line }) => (
                <tr key={p.id}>
                  <td className="py-1.5 pr-2">{p.firstName} {p.lastName} <span className="text-muted-foreground">#{p.jerseyNumber}</span></td>
                  <td className="text-right">
                    {edit && data.minutesSource !== 'ROTATION'
                      ? <Input type="number" min={0} max={40} className="ml-auto h-7 w-16 text-right" aria-label={`Minutes de ${p.label}`}
                          value={minutes[p.id] ?? ''} onChange={(e) => setMinutes({ ...minutes, [p.id]: e.target.value })} />
                      : line.minutes ?? '—'}
                  </td>
                  <td className="text-right font-semibold">{cell(line, 'pts')}</td>
                  {c.scoring.map((s) => (
                    <td key={s.code} className="text-right">{cell(line, `${s.code}_made`)}/{cell(line, `${s.code}_att`)}
                      <span className="ml-1 text-xs text-muted-foreground">{pct(line.pct[`${s.code}_pct`])}</span>
                    </td>
                  ))}
                  {c.fieldGoal && <td className="text-right">{pct(line.pct[`${c.fieldGoal.code}_pct`])}</td>}
                  {c.counters.map((k) => <td key={k.code} className="text-right">{cell(line, k.code)}</td>)}
                  {c.totals.map((t) => <td key={t.code} className="text-right font-medium">{cell(line, t.code)}</td>)}
                </tr>
              ))}
              {!data.ownOnly && (
                <tr className="border-t-2 font-semibold">
                  <td className="py-2">Équipe</td>
                  <td className="text-right">{data.team.minutes ?? '—'}</td>
                  <td className="text-right">{cell(data.team, 'pts')}</td>
                  {c.scoring.map((s) => (
                    <td key={s.code} className="text-right">{cell(data.team, `${s.code}_made`)}/{cell(data.team, `${s.code}_att`)}
                      <span className="ml-1 text-xs font-normal text-muted-foreground">{pct(data.team.pct[`${s.code}_pct`])}</span>
                    </td>
                  ))}
                  {c.fieldGoal && <td className="text-right">{pct(data.team.pct[`${c.fieldGoal.code}_pct`])}</td>}
                  {c.counters.map((k) => <td key={k.code} className="text-right">{cell(data.team, k.code)}</td>)}
                  {c.totals.map((t) => <td key={t.code} className="text-right">{cell(data.team, t.code)}</td>)}
                </tr>
              )}
            </tbody>
          </table>
          {edit && data.minutesSource !== 'ROTATION' && (
            <div className="mt-3 flex justify-end">
              <Button size="sm" variant="outline" disabled={busy}
                onClick={() => void run(() => matchApi.minutes(data.gameId, Object.fromEntries(Object.entries(minutes).filter(([, v]) => v !== '').map(([k, v]) => [k, Number(v)]))))}>
                Enregistrer les temps de jeu
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
