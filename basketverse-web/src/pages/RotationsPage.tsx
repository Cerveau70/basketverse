/**
 * Rotations (F-ROT-01 à 05) : choix du match puis préparation. Sans match choisi, le prochain match est ouvert.
 */
import { Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { describeError } from '@/api/client';
import { useCurrentTeam } from '@/auth/session';
import { PageHeader } from '@/components/PageHeader';
import { TeamCrest } from '@/components/sport/TeamCrest';
import { useTeamLogo } from '@/components/sport/useTeamLogo';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { gamesApi, type GameView } from './games/gamesApi';
import { recordText } from './games/matchInsights';
import { useSeason } from './games/PlayerShowcase';
import { RotationEditor } from './rotations/RotationEditor';
import { frDay, frTime } from './training/trainingApi';
import { useRoster } from './useRoster';

export function RotationsPage() {
  const { gameId } = useParams();
  const { team } = useCurrentTeam();
  const navigate = useNavigate();
  const [games, setGames] = useState<GameView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const logoUrl = useTeamLogo(team);
  const season = useSeason(team?.id);
  const { players } = useRoster(team?.id);

  useEffect(() => {
    if (!team) return;
    gamesApi.list(team.id).then((list) => {
      setGames(list);
      if (!gameId) {
        const next = list.find((g) => !g.past) ?? list.at(-1);
        if (next) navigate(`/rotations/${next.id}`, { replace: true });
      }
    }).catch((e) => setError(describeError(e)));
  }, [team, gameId, navigate]);

  if (!team) return null;
  const game = games?.find((g) => g.id === gameId);
  const teamName = team.app?.name ?? team.name;
  const us = { name: teamName, crest: <TeamCrest name={teamName} accent={team.app?.accentColor} logoUrl={logoUrl} className="size-12 sm:size-16" />, hint: season ? recordText(season.record) : '' };
  const them = game ? { name: game.opponent.name, crest: <TeamCrest name={game.opponent.name} className="size-12 sm:size-16" />, hint: game.home ? 'À l\'extérieur' : 'À domicile' } : null;
  const sides = game && them ? (game.home ? [them, us] : [us, them]) : [];

  return (
    <>
      <PageHeader title="Rotations" description="Cinq de départ, relais et temps de jeu, minute par minute"
        actions={games && games.length > 0 ? (
          <select aria-label="Match" className="h-10 w-full rounded-md sm:w-auto border border-input bg-background px-2 text-sm" value={gameId ?? ''}
            onChange={(e) => navigate(`/rotations/${e.target.value}`)}>
            {games.map((g) => <option key={g.id} value={g.id}>{frDay(g.date, { day: 'numeric', month: 'short' })} · {g.opponent.name}{g.past ? ' (joué)' : ''}</option>)}
          </select>
        ) : undefined} />
      {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
      {game && sides[0] && sides[1] && (
        <section data-theme="dark" aria-label={`${teamName} contre ${game.opponent.name}`} className="relative mb-4 overflow-hidden rounded-xl bg-[#071226] text-white">
          <div aria-hidden className="absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-nba-blue to-transparent" />
          <div aria-hidden className="absolute inset-y-0 right-0 w-1/2 bg-gradient-to-l from-nba-red/80 to-transparent" />
          <div className="relative grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 px-3 py-4 sm:px-8">
            <div className="flex min-w-0 flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-4">{sides[0].crest}<div className="min-w-0"><p className="text-xs font-black uppercase leading-tight sm:text-xl">{sides[0].name}</p><p className="text-sm text-white/80">{sides[0].hint}</p></div></div>
            <div className="text-center">
              <p className="text-xl font-black sm:text-3xl">{game.startTime ? frTime(game.startTime) : 'VS'}</p>
              <p className="text-xs text-white/85 sm:text-sm">{frDay(game.date, { weekday: 'short', day: 'numeric', month: 'short' })}</p>
              {game.place && <p className="mt-0.5 hidden max-w-56 truncate text-xs text-white/80 sm:block">{game.place}</p>}
            </div>
            <div className="flex min-w-0 flex-col items-end gap-2 text-right sm:flex-row-reverse sm:items-center sm:gap-4">{sides[1].crest}<div className="min-w-0"><p className="text-xs font-black uppercase leading-tight sm:text-xl">{sides[1].name}</p><p className="text-sm text-white/80">{sides[1].hint}</p></div></div>
          </div>
        </section>
      )}
      {!games ? <Card className="grid h-40 place-items-center"><Loader2 className="animate-spin text-muted-foreground" aria-label="Chargement" /></Card>
        : games.length === 0 ? (
          <Card className="grid place-items-center gap-3 p-8 text-center text-sm text-muted-foreground">
            Les rotations se préparent pour un match. Aucun match n'est encore programmé.
            <Button asChild variant="outline"><Link to="/matchs">Programmer un match</Link></Button>
          </Card>
        ) : gameId ? <RotationEditor key={gameId} gameId={gameId} team={team} roster={players ?? []} season={season} /> : null}
    </>
  );
}
