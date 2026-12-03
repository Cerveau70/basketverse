import { CalendarDays, ChartLine, CircleAlert, Clock, Dumbbell, Library, MapPin, Trophy, UserRound, Users } from 'lucide-react';
import { Link } from 'react-router';
import { ROLE_LABELS, useCurrentTeam, useSession } from '@/auth/session';
import { MockBadge } from '@/components/MockNotice';
import { PageHeader } from '@/components/PageHeader';
import { StatCard } from '@/components/StatCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { positionLabel, useSportProfile } from '@/sport/useSportProfile';
import { MOCK_ASSIGNED_DRILLS, MOCK_EVALUATIONS, MOCK_NEXT_GAME, MOCK_NEXT_SESSION, MOCK_PROGRESS, MOCK_RECENT_SYSTEMS, MOCK_RESULTS } from './mock';
import { STATUS_LABELS, useRoster } from './useRoster';

/** Nombre à une décimale, au format français (6,9). */
const fr1 = (n: number) => n.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Courbe miniature de progression (maquette ; graphiques Recharts en phase 6b). */
function Sparkline({ values }: { values: number[] }) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 100},${30 - ((v - min) / (max - min || 1)) * 26 - 2}`).join(' ');
  return (
    <svg viewBox="0 0 100 30" className="h-12 w-full" preserveAspectRatio="none" role="img" aria-label="Progression globale en hausse">
      <polyline points={pts} fill="none" stroke="var(--primary)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function DashboardPage() {
  const { team } = useCurrentTeam();
  const user = useSession((s) => s.user);
  if (!team) {
    return (
      <>
        <PageHeader title={`Bonjour ${user?.displayName ?? ''}`} />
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
  const { players, error } = useRoster(team?.id);
  const profile = useSportProfile(team?.sport.code);
  const count = (s: string) => players?.filter((p) => p.status === s).length ?? 0;
  const unavailable = players?.filter((p) => p.status === 'UNAVAILABLE') ?? [];

  return (
    <>
      <PageHeader
        title="Tableau de bord"
        description={<>{team?.name} · {team?.category} · saison {team?.season} {team?.role && <Badge className="ml-2">{ROLE_LABELS[team.role]}</Badge>}</>}
      />
      {error && <p role="alert" className="mb-4 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

      {/* Indicateurs §5.10 issus de l'API */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Joueurs" value={players?.length ?? 0} icon={Users} tone="primary" loading={!players && !error} />
        <StatCard label={STATUS_LABELS.STARTER + 's'} value={count('STARTER')} icon={Trophy} tone="success" loading={!players && !error} />
        <StatCard label={STATUS_LABELS.SUBSTITUTE + 's'} value={count('SUBSTITUTE')} icon={UserRound} loading={!players && !error} />
        <StatCard label="Indisponibles" value={count('UNAVAILABLE')} icon={CircleAlert} tone="warning" loading={!players && !error} />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between"><CardTitle>Prochain entraînement</CardTitle><MockBadge /></div>
            <CardDescription>{MOCK_NEXT_SESSION.date}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p className="font-medium">{MOCK_NEXT_SESSION.title}</p>
            <p className="flex items-center gap-2 text-muted-foreground"><Clock className="size-4" />{MOCK_NEXT_SESSION.durationMin} min</p>
            <p className="flex items-center gap-2 text-muted-foreground"><MapPin className="size-4" />{MOCK_NEXT_SESSION.place}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between"><CardTitle>Prochain match</CardTitle><MockBadge /></div>
            <CardDescription>{MOCK_NEXT_GAME.date}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p className="font-medium">{MOCK_NEXT_GAME.home ? 'Domicile' : 'Extérieur'} — {MOCK_NEXT_GAME.opponent}</p>
            <p className="text-muted-foreground">{MOCK_NEXT_GAME.competition}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between"><CardTitle>Progression globale</CardTitle><MockBadge /></div>
            <CardDescription>Moyenne des évaluations, 7 dernières semaines</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold tabular-nums">{fr1(MOCK_PROGRESS.at(-1) ?? 0)} <span className="text-sm font-normal text-success">+0,8</span></p>
            <Sparkline values={MOCK_PROGRESS} />
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>Joueurs indisponibles</CardTitle><CardDescription>Données de l'effectif</CardDescription></CardHeader>
          <CardContent>
            {unavailable.length === 0
              ? <p className="text-sm text-muted-foreground">Tout l'effectif est disponible.</p>
              : (
                <ul className="space-y-2">
                  {unavailable.map((p) => (
                    <li key={p.id} className="flex items-center justify-between text-sm">
                      <span>#{p.jerseyNumber} {p.firstName} {p.lastName}</span>
                      <Badge variant="warning">{positionLabel(profile, p.positions[0]?.code ?? '', true)}</Badge>
                    </li>
                  ))}
                </ul>
              )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><div className="flex items-center justify-between"><CardTitle>Derniers résultats</CardTitle><MockBadge /></div></CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm">
              {MOCK_RESULTS.map((r) => (
                <li key={r.opponent} className="flex items-center justify-between">
                  <span>{r.opponent} <span className="text-muted-foreground">· {r.date}</span></span>
                  <Badge variant={r.win ? 'success' : 'destructive'}>{r.win ? 'V' : 'D'} {r.score}</Badge>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><div className="flex items-center justify-between"><CardTitle>Dernières évaluations</CardTitle><MockBadge /></div></CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm">
              {MOCK_EVALUATIONS.map((e) => (
                <li key={e.player} className="flex items-center justify-between">
                  <span>{e.player} <span className="text-muted-foreground">· {e.date}</span></span>
                  <span className={e.delta >= 0 ? 'text-success' : 'text-destructive'}>{e.delta >= 0 ? '+' : ''}{fr1(e.delta)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-4 border-t pt-3">
              <p className="mb-2 flex items-center gap-2 text-xs text-muted-foreground"><Library className="size-3.5" />Systèmes récemment utilisés</p>
              <div className="flex flex-wrap gap-1.5">{MOCK_RECENT_SYSTEMS.map((s) => <Badge key={s} variant="secondary">{s}</Badge>)}</div>
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  );
}

function PlayerDashboard() {
  const { team } = useCurrentTeam();
  const user = useSession((s) => s.user);
  const { players } = useRoster(team?.id);
  const profile = useSportProfile(team?.sport.code);
  const me = players?.[0];
  return (
    <>
      <PageHeader title="Mon espace" description={`${user?.displayName} · ${team?.name}`} />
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
              </>
            ) : <p className="text-muted-foreground">Chargement…</p>}
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex items-center justify-between"><CardTitle>Exercices assignés</CardTitle><MockBadge /></div>
            <CardDescription>Auto-entraînement (F-ENT-04)</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {MOCK_ASSIGNED_DRILLS.map((d) => (
                <li key={d.title} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span className="flex items-center gap-3"><Dumbbell className="size-4 text-muted-foreground" />{d.title}</span>
                  <span className="flex items-center gap-2">
                    <Badge variant="secondary">{d.skill}</Badge>
                    <Badge variant={d.done ? 'success' : 'outline'}>{d.done ? 'Fait' : d.due}</Badge>
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><div className="flex items-center justify-between"><CardTitle>Ma progression</CardTitle><MockBadge /></div></CardHeader>
          <CardContent>
            <Sparkline values={MOCK_PROGRESS} />
            <Button asChild variant="outline" size="sm" className="mt-3"><Link to="/suivi"><ChartLine />Voir le détail</Link></Button>
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader><div className="flex items-center justify-between"><CardTitle>Prochaines échéances</CardTitle><MockBadge /></div></CardHeader>
          <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
            <p className="flex items-center gap-2"><CalendarDays className="size-4 text-primary" />Entraînement · {MOCK_NEXT_SESSION.date}</p>
            <p className="flex items-center gap-2"><Trophy className="size-4 text-primary" />Match · {MOCK_NEXT_GAME.date}</p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
