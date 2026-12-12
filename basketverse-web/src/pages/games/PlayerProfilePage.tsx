/**
 * Fiche joueur côté matchs : bandeau (photo, numéro, poste, moyennes, gabarit), 5 derniers matchs avec la ligne de
 * statistiques du joueur, profil (forces, axes de progrès, objectifs) et autres joueurs de l'équipe.
 */
import { ArrowLeft, ChevronRight, LineChart, Loader2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import type { PlayerView } from '@/api/types';
import { useCurrentTeam } from '@/auth/session';
import { TeamCrest } from '@/components/sport/TeamCrest';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { positionLabel, useSportProfile } from '@/sport/useSportProfile';
import { PlayerPhoto } from '../roster/PlayerPhoto';
import { frDay } from '../training/trainingApi';
import { HAND_LABELS, STATUS_LABELS, useRoster } from '../useRoster';
import { FormBadges } from './MatchCard';
import { fr1, matchApi, pct, type Line, type Season } from './matchApi';
import { type SeasonGame } from './matchInsights';
import { StatCell } from './TeamBanner';

interface GameLine { game: SeasonGame; line: Line | null }

const made = (l: Line | null, code: string) => (l ? `${l.values[`${code}_made`] ?? 0}-${l.values[`${code}_att`] ?? 0}` : '—');

export function PlayerProfilePage() {
  const { playerId } = useParams();
  const { team } = useCurrentTeam();
  const profile = useSportProfile(team?.sport.code);
  const { players } = useRoster(team?.id);
  const [season, setSeason] = useState<Season | null>(null);
  const [last, setLast] = useState<GameLine[] | null>(null);

  useEffect(() => {
    if (!team) return;
    let alive = true;
    matchApi.season(team.id).then((s) => alive && setSeason(s)).catch(() => alive && setSeason(null));
    return () => { alive = false; };
  }, [team]);

  // Ligne du joueur dans chacun des 5 derniers matchs joués (une feuille de match par appel)
  useEffect(() => {
    if (!season || !playerId) return;
    let alive = true;
    const recent = season.games.filter((g) => g.outcome !== null).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
    Promise.all(recent.map((game) => matchApi.stats(game.gameId)
      .then((s) => ({ game, line: s.players.find((x) => x.player.id === playerId)?.line ?? null }))
      .catch(() => ({ game, line: null }))))
      .then((r) => alive && setLast(r));
    return () => { alive = false; };
  }, [season, playerId]);

  const view = useMemo(() => players?.find((p) => p.id === playerId), [players, playerId]);
  const stats = season?.players.find((p) => p.player.id === playerId);
  if (!team || !playerId) return null;
  if (!players) return <Card className="grid h-64 place-items-center"><Loader2 className="animate-spin text-muted-foreground" aria-label="Chargement" /></Card>;
  if (!view) return <Card className="p-6"><p>Joueur introuvable dans l'effectif.</p><Button asChild variant="link" className="px-0"><Link to="/matchs?onglet=joueurs">Retour aux joueurs</Link></Button></Card>;

  const teamName = team.app?.name ?? team.name;
  const main = view.positions.find((p) => p.main) ?? view.positions[0];
  const pos = main ? positionLabel(profile, main.code) : 'Poste à définir';
  const a = stats?.averages ?? {};
  const others = players.filter((p) => p.id !== view.id).sort((x, y) => (x.jerseyNumber ?? 999) - (y.jerseyNumber ?? 999));

  return (
    <>
      <div className="mb-3"><Button asChild variant="ghost" size="sm"><Link to="/matchs?onglet=joueurs"><ArrowLeft />Joueurs</Link></Button></div>
      <section aria-label={`Fiche de ${view.firstName} ${view.lastName}`} className="relative mb-5 overflow-hidden rounded-xl border border-white/10 bg-[#0b0b0c] text-white">
        <div aria-hidden className="pointer-events-none absolute -right-12 -top-16 opacity-[0.06]"><TeamCrest name={teamName} accent={team.app?.accentColor} className="size-[24rem]" title="" /></div>
        <div aria-hidden className="absolute inset-y-0 right-0 w-1/2 bg-gradient-to-l from-primary/15 to-transparent" />
        <div className="relative grid items-end gap-4 px-5 pt-5 md:grid-cols-[auto_minmax(0,1fr)] md:px-10">
          <div className="flex items-end gap-4">
            <TeamCrest name={teamName} accent={team.app?.accentColor} className="mb-auto size-14 sm:size-20" />
            <PlayerPhoto playerId={view.id} hasPhoto={view.hasPhoto} name={`${view.firstName} ${view.lastName}`} number={view.jerseyNumber} square
              className="size-40 rounded-b-none sm:size-56" />
          </div>
          <div className="pb-6">
            <p className="text-sm text-white/80 sm:text-base">{teamName} | {view.jerseyNumber !== null ? `#${view.jerseyNumber}` : 'Sans numéro'} | {pos}</p>
            <h1 className="mt-1 text-4xl font-black uppercase leading-[0.95] tracking-tight sm:text-6xl">
              <span className="block">{view.firstName}</span><span className="block">{view.lastName}</span>
            </h1>
            <div className="mt-3 flex flex-wrap gap-2">
              <Badge variant={view.status === 'UNAVAILABLE' ? 'destructive' : view.status === 'STARTER' ? 'default' : 'secondary'}>{STATUS_LABELS[view.status]}</Badge>
              {view.versatile && <Badge variant="outline" className="border-white/30 text-white">Polyvalent</Badge>}
            </div>
          </div>
        </div>
        <div className="relative grid grid-cols-3 border-t border-white/10 lg:grid-cols-[repeat(3,minmax(0,1fr))_minmax(0,2.4fr)]">
          <StatCell label="PTS / match" value={fr1(a.pts)} className="border-r border-white/10" />
          <StatCell label="REB / match" value={fr1(a.reb)} className="border-r border-white/10" />
          <StatCell label="PD / match" value={fr1(a.ast)} className="lg:border-r lg:border-white/10" />
          <dl className="col-span-3 grid grid-cols-2 border-t border-white/10 text-center sm:grid-cols-4 lg:col-span-1 lg:border-t-0">
            {[
              ['Taille', view.heightCm ? `${(view.heightCm / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2 })} m` : '—'],
              ['Main forte', view.dominantHand ? HAND_LABELS[view.dominantHand] : '—'],
              ['Matchs joués', String(stats?.games ?? 0)],
              ['Arrivée', view.joinedOn ? frDay(view.joinedOn, { month: 'short', year: 'numeric' }) : '—'],
            ].map(([k, v]) => (
              <div key={k} className="border-white/10 px-3 py-3 [&:not(:last-child)]:border-r">
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-white/60">{k}</dt>
                <dd className="mt-0.5 font-medium">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <Card className="mb-5 gap-0 p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b p-4">
          <h2 className="text-lg font-black uppercase tracking-tight">5 derniers matchs</h2>
          <Button asChild variant="outline" size="sm"><Link to={`/suivi/${view.id}`}><LineChart />Suivi de progression</Link></Button>
        </div>
        {!last ? <div className="grid h-28 place-items-center"><Loader2 className="animate-spin text-muted-foreground" aria-label="Chargement des matchs" /></div>
          : last.length === 0 ? <p className="p-4 text-sm text-muted-foreground">Aucun match joué cette saison.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-muted/60 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                <tr>
                  {['Date', 'Rencontre', 'V/D', 'Score', 'MIN', 'PTS', 'Tirs', 'TIRS %', '3 PTS', 'LF', 'RO', 'RD', 'REB', 'PD', 'INT', 'CT', 'BP', 'F'].map((h, i) => (
                    <th key={h} scope="col" className={cn('px-2 py-2.5', i < 2 ? 'text-left first:pl-4' : 'text-right')}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {last.map(({ game, line }) => {
                  const v = line?.values ?? {};
                  return (
                    <tr key={game.gameId} className="border-t">
                      <td className="py-2.5 pl-4 pr-2"><Link to={`/matchs/${game.gameId}`} className="text-primary hover:underline">{frDay(game.date, { day: 'numeric', month: 'short', year: 'numeric' })}</Link></td>
                      <td className="px-2 whitespace-nowrap">{game.home ? 'vs' : '@'} {game.opponent}</td>
                      <td className="px-2 text-right"><FormBadges outcomes={game.outcome ? [game.outcome] : []} className="justify-end" /></td>
                      <td className="px-2 text-right tabular-nums">{game.ourScore}–{game.theirScore}</td>
                      {line ? (
                        <>
                          <td className="px-2 text-right tabular-nums">{line.minutes ?? '—'}</td>
                          <td className="px-2 text-right font-semibold tabular-nums">{v.pts ?? 0}</td>
                          <td className="px-2 text-right tabular-nums">{made(line, 'fg')}</td>
                          <td className="px-2 text-right tabular-nums">{pct(line.pct.fg_pct)}</td>
                          <td className="px-2 text-right tabular-nums">{made(line, 'fg3')}</td>
                          <td className="px-2 text-right tabular-nums">{made(line, 'ft')}</td>
                          {['oreb', 'dreb', 'reb', 'ast', 'stl', 'blk', 'tov', 'pf'].map((k) => <td key={k} className="px-2 text-right tabular-nums">{v[k] ?? 0}</td>)}
                        </>
                      ) : <td colSpan={14} className="px-2 text-right text-muted-foreground">N'a pas joué</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="mb-5 grid gap-5 md:grid-cols-3">
        {([['Points forts', view.strengths], ['Axes de progrès', view.weaknesses], ['Objectifs', view.objectives]] as const).map(([title, text]) => (
          <Card key={title} className="gap-2 p-4">
            <h2 className="text-base font-black uppercase tracking-tight">{title}</h2>
            <p className="whitespace-pre-line text-sm text-muted-foreground">{text || 'Non renseigné par l\'encadrement.'}</p>
          </Card>
        ))}
      </div>

      <Card className="gap-0 p-0">
        <h2 className="border-b p-4 text-lg font-black uppercase tracking-tight">Autres joueurs de {teamName}</h2>
        <ul className="flex snap-x gap-3 overflow-x-auto p-4">
          {others.map((p) => <OtherPlayer key={p.id} p={p} pos={p.positions[0] ? positionLabel(profile, (p.positions.find((x) => x.main) ?? p.positions[0]!).code, true) : ''} />)}
        </ul>
      </Card>
    </>
  );
}

function OtherPlayer({ p, pos }: { p: PlayerView; pos: string }) {
  return (
    <li className="snap-start">
      <Link to={`/matchs/joueurs/${p.id}`} className="group flex w-52 items-end gap-3 rounded-lg border bg-muted/20 p-3 transition-colors hover:border-primary/60">
        <PlayerPhoto playerId={p.id} hasPhoto={p.hasPhoto} name={`${p.firstName} ${p.lastName}`} number={p.jerseyNumber} square className="size-20 shrink-0" />
        <span className="min-w-0 pb-1">
          <span className="block text-[11px] font-semibold text-muted-foreground">{p.jerseyNumber !== null ? `#${p.jerseyNumber}` : ''}{pos ? ` | ${pos}` : ''}</span>
          <span className="block truncate text-sm font-black uppercase leading-tight">{p.firstName}</span>
          <span className="block truncate text-sm font-black uppercase leading-tight">{p.lastName}</span>
          <ChevronRight className="mt-1 size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
        </span>
      </Link>
    </li>
  );
}
