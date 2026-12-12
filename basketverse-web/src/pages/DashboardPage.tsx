import { CalendarDays, ChartLine, CircleAlert, Clock, Dumbbell, Library, MapPin, Repeat, ThumbsDown, ThumbsUp, Trophy, UserRound, Users } from 'lucide-react';
import { Link } from 'react-router';
import { ROLE_LABELS, useCurrentTeam } from '@/auth/session';
import { useIdentity } from '@/auth/useIdentity';
import { TeamCrest } from '@/components/sport/TeamCrest';
import { MockBadge } from '@/components/MockNotice';
import { PageHeader } from '@/components/PageHeader';
import { StatCard } from '@/components/StatCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { positionLabel, useSportProfile } from '@/sport/useSportProfile';
import { frDay, frTime, minutes } from './training/trainingApi';
import type { DashboardView } from '@/api/types';
import { PositionCoverageChart, ProgressChart } from './dashboard/charts';
import { STATUS_LABELS } from './useRoster';
import { useDashboard } from './useDashboard';
import { LiveBadge } from '@/realtime/LiveBadge';

/** Badge « Démo » si le module source n'est pas encore livré (liste fournie par le serveur). */
function Demo({ data, module }: { data: DashboardView | null; module: DashboardView['pendingModules'][number] }) {
  return !data || data.pendingModules.includes(module) ? <MockBadge /> : null;
}

/** Nombre à une décimale, au format français (6,9). */
const fr1 = (n: number) => n.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function DashboardPage() {
  const { team } = useCurrentTeam();
  const me = useIdentity();
  if (!team) {
    return (
      <>
        <PageHeader title={`Bonjour ${me.firstName}`} />
        <Card className="max-w-xl p-6">
          <p className="font-medium">Aucune équipe ne vous est encore rattachée.</p>
          <p className="mt-1 text-sm text-muted-foreground">Un administrateur ou l'entraîneur principal doit vous inviter dans une équipe.</p>
        </Card>
      </>
    );
  }
  return team.role === 'PLAYER' ? <PlayerDashboard /> : <StaffDashboard />;
}

