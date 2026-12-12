/**
 * Suivi des joueurs (F-SUI-01 à 05). Encadrement : vue d'équipe (niveau, évolution, lacunes, objectifs) puis fiche de
 * progression de chaque joueur. Joueur : « Ma progression » (ses seules données, R-05).
 */
import { ArrowLeft, ChartLine, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { describeError } from '@/api/client';
import { useCurrentTeam } from '@/auth/session';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { PlayerProgress } from './progress/PlayerProgress';
import { ProgressLines } from './progress/ProgressCharts';
import { fr1, frDate, progressApi, signed, type TeamProgress } from './progress/progressApi';
import { PlayerPhoto } from './roster/PlayerPhoto';
import { useRoster } from './useRoster';

function TeamOverview({ teamId }: { teamId: string }) {
  const [data, setData] = useState<TeamProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();
  const { players } = useRoster(teamId);
  useEffect(() => {
    progressApi.team(teamId).then(setData).catch((e) => setError(describeError(e)));
  }, [teamId]);
  if (error) return <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>;
  if (!data) return <Card className="grid h-64 place-items-center"><Loader2 className="animate-spin text-muted-foreground" aria-label="Chargement" /></Card>;
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_24rem] [&>*]:min-w-0">
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">Joueurs</CardTitle><CardDescription>Niveau = moyenne des dernières notes de chaque compétence.</CardDescription></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-muted-foreground">
              <th className="pb-2 font-medium">N°</th><th className="pb-2 font-medium">Joueur</th><th className="pb-2 font-medium">Dernière évaluation</th>
              <th className="pb-2 text-right font-medium">Niveau</th><th className="pb-2 text-right font-medium">Évolution</th>
              <th className="pb-2 text-right font-medium">À améliorer</th><th className="pb-2 text-right font-medium">Objectifs</th>
            </tr></thead>
            <tbody className="divide-y">
              {data.players.map((p) => (
                <tr key={p.playerId} className="cursor-pointer hover:bg-muted/60" onClick={() => navigate(`/suivi/${p.playerId}`)}>
                  <td className="py-2 font-mono tabular-nums text-primary">{p.jerseyNumber ?? ''}</td>
                  <td className="py-1.5"><Link to={`/suivi/${p.playerId}`} className="flex items-center gap-2.5 font-semibold hover:underline" onClick={(e) => e.stopPropagation()}><PlayerPhoto playerId={p.playerId} hasPhoto={players?.find((x) => x.id === p.playerId)?.hasPhoto ?? false} name={`${p.firstName} ${p.lastName}`} number={p.jerseyNumber} className="size-9" />{p.firstName} {p.lastName}</Link></td>
                  <td className="py-2 text-muted-foreground">{frDate(p.lastEvaluation)}</td>
                  <td className="py-2 text-right font-mono tabular-nums">{fr1(p.overall)}</td>
                  <td className={cn('py-2 text-right tabular-nums', (p.overallDelta ?? 0) > 0 ? 'text-success' : (p.overallDelta ?? 0) < 0 ? 'text-destructive' : 'text-muted-foreground')}>{signed(p.overallDelta)}</td>
                  <td className="py-2 text-right">{p.weaknesses > 0 ? <Badge variant="outline" className="border-warning text-warning">{p.weaknesses}</Badge> : '—'}</td>
                  <td className="py-2 text-right">{p.openObjectives}{p.overdueObjectives > 0 && <Badge variant="destructive" className="ml-1">{p.overdueObjectives} en retard</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
      <div className="grid content-start gap-4">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Niveau moyen de l'équipe</CardTitle><CardDescription>8 dernières semaines</CardDescription></CardHeader>
          <CardContent>{data.weekly.length > 0 ? <ProgressLines series={data.weekly} categories={[]} rating={data.rating} height="h-48" overallOnly /> : <p className="text-sm text-muted-foreground">Pas encore d'évaluation.</p>}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Dernières évaluations</CardTitle></CardHeader>
          <CardContent>
            <ul className="grid gap-1.5 text-sm">
              {data.latest.map((e, i) => (
                <li key={`${e.playerId}-${i}`} className="flex items-center gap-2">
                  <Link to={`/suivi/${e.playerId}`} className="min-w-0 flex-1 truncate hover:underline">{e.playerName}</Link>
                  <span className="text-xs text-muted-foreground">{frDate(e.date, { day: 'numeric', month: 'short' })}</span>
                  <span className={cn('w-10 text-right tabular-nums', (e.delta ?? 0) >= 0 ? 'text-success' : 'text-destructive')}>{signed(e.delta)}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export function ProgressPage() {
  const { playerId } = useParams();
  const { team, can } = useCurrentTeam();
  const { players } = useRoster(team?.id);
  if (!team) return null;
  const staff = can('ROSTER_READ');
  const targetId = playerId ?? (staff ? null : team.playerId);
  const player = players?.find((p) => p.id === targetId);
  if (!targetId) {
    return (
      <>
        <PageHeader title="Suivi des joueurs" description="Évaluations, progression, points à améliorer et objectifs de chaque joueur" />
        <TeamOverview teamId={team.id} />
      </>
    );
  }
  return (
    <>
      <PageHeader title={staff ? (player ? `${player.firstName} ${player.lastName}` : 'Progression') : 'Ma progression'}
        description={player ? `N° ${player.jerseyNumber ?? '—'} · suivi des compétences` : undefined}
        actions={staff ? <>
          <Button asChild variant="ghost" size="sm"><Link to="/suivi"><ArrowLeft />Équipe</Link></Button>
          <Button asChild variant="outline" size="sm"><Link to={`/effectif/${targetId}`}><ChartLine />Fiche joueur</Link></Button>
        </> : undefined} />
      <PlayerProgress playerId={targetId} />
    </>
  );
}
