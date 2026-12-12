/**
 * Rotations (F-ROT-01 à 05) : choix du match puis préparation. Sans match choisi, le prochain match est ouvert.
 */
import { Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { describeError } from '@/api/client';
import { useCurrentTeam } from '@/auth/session';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { gamesApi, type GameView } from './games/gamesApi';
import { RotationEditor } from './rotations/RotationEditor';
import { frDay, frTime } from './training/trainingApi';

export function RotationsPage() {
  const { gameId } = useParams();
  const { team } = useCurrentTeam();
  const navigate = useNavigate();
  const [games, setGames] = useState<GameView[] | null>(null);
  const [error, setError] = useState<string | null>(null);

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
  const description = game
    ? `${game.home ? 'Domicile' : 'Extérieur'} — ${game.opponent.name} · ${frDay(game.date, { weekday: 'long', day: 'numeric', month: 'long' })}${game.startTime ? ` · ${frTime(game.startTime)}` : ''}`
    : 'Cinq de départ, temps de jeu, combinaisons et proposition automatique';

  return (
    <>
      <PageHeader title="Rotations" description={description}
        actions={games && games.length > 0 ? (
          <select aria-label="Match" className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={gameId ?? ''}
            onChange={(e) => navigate(`/rotations/${e.target.value}`)}>
            {games.map((g) => <option key={g.id} value={g.id}>{frDay(g.date, { day: 'numeric', month: 'short' })} · {g.opponent.name}{g.past ? ' (joué)' : ''}</option>)}
          </select>
        ) : undefined} />
      {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
      {!games ? <Card className="grid h-40 place-items-center"><Loader2 className="animate-spin text-muted-foreground" aria-label="Chargement" /></Card>
        : games.length === 0 ? (
          <Card className="grid place-items-center gap-3 p-8 text-center text-sm text-muted-foreground">
            Les rotations se préparent pour un match. Aucun match n'est encore programmé.
            <Button asChild variant="outline"><Link to="/matchs">Programmer un match</Link></Button>
          </Card>
        ) : gameId ? <RotationEditor key={gameId} gameId={gameId} /> : null}
    </>
  );
}
