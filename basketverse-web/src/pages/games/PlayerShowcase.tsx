/**
 * Fiche d'un joueur façon page de ligue : grand bandeau (photo, numéro, moyennes), derniers matchs et coéquipiers.
 * Blocs partagés par la fiche de l'effectif (avec les actions du staff) et par l'onglet Matchs.
 */
import { ChevronRight, LineChart, Loader2 } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { PlayerView, TeamView } from '@/api/types';
import { TeamCrest } from '@/components/sport/TeamCrest';
import { useTeamLogo } from '@/components/sport/useTeamLogo';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { positionLabel, useSportProfile } from '@/sport/useSportProfile';
import { PlayerPhoto } from '../roster/PlayerPhoto';
import { frDay } from '../training/trainingApi';
import { HAND_LABELS, STATUS_LABELS } from '../useRoster';
import { FormBadges } from './MatchCard';
import { fr1, matchApi, pct, type Line, type Season } from './matchApi';
import type { SeasonGame } from './matchInsights';
import { StatCell } from './TeamBanner';

const made = (l: Line | null, code: string) => (l ? `${l.values[`${code}_made`] ?? 0}-${l.values[`${code}_att`] ?? 0}` : '—');

/** Saison de l'équipe (null tant qu'elle n'est pas chargée ou si elle est indisponible). */
export function useSeason(teamId: string | undefined): Season | null {
  const [season, setSeason] = useState<Season | null>(null);
  useEffect(() => {
    if (!teamId) return;
    let alive = true;
    matchApi.season(teamId).then((x) => alive && setSeason(x)).catch(() => alive && setSeason(null));
    return () => { alive = false; };
  }, [teamId]);
  return season;
}

export function PlayerHero({ view, team, season, actions, photoVersion = 0 }: {
  view: PlayerView; team: TeamView; season: Season | null; actions?: ReactNode; photoVersion?: number;
}) {
  const logoUrl = useTeamLogo(team);
  const profile = useSportProfile(team.sport.code);
  const teamName = team.app?.name ?? team.name;
  const main = view.positions.find((p) => p.main) ?? view.positions[0];
  const pos = main ? positionLabel(profile, main.code) : 'Poste à définir';
  const stats = season?.players.find((p) => p.player.id === view.id);
  const a = stats?.averages ?? {};
  return (
    <section data-theme="dark" aria-label={`Fiche de ${view.firstName} ${view.lastName}`} className="relative mb-5 overflow-hidden rounded-xl border border-white/10 bg-[#071226] text-white">
      <div aria-hidden className="pointer-events-none absolute -right-12 -top-16 opacity-[0.06]"><TeamCrest name={teamName} accent={team.app?.accentColor} logoUrl={logoUrl} className="size-[24rem]" title="" /></div>
      <div aria-hidden className="absolute inset-y-0 right-0 w-1/2 bg-gradient-to-l from-nba-blue/70 to-transparent" />
      <div className="relative grid items-end gap-4 px-5 pt-5 md:grid-cols-[auto_minmax(0,1fr)] md:px-10">
        <div className="flex items-end gap-4">
          <TeamCrest name={teamName} accent={team.app?.accentColor} logoUrl={logoUrl} className="mb-auto size-14 sm:size-20" />
          <PlayerPhoto playerId={view.id} version={photoVersion} hasPhoto={view.hasPhoto} name={`${view.firstName} ${view.lastName}`} number={view.jerseyNumber} square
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
          {actions && <div className="mt-4 flex flex-wrap gap-2">{actions}</div>}
        </div>
      </div>
      <div className="relative grid grid-cols-3 border-t border-white/10 lg:grid-cols-[repeat(3,minmax(0,1fr))_minmax(0,2.4fr)]">
        <StatCell label="PTS / match" value={fr1(a.pts)} className="border-r border-white/10" />
        <StatCell label="REB / match" value={fr1(a.reb)} className="border-r border-white/10" />
        <StatCell label="PD / match" value={fr1(a.ast)} className="lg:border-r lg:border-white/10" />
        <dl className="col-span-3 grid grid-cols-2 border-t border-white/10 text-center sm:grid-cols-4 lg:col-span-1 lg:border-t-0">
          {[
            ['Taille', view.heightCm ? `${(view.heightCm / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2 })} m` : '—'],
            ['Main forte', view.dominantHand ? HAND_LABELS[view.dominantHand] : 'Non précisée'],
            ['Matchs joués', String(stats?.games ?? 0)],
            ['Minutes / match', fr1(a.min)],
          ].map(([k, v]) => (
            <div key={k} className="border-white/10 px-3 py-3 [&:not(:last-child)]:border-r">
              <dt className="text-[11px] font-semibold uppercase tracking-wider text-white/60">{k}</dt>
              <dd className="mt-0.5 font-medium">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

/** Ligne du joueur dans chacun des 5 derniers matchs joués (une feuille de match par appel). */
export function LastGames({ view, season }: { view: PlayerView; season: Season | null }) {
  const [last, setLast] = useState<{ game: SeasonGame; line: Line | null }[] | null>(null);
  const playerId = view.id;
  useEffect(() => {
    if (!season) return;
    let alive = true;
    setLast(null);
    const recent = season.games.filter((g) => g.outcome !== null).sort((x, y) => y.date.localeCompare(x.date)).slice(0, 5);
    void Promise.all(recent.map((game) => matchApi.stats(game.gameId)
      .then((s) => ({ game, line: s.players.find((x) => x.player.id === playerId)?.line ?? null }))
      .catch(() => ({ game, line: null }))))
      .then((r) => alive && setLast(r));
    return () => { alive = false; };
  }, [season, playerId]);
  return (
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
  );
}

/** Coéquipiers, en bande défilante. */
export function Teammates({ view, players, team }: { view: PlayerView; players: PlayerView[]; team: TeamView }) {
  const profile = useSportProfile(team.sport.code);
  const teamName = team.app?.name ?? team.name;
  const others = players.filter((p) => p.id !== view.id).sort((x, y) => (x.jerseyNumber ?? 999) - (y.jerseyNumber ?? 999));
  if (others.length === 0) return null;
  return (
    <Card className="gap-0 p-0">
      <h2 className="border-b p-4 text-lg font-black uppercase tracking-tight">Autres joueurs de {teamName}</h2>
      <ul className="flex snap-x gap-3 overflow-x-auto p-4">
        {others.map((p) => <OtherPlayer key={p.id} p={p} pos={p.positions[0] ? positionLabel(profile, (p.positions.find((x) => x.main) ?? p.positions[0]!).code, true) : ''} />)}
      </ul>
    </Card>
  );
}

function OtherPlayer({ p, pos }: { p: PlayerView; pos: string }) {
  return (
    <li className="snap-start">
      <Link to={`/effectif/${p.id}`} className="group flex w-52 items-end gap-3 rounded-lg border bg-muted/20 p-3 transition-colors hover:border-primary/60">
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