function StaffDashboard() {
  const { team } = useCurrentTeam();
  const { data, error } = useDashboard(team?.id);
  const roster = data?.roster;
  const loading = !data && !error;
  const understaffed = roster?.positions.filter((p) => p.understaffed) ?? [];
  const me = useIdentity();

  return (
    <>
      <PageHeader
        title={`Bonjour ${me.firstName}`}
        actions={<LiveBadge />}
        description={<span className="inline-flex flex-wrap items-center gap-2">
          {team && <TeamCrest name={team.app?.name ?? team.name} accent={team.app?.accentColor} className="size-6" />}
          {team?.name} · {team?.category} · saison {team?.season} {team?.role && <Badge className="ml-1">{ROLE_LABELS[team.role]}</Badge>}
        </span>}
      />
      {error && <p role="alert" className="mb-4 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

      {/* Indicateurs §5.10 calculés par le serveur */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Joueurs" value={roster?.total ?? 0} icon={Users} tone="primary" loading={loading} />
        <StatCard label={STATUS_LABELS.STARTER + 's'} value={roster?.starters ?? 0} icon={Trophy} tone="success" loading={loading} />
        <StatCard label={STATUS_LABELS.SUBSTITUTE + 's'} value={roster?.substitutes ?? 0} icon={UserRound} loading={loading} />
        <StatCard label="Indisponibles" value={roster?.unavailable ?? 0} icon={CircleAlert} tone="warning" loading={loading} />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Couverture des postes</CardTitle>
            <CardDescription>Joueurs disponibles par poste, calculés par le serveur. Pointillés : minimum requis au poste principal ({roster?.minPerPosition ?? '…'}). Survolez une barre pour le détail.</CardDescription>
          </CardHeader>
          <CardContent>
            {roster ? <PositionCoverageChart positions={roster.positions} min={roster.minPerPosition} /> : <div className="h-56 animate-pulse rounded-md bg-muted" />}
            {understaffed.length > 0 && (
              <p className="mt-3 flex items-center gap-2 text-sm text-warning" role="status">
                <CircleAlert className="size-4" aria-hidden="true" />
                Sous-effectif : {understaffed.map((p) => `${p.label} (${p.main} au poste)`).join(', ')}
              </p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Joueurs indisponibles</CardTitle><CardDescription>Données de l'effectif</CardDescription></CardHeader>
          <CardContent>
            {!roster ? <p className="text-sm text-muted-foreground">Chargement…</p> : roster.unavailablePlayers.length === 0
              ? <p className="text-sm text-muted-foreground">Tout l'effectif est disponible.</p>
              : (
                <ul className="space-y-2">
                  {roster.unavailablePlayers.map((p) => (
                    <li key={p.id} className="flex items-center justify-between text-sm">
                      <span>#{p.jerseyNumber} {p.firstName} {p.lastName}</span>
                      <Badge variant="warning">Indisponible</Badge>
                    </li>
                  ))}
                </ul>
              )}
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Prochain entraînement</CardTitle>
            <CardDescription>{data?.nextSession ? `${frDay(data.nextSession.date)}${data.nextSession.startTime ? ` · ${frTime(data.nextSession.startTime)}` : ''}` : 'Aucune séance programmée'}</CardDescription>
          </CardHeader>
          {data?.nextSession && (
            <CardContent className="space-y-2 text-sm">
              <Link to={`/entrainements/seance/${data.nextSession.id}`} className="font-medium hover:text-primary hover:underline">{data.nextSession.title}</Link>
              <p className="flex items-center gap-2 text-muted-foreground"><Clock className="size-4" />{minutes(data.nextSession.totalMinutes)}</p>
              {data.nextSession.place && <p className="flex items-center gap-2 text-muted-foreground"><MapPin className="size-4" />{data.nextSession.place}</p>}
            </CardContent>
          )}
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Prochain match</CardTitle>
            <CardDescription>{data?.nextGame ? `${frDay(data.nextGame.date, { weekday: 'long', day: 'numeric', month: 'short' })}${data.nextGame.startTime ? ` · ${frTime(data.nextGame.startTime)}` : ''}` : 'Aucun match programmé'}</CardDescription>
          </CardHeader>
          {data?.nextGame && (
            <CardContent className="space-y-2 text-sm">
              <p className="font-medium">{data.nextGame.home ? 'Domicile' : 'Extérieur'} — {data.nextGame.opponent}</p>
              {(data.nextGame.competition || data.nextGame.place) && <p className="text-muted-foreground">{[data.nextGame.competition, data.nextGame.place].filter(Boolean).join(' · ')}</p>}
              {data.scope === 'TEAM' && (
                <Button asChild variant="outline" size="sm"><Link to={`/rotations/${data.nextGame.id}`}><Repeat />{data.nextGame.hasRotation ? 'Voir la rotation' : 'Préparer la rotation'}</Link></Button>
              )}
            </CardContent>
          )}
        </Card>
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between"><CardTitle>Progression globale</CardTitle><Demo data={data} module="evaluations" /></div>
            <CardDescription>Niveau moyen de l'équipe, 8 dernières semaines</CardDescription>
          </CardHeader>
          <CardContent>
            {data?.progress && data.progress.series.length > 0 ? (
              <>
                <p className="text-2xl font-bold tabular-nums">{fr1(data.progress.overall ?? 0)}{data.progress.delta != null && (
                  <span className={`ml-1 text-sm font-normal ${data.progress.delta >= 0 ? 'text-success' : 'text-destructive'}`}>{data.progress.delta >= 0 ? '+' : ''}{fr1(data.progress.delta)}</span>)}</p>
                <ProgressChart points={data.progress.series} />
              </>
            ) : <p className="text-sm text-muted-foreground">Aucune évaluation pour l'instant.</p>}
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>Derniers résultats</CardTitle>
            {data?.season && <CardDescription>Bilan : {data.season.wins} V · {data.season.losses} D{data.season.draws ? ` · ${data.season.draws} N` : ''}{data.season.pointsFor != null ? ` · ${fr1(data.season.pointsFor)} pts marqués, ${fr1(data.season.pointsAgainst ?? 0)} encaissés par match` : ''}</CardDescription>}
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm">
              {(data?.results ?? []).map((r) => (
                <li key={r.gameId} className="flex items-center justify-between">
                  <Link to={`/matchs/${r.gameId}`} className="hover:underline">{r.opponent} <span className="text-muted-foreground">· {frDay(r.date, { day: 'numeric', month: 'short' })}</span></Link>
                  <Badge variant={r.outcome === 'WIN' ? 'success' : r.outcome === 'LOSS' ? 'destructive' : 'secondary'}>{r.outcome === 'WIN' ? 'V' : r.outcome === 'LOSS' ? 'D' : 'N'} {r.ourScore} – {r.theirScore}</Badge>
                </li>
              ))}
              {data && (data.results ?? []).length === 0 && <li className="text-muted-foreground">Aucun résultat saisi.</li>}
            </ul>
            {data?.season && (data.season.strengths.length > 0 || data.season.weaknesses.length > 0) && (
              <div className="mt-4 grid gap-1.5 border-t pt-3 text-xs">
                {data.season.strengths.map((a) => <p key={a.metric} className="flex items-center gap-1.5"><ThumbsUp className="size-3.5 text-success" />{a.label} : <span className="font-semibold tabular-nums">{a.metric.endsWith('_pct') ? `${fr1(a.value)} %` : fr1(a.value)}</span></p>)}
                {data.season.weaknesses.map((a) => <p key={a.metric} className="flex items-center gap-1.5"><ThumbsDown className="size-3.5 text-destructive" />{a.label} : <span className="font-semibold tabular-nums">{a.metric.endsWith('_pct') ? `${fr1(a.value)} %` : fr1(a.value)}</span></p>)}
                <Link to="/matchs?onglet=saison" className="mt-1 text-primary hover:underline">Statistiques de la saison</Link>
              </div>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><div className="flex items-center justify-between"><CardTitle>Dernières évaluations</CardTitle><Demo data={data} module="evaluations" /></div></CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm">
              {(data?.progress?.latest ?? []).map((e, i) => (
                <li key={`${e.playerId}-${i}`} className="flex items-center justify-between">
                  <Link to={`/suivi/${e.playerId}`} className="hover:underline">{e.playerName} <span className="text-muted-foreground">· {new Date(`${e.date}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</span></Link>
                  {e.delta != null ? <span className={e.delta >= 0 ? 'text-success' : 'text-destructive'}>{e.delta >= 0 ? '+' : ''}{fr1(e.delta)}</span> : <span className="text-muted-foreground">{fr1(e.average ?? 0)}</span>}
                </li>
              ))}
              {data && (data.progress?.latest ?? []).length === 0 && <li className="text-muted-foreground">Aucune évaluation.</li>}
            </ul>
            <div className="mt-4 border-t pt-3">
              <p className="mb-2 flex items-center gap-2 text-xs text-muted-foreground"><Library className="size-3.5" />Systèmes récemment utilisés</p>
              <div className="flex flex-wrap gap-1.5">
                {(data?.recentSystems ?? []).map((s) => (
                  <Link key={s.id} to={`/tactique/${s.id}`}><Badge variant="secondary" className="hover:bg-primary/15">{s.name}</Badge></Link>
                ))}
                {data && (data.recentSystems ?? []).length === 0 && <span className="text-xs text-muted-foreground">Aucun système enregistré</span>}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  );
}

function PlayerDashboard() {
  const { team } = useCurrentTeam();
  const identity = useIdentity();
  const { data, error } = useDashboard(team?.id);
  const profile = useSportProfile(team?.sport.code);
  const me = data?.me;
  const skillLabel = (code: string) => profile?.skillCategories.flatMap((c) => c.skills).find((x) => x.code === code)?.label ?? code;
  return (
    <>
      <PageHeader title="Mon espace" description={`${identity.name} · ${team?.name}`} actions={<LiveBadge />} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>Ma fiche</CardTitle><CardDescription>Données transmises par le serveur : vous seul y avez accès</CardDescription></CardHeader>
          <CardContent className="space-y-1.5 text-sm">
            {me ? (
              <>
                <p className="text-3xl font-extrabold text-primary">#{me.jerseyNumber}</p>
                <p className="font-medium">{me.firstName} {me.lastName}</p>
                <p className="text-muted-foreground">{me.positions.map((p) => positionLabel(profile, p.code)).join(' · ')}</p>
                <p className="text-muted-foreground">{me.heightCm} cm · {STATUS_LABELS[me.status]}</p>
                <Button asChild variant="outline" size="sm" className="mt-2"><Link to={`/effectif/${me.id}`}>Voir ma fiche complète</Link></Button>
              </>
            ) : <p className="text-muted-foreground">{error ?? 'Chargement…'}</p>}
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Exercices assignés</CardTitle>
            <CardDescription>Auto-entraînement : {data?.pendingAssignments ?? 0} à réaliser</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {(data?.assignments ?? []).map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span className="flex items-center gap-3"><Dumbbell className="size-4 text-muted-foreground" />{d.exerciseName}</span>
                  <span className="flex items-center gap-2">
                    {d.skills[0] && <Badge variant="secondary">{skillLabel(d.skills[0])}</Badge>}
                    <Badge variant={d.done ? 'success' : d.overdue ? 'destructive' : 'outline'}>
                      {d.done ? 'Fait' : d.dueDate ? `avant le ${frDay(d.dueDate, { day: 'numeric', month: 'short' })}` : 'À faire'}
                    </Badge>
                  </span>
                </li>
              ))}
              {data && (data.assignments ?? []).length === 0 && <li className="py-2.5 text-sm text-muted-foreground">Aucun exercice assigné.</li>}
            </ul>
            <Button asChild variant="outline" size="sm" className="mt-3"><Link to="/entrainements"><Dumbbell />Mes exercices</Link></Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Mes statistiques</CardTitle><CardDescription>Moyennes par match de la saison</CardDescription></CardHeader>
          <CardContent>
            {data?.season?.playerAverages ? (
              <dl className="grid grid-cols-4 gap-2 text-center">
                {([['pts', 'Points'], ['reb', 'Rebonds'], ['ast', 'Passes déc.'], ['min', 'Minutes']] as const).map(([k, l]) => (
                  <div key={k}><dt className="text-xs text-muted-foreground">{l}</dt><dd className="text-xl font-bold tabular-nums">{data.season?.playerAverages?.[k] != null ? fr1(data.season.playerAverages[k]!) : '—'}</dd></div>
                ))}
              </dl>
            ) : <p className="text-sm text-muted-foreground">Pas encore de statistiques de match.</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><div className="flex items-center justify-between"><CardTitle>Ma progression</CardTitle><Demo data={data} module="evaluations" /></div></CardHeader>
          <CardContent>
            {data?.progress && data.progress.series.length > 0 ? (
              <>
                <p className="text-2xl font-bold tabular-nums">{fr1(data.progress.overall ?? 0)}{data.progress.delta != null && (
                  <span className={`ml-1 text-sm font-normal ${data.progress.delta >= 0 ? 'text-success' : 'text-destructive'}`}>{data.progress.delta >= 0 ? '+' : ''}{fr1(data.progress.delta)}</span>)}</p>
                <ProgressChart points={data.progress.series} />
              </>
            ) : <p className="text-sm text-muted-foreground">Pas encore d'évaluation.</p>}
            <Button asChild variant="outline" size="sm" className="mt-3"><Link to="/suivi"><ChartLine />Voir le détail</Link></Button>
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Prochaines échéances</CardTitle></CardHeader>
          <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
            <p className="flex items-center gap-2"><CalendarDays className="size-4 text-primary" />Entraînement · {data?.nextSession ? `${frDay(data.nextSession.date, { weekday: 'long', day: 'numeric', month: 'short' })}${data.nextSession.startTime ? ` · ${frTime(data.nextSession.startTime)}` : ''}` : 'aucun programmé'}</p>
            <p className="flex items-center gap-2"><Trophy className="size-4 text-primary" />Match · {data?.nextGame ? `${frDay(data.nextGame.date, { weekday: 'long', day: 'numeric', month: 'short' })} contre ${data.nextGame.opponent}` : 'aucun programmé'}</p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
