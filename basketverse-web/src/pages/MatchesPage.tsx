/**
 * Matchs (F-MAT-01 à 05) : calendrier (à venir, joués avec leur score), accès à la feuille de match, au plan et
 * aux rotations ; onglet Saison : bilan, forces et faiblesses, statistiques individuelles, carte de chaleur des tirs.
 */
import { CalendarDays, Loader2, Plus } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { describeError } from '@/api/client';
import type { PlayerView } from '@/api/types';
import { useCurrentTeam } from '@/auth/session';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { FieldSpec } from '@/engine/tactic/model';
import { cn } from '@/lib/utils';
import { positionLabel, useSportProfile } from '@/sport/useSportProfile';
import { useTeamLogo } from '@/components/sport/useTeamLogo';
import { SeasonPanel } from './games/SeasonPanel';
import { matchApi, type Season } from './games/matchApi';
import { MatchCard } from './games/MatchCard';
import { PlayersStats } from './games/PlayersStats';
import { TeamBanner } from './games/TeamBanner';
import { GameDialog } from './games/GameDialog';
import { gamesApi, type GameView } from './games/gamesApi';
import { frDay } from './training/trainingApi';
import { useRoster } from './useRoster';

/** Bandeau des journées de match : un jour par date du calendrier ; choisir un jour filtre la liste. */
function DateStrip({ dates, selected, today, onSelect }: { dates: string[]; selected: string | null; today: string; onSelect: (d: string | null) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  // Au chargement : la prochaine journée visible sans faire défiler
  useEffect(() => {
    const next = ref.current?.querySelector<HTMLElement>('[data-next="true"]');
    if (next && ref.current) ref.current.scrollLeft = Math.max(0, next.offsetLeft - ref.current.clientWidth / 2 + next.clientWidth / 2);
  }, [dates.length]);
  const next = dates.find((d) => d >= today);
  return (
    <Card className="mb-4 flex-row items-center gap-3 p-3">
      <span className="hidden items-center gap-2 whitespace-nowrap px-2 text-sm font-semibold sm:inline-flex">
        <CalendarDays className="size-4 text-primary" />{frDay(selected ?? next ?? today, { month: 'long', year: 'numeric' })}
      </span>
      <div ref={ref} role="radiogroup" aria-label="Journées de match" className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto pb-0.5">
        <button type="button" role="radio" aria-checked={selected === null} onClick={() => onSelect(null)}
          className={cn('shrink-0 rounded-lg border px-3 text-sm font-semibold transition-colors', selected === null ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted')}>
          Tous
        </button>
        {dates.map((d) => (
          <button key={d} type="button" role="radio" aria-checked={selected === d} data-next={d === next}
            aria-label={frDay(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} onClick={() => onSelect(selected === d ? null : d)}
            className={cn('flex w-14 shrink-0 flex-col items-center rounded-lg border px-1 py-1.5 leading-tight transition-colors',
              selected === d ? 'border-primary bg-primary text-primary-foreground' : d < today ? 'text-muted-foreground hover:bg-muted' : 'hover:bg-muted',
              d === today && selected !== d && 'border-primary/60')}>
            <span className="text-[11px] capitalize">{frDay(d, { weekday: 'short' }).replace('.', '')}</span>
            <span className="text-lg font-black tabular-nums">{Number(d.slice(8, 10))}</span>
            <span className="text-[10px] capitalize opacity-80">{frDay(d, { month: 'short' }).replace('.', '')}</span>
          </button>
        ))}
      </div>
    </Card>
  );
}

export function MatchesPage() {
  const { team, can } = useCurrentTeam();
  const logoUrl = useTeamLogo(team);
  const [games, setGames] = useState<GameView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ editing: GameView | null } | null>(null);
  const [season, setSeason] = useState<Season | null>(null);
  const [params, setParams] = useSearchParams();
  const [day, setDay] = useState<string | null>(null);
  const { players } = useRoster(team?.id);
  const roster = useMemo(() => new Map<string, PlayerView>((players ?? []).map((p) => [p.id, p])), [players]);
  const profile = useSportProfile(team?.sport.code);
  const field = useMemo<FieldSpec | null>(
    () => (profile ? { lengthM: profile.field.lengthM, widthM: profile.field.widthM, markings: profile.field.markings ?? [] } : null), [profile]);

  const reload = useCallback(() => {
    if (!team) return;
    gamesApi.list(team.id).then(setGames).catch((e) => setError(describeError(e)));
    matchApi.season(team.id).then(setSeason).catch(() => setSeason(null));
  }, [team]);
  useEffect(reload, [reload]);

  if (!team) return null;
  const today = new Date().toLocaleDateString('sv-SE');
  const dates = [...new Set((games ?? []).map((g) => g.date))].sort();
  const visible = (games ?? []).filter((g) => day === null || g.date === day);
  const upcoming = visible.filter((g) => !g.past);
  const past = visible.filter((g) => g.past).reverse();
  const us = { name: team.app?.name ?? team.name, accent: team.app?.accentColor, logoUrl };
  const positionOf = (p: PlayerView | undefined) => {
    const main = p?.positions.find((x) => x.main) ?? p?.positions[0];
    return main ? positionLabel(profile, main.code, true) : '—';
  };
  const card = (g: GameView) => (
    <MatchCard key={g.id} g={g} score={season?.games.find((x) => x.gameId === g.id)} season={season} us={us} roster={roster}
      canRotate={canRotate} onEdit={() => setDialog({ editing: g })} onDelete={() => remove(g)} />
  );
  const canRotate = can('ROSTER_READ');
  const remove = (g: GameView) => {
    gamesApi.remove(g.id).then(reload).catch((e) => setError(describeError(e)));
  };

  return (
    <>
      <PageHeader title="Matchs" description="Calendrier, feuilles de match, statistiques calculées et préparation"
        actions={can('MATCHES_WRITE') ? <Button onClick={() => setDialog({ editing: null })}><Plus />Nouveau match</Button> : undefined} />
      {error && <p role="alert" className="mb-4 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
      <TeamBanner team={us} subtitle={`${team.category} · saison ${team.season}`} season={season} />
      <Tabs value={params.get('onglet') ?? 'calendrier'} onValueChange={(v) => setParams({ onglet: v }, { replace: true })}>
        <TabsList className="mb-4 max-w-full justify-start overflow-x-auto">
          <TabsTrigger value="calendrier">Calendrier</TabsTrigger>
          <TabsTrigger value="joueurs">Joueurs</TabsTrigger>
          <TabsTrigger value="saison">Analyse de la saison</TabsTrigger>
        </TabsList>
        <TabsContent value="joueurs"><PlayersStats season={season} roster={roster} positionOf={positionOf} /></TabsContent>
        <TabsContent value="saison"><SeasonPanel teamId={team.id} field={field} /></TabsContent>
        <TabsContent value="calendrier">
      {!games ? <Card className="grid h-40 place-items-center"><Loader2 className="animate-spin text-muted-foreground" aria-label="Chargement" /></Card> : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
          {dates.length > 0 && <DateStrip dates={dates} selected={day} today={today} onSelect={setDay} />}
          <section className="grid grid-cols-[minmax(0,1fr)] gap-3">
            <h2 className="text-lg font-black uppercase tracking-tight">À venir</h2>
            {upcoming.length === 0 && <Card className="p-6 text-center text-sm text-muted-foreground">{day ? 'Aucun match à venir ce jour-là.' : 'Aucun match programmé.'}</Card>}
            {upcoming.map(card)}
          </section>
          {past.length > 0 && (
            <section className="grid grid-cols-[minmax(0,1fr)] gap-3">
              <h2 className="text-lg font-black uppercase tracking-tight">Résultats</h2>
              {past.map(card)}
            </section>
          )}
        </div>
      )}
        </TabsContent>
      </Tabs>
      <GameDialog open={dialog !== null} teamId={team.id} editing={dialog?.editing ?? null} onClose={() => setDialog(null)}
        onSaved={() => { setDialog(null); reload(); }} />
    </>
  );
}
