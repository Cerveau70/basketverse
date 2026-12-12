/**
 * Saison (F-MAT-02 à 04, R-06) : bilan, points marqués et encaissés par match, forces et faiblesses calculées à
 * partir des repères du catalogue, statistiques individuelles, carte de chaleur des tirs de la saison.
 */
import { Loader2, ThumbsDown, ThumbsUp } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from 'recharts';
import { describeError } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { FieldSpec } from '@/engine/tactic/model';
import { cn } from '@/lib/utils';
import { axis, tooltipStyle } from '../dashboard/charts';
import { fr1, matchApi, pct, type Assessment, type Season } from './matchApi';
import { ShotViews } from './GameShots';

function AssessmentList({ items, kind }: { items: Assessment[]; kind: Assessment['level'] }) {
  const list = items.filter((a) => a.level === kind);
  if (list.length === 0) return <p className="text-sm text-muted-foreground">Aucune.</p>;
  return (
    <ul className="grid gap-1.5 text-sm">
      {list.map((a) => (
        <li key={a.metric} className="flex items-center gap-2">
          <span className="min-w-0 flex-1">{a.label}</span>
          <span className="font-semibold tabular-nums">{a.metric.endsWith('_pct') ? pct(a.value) : fr1(a.value)}</span>
          <span className="w-28 text-right text-xs text-muted-foreground">
            {kind === 'WEAKNESS' ? 'seuil faible' : 'repère'} {(() => { const v = kind === 'WEAKNESS' ? a.poor : a.good; return a.metric.endsWith('_pct') ? `${v} %` : v; })()}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function SeasonPanel({ teamId, field }: { teamId: string; field: FieldSpec | null }) {
  const [data, setData] = useState<Season | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [player, setPlayer] = useState('');
  useEffect(() => { matchApi.season(teamId).then(setData).catch((e) => setError(describeError(e))); }, [teamId]);
  const series = useMemo(() => (data?.games ?? []).filter((g) => g.ourScore != null).map((g) => ({
    match: new Date(`${g.date}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }), opponent: g.opponent,
    pour: g.ourScore, contre: g.theirScore,
  })), [data]);

  if (error) return <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>;
  if (!data) return <Card className="grid h-40 place-items-center"><Loader2 className="animate-spin text-muted-foreground" aria-label="Chargement" /></Card>;
  if (data.games.length === 0) return <Card className="p-8 text-center text-sm text-muted-foreground">Aucun match joué pour l'instant.</Card>;
  const shots = data.shots.filter((s) => !player || s.playerId === player);
  const r = data.record;
  return (
    <div className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card><CardContent className="p-4"><p className="text-xs uppercase tracking-wide text-muted-foreground">Bilan</p>
          <p className="mt-1 text-3xl font-bold tabular-nums">{r.wins} V · {r.losses} D{r.draws ? ` · ${r.draws} N` : ''}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs uppercase tracking-wide text-muted-foreground">Points marqués / match</p>
          <p className="mt-1 text-3xl font-bold tabular-nums">{fr1(data.pointsFor)}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs uppercase tracking-wide text-muted-foreground">Points encaissés / match</p>
          <p className="mt-1 text-3xl font-bold tabular-nums">{fr1(data.pointsAgainst)}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs uppercase tracking-wide text-muted-foreground">Matchs avec statistiques</p>
          <p className="mt-1 text-3xl font-bold tabular-nums">{data.gamesWithStats}</p></CardContent></Card>
      </div>

      {!data.ownOnly && (
        <div className="grid gap-4 lg:grid-cols-3 [&>*]:min-w-0">
          <Card className="lg:col-span-1">
            <CardHeader className="pb-2"><CardTitle className="text-base">Score par match</CardTitle></CardHeader>
            <CardContent>
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={series} margin={{ top: 8, right: 8, left: -18, bottom: 0 }} title="Score par match (flèches gauche et droite pour parcourir les valeurs)">
                    <XAxis dataKey="match" {...axis} />
                    <YAxis {...axis} allowDecimals={false} />
                    <Tooltip {...tooltipStyle} cursor={{ stroke: "var(--border)" }} labelFormatter={(l, p) => `${l} · ${String(p?.[0]?.payload?.opponent ?? '')}`} />
                    <Legend iconType="plainline" wrapperStyle={{ fontSize: 12 }} />
                    <Line type="monotone" dataKey="pour" name="Marqués" stroke="var(--chart-1)" strokeWidth={2} dot={{ r: 4 }} />
                    <Line type="monotone" dataKey="contre" name="Encaissés" stroke="var(--muted-foreground)" strokeWidth={2} strokeDasharray="5 4" dot={{ r: 4 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><ThumbsUp className="size-4 text-success" />Forces</CardTitle>
              <CardDescription>Moyennes par match au-dessus du repère du sport.</CardDescription></CardHeader>
            <CardContent><AssessmentList items={data.assessment} kind="STRENGTH" /></CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><ThumbsDown className="size-4 text-destructive" />Faiblesses</CardTitle>
              <CardDescription>Moyennes par match en deçà du seuil faible.</CardDescription></CardHeader>
            <CardContent><AssessmentList items={data.assessment} kind="WEAKNESS" /></CardContent>
          </Card>
        </div>
      )}

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">{data.ownOnly ? 'Mes statistiques' : 'Statistiques individuelles'}</CardTitle>
          <CardDescription>Moyennes par match joué ; pourcentages sur le cumul de la saison.</CardDescription></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[44rem] text-sm tabular-nums">
            <thead><tr className="border-b text-xs text-muted-foreground">
              <th className="py-2 text-left font-medium">Joueur</th><th className="text-right font-medium">MJ</th><th className="text-right font-medium">MIN</th>
              <th className="text-right font-medium">PTS</th><th className="text-right font-medium">REB</th><th className="text-right font-medium">PD</th>
              <th className="text-right font-medium">INT</th><th className="text-right font-medium">BP</th>
              <th className="text-right font-medium">Tirs %</th><th className="text-right font-medium">3 pts %</th><th className="text-right font-medium">LF %</th>
            </tr></thead>
            <tbody className="divide-y">
              {data.players.map((p) => (
                <tr key={p.player.id}>
                  <td className="py-1.5">{p.player.firstName} {p.player.lastName} <span className="text-muted-foreground">#{p.player.jerseyNumber}</span></td>
                  <td className="text-right">{p.games}</td>
                  <td className="text-right">{fr1(p.averages.min)}</td>
                  <td className="text-right font-semibold">{fr1(p.averages.pts)}</td>
                  <td className="text-right">{fr1(p.averages.reb)}</td>
                  <td className="text-right">{fr1(p.averages.ast)}</td>
                  <td className="text-right">{fr1(p.averages.stl)}</td>
                  <td className="text-right">{fr1(p.averages.tov)}</td>
                  <td className="text-right">{pct(p.totals.pct.fg_pct)}</td>
                  <td className="text-right">{pct(p.totals.pct.fg3_pct)}</td>
                  <td className="text-right">{pct(p.totals.pct.ft_pct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {field && (
        <Card>
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="text-base">Carte de chaleur des tirs de la saison</CardTitle>
              {!data.ownOnly && (
                <select aria-label="Joueur" className={cn('ml-auto h-9 rounded-md border border-input bg-background px-2 text-sm')} value={player} onChange={(e) => setPlayer(e.target.value)}>
                  <option value="">Toute l'équipe</option>
                  {data.players.map((p) => <option key={p.player.id} value={p.player.id}>{p.player.label}</option>)}
                </select>
              )}
            </div>
          </CardHeader>
          <CardContent><ShotViews field={field} shots={shots} /></CardContent>
        </Card>
      )}
      {data.assessment.length === 0 && !data.ownOnly && <Badge variant="outline">Pas encore assez de statistiques pour évaluer forces et faiblesses.</Badge>}
    </div>
  );
}
