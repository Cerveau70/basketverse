/**
 * Carte de match du calendrier : affiche des deux équipes (blasons, bilan, forme), heure ou score, lieu, meneurs de
 * l'équipe, et un panneau « + » avec toutes les informations : horaire, lieu, bilan, série, confrontations
 * précédentes et, pour un match joué, les meilleurs joueurs de la rencontre.
 */
import { CalendarDays, ClipboardList, Clock, Home, Loader2, MapPin, Minus, Pencil, Plane, Plus, Repeat, Trash2, Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import type { PlayerView } from '@/api/types';
import { TeamCrest } from '@/components/sport/TeamCrest';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { PlayerPhoto } from '../roster/PlayerPhoto';
import { frDay, frTime } from '../training/trainingApi';
import type { GameView } from './gamesApi';
import { fr1, matchApi, OUTCOME_LABEL, type MatchStats, type Outcome, type Season } from './matchApi';
import { FORM_LETTER, formBefore, headToHead, leaders, recordOf, recordText, type SeasonGame } from './matchInsights';

const FORM_STYLE: Record<Outcome, string> = {
  WIN: 'bg-emerald-600 text-white',
  LOSS: 'bg-red-600 text-white',
  DRAW: 'bg-zinc-500 text-white',
};

/** Pastilles de forme (V / D / N), plus ancienne à gauche ; « ? » pour le match à venir. */
export function FormBadges({ outcomes, pending = false, className }: { outcomes: Outcome[]; pending?: boolean; className?: string | undefined }) {
  if (outcomes.length === 0 && !pending) return <span className={cn('text-xs text-muted-foreground', className)}>Pas encore de résultat</span>;
  return (
    <span className={cn('inline-flex flex-nowrap justify-center gap-1', className)} aria-label={`Forme : ${outcomes.map((o) => OUTCOME_LABEL[o]).join(', ') || 'aucun résultat'}`}>
      {pending && <span aria-hidden className="grid size-5 place-items-center rounded bg-muted text-xs font-bold text-muted-foreground">?</span>}
      {outcomes.map((o, i) => (
        <span key={i} aria-hidden className={cn('grid size-5 place-items-center rounded text-xs font-bold', FORM_STYLE[o])}>{FORM_LETTER[o]}</span>
      ))}
    </span>
  );
}

/** Série en cours : « 3 victoires de suite ». */
export function streakText(form: Outcome[]): string | null {
  const last = form.at(-1);
  if (!last) return null;
  let n = 0;
  for (let i = form.length - 1; i >= 0 && form[i] === last; i--) n++;
  const word = last === 'WIN' ? 'victoire' : last === 'LOSS' ? 'défaite' : 'nul';
  return `${n} ${word}${n > 1 ? 's' : ''}${n > 1 ? ' de suite' : ''}`;
}

export interface TeamIdentity { name: string; accent?: string | null | undefined; logoUrl?: string | undefined }

/** Une ligne de meneur : photo, nom, numéro et moyennes. */
function LeaderRow({ ref_, photo, cols }: {
  ref_: { id: string; firstName: string; lastName: string; jerseyNumber: number | null };
  photo: PlayerView | undefined;
  cols: (number | null | undefined)[];
}) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_repeat(3,2.75rem)] items-center gap-1 border-t py-2 first:border-t-0">
      <Link to={`/effectif/${ref_.id}`} className="flex min-w-0 items-center gap-2.5 hover:underline">
        <PlayerPhoto playerId={ref_.id} hasPhoto={photo?.hasPhoto ?? false} name={`${ref_.firstName} ${ref_.lastName}`} number={ref_.jerseyNumber} className="size-9 shrink-0" />
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium">{ref_.firstName} {ref_.lastName}</span>
          <span className="block text-[11px] text-muted-foreground">{ref_.jerseyNumber !== null ? `#${ref_.jerseyNumber}` : 'Sans numéro'}</span>
        </span>
      </Link>
      {cols.map((v, i) => <span key={i} className="text-right text-sm tabular-nums">{fr1(v)}</span>)}
    </li>
  );
}

/** Meneurs de l'équipe sur la saison : meilleur marqueur et meilleur rebondeur (ou passeur s'il s'agit du même). */
export function SeasonLeaders({ season, roster, className }: { season: Season | null; roster: Map<string, PlayerView>; className?: string | undefined }) {
  const top = season ? leaders(season.players, 'pts', 1)[0] : undefined;
  const second = season
    ? [...leaders(season.players, 'reb', 2), ...leaders(season.players, 'ast', 2)].find((x) => x.player.player.id !== top?.player.player.id)
    : undefined;
  const rows = [top, second].filter((x): x is NonNullable<typeof x> => x !== undefined);
  return (
    <div className={className}>
      <div className="grid grid-cols-[minmax(0,1fr)_repeat(3,2.75rem)] gap-1 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        <span className="text-foreground">Meneurs de l'équipe</span>
        <span className="text-right">PTS</span><span className="text-right">REB</span><span className="text-right">PD</span>
      </div>
      {rows.length === 0 ? <p className="py-3 text-sm text-muted-foreground">Les meneurs apparaîtront après les premières feuilles de match.</p> : (
        <ul>
          {rows.map(({ player: p }) => (
            <LeaderRow key={p.player.id} ref_={p.player} photo={roster.get(p.player.id)} cols={[p.averages.pts, p.averages.reb, p.averages.ast]} />
          ))}
        </ul>
      )}
    </div>
  );
}

/** Côté d'une équipe dans l'affiche : blason, nom, bilan, forme. */
function Side({ team, sub, form, pending, align }: {
  team: TeamIdentity; sub: string; form?: Outcome[] | undefined; pending?: boolean; align: 'left' | 'right';
}) {
  return (
    <div className={cn('flex min-w-0 flex-col items-center gap-1.5 text-center sm:flex-row sm:gap-3', align === 'right' ? 'sm:flex-row-reverse sm:text-right' : 'sm:text-left')}>
      <span className="grid size-12 shrink-0 place-items-center rounded-xl border bg-background/60 p-1 sm:size-[4.5rem] sm:p-1.5">
        <TeamCrest name={team.name} accent={team.accent} logoUrl={team.logoUrl} className="size-full" />
      </span>
      <span className={cn('flex w-full min-w-0 flex-col gap-1', align === 'right' ? 'sm:items-end' : 'sm:items-start', 'items-center')}>
        <span className="line-clamp-3 max-w-full break-words text-sm font-semibold leading-tight [overflow-wrap:anywhere] sm:text-base">{team.name}</span>
        <span className="text-xs tabular-nums text-muted-foreground">{sub}</span>
        {form && <FormBadges outcomes={form} pending={pending ?? false} className={align === 'right' ? 'sm:flex-row-reverse' : ''} />}
      </span>
    </div>
  );
}

function InfoRow({ icon: Icon, label, value }: { icon: typeof Clock; label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 border-t py-2 text-sm first:border-t-0">
      <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground"><Icon className="size-4" aria-hidden />{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  );
}

/** Meilleurs joueurs d'un match joué (points, rebonds, passes), lus dans la feuille de match. */
function GameTopPlayers({ gameId, roster }: { gameId: string; roster: Map<string, PlayerView> }) {
  const [data, setData] = useState<MatchStats | null | 'error'>(null);
  useEffect(() => {
    let alive = true;
    matchApi.stats(gameId).then((d) => alive && setData(d)).catch(() => alive && setData('error'));
    return () => { alive = false; };
  }, [gameId]);
  if (data === null) return <Loader2 className="my-3 size-4 animate-spin text-muted-foreground" aria-label="Chargement des meilleurs joueurs" />;
  if (data === 'error' || data.players.length === 0) return <p className="py-2 text-sm text-muted-foreground">Feuille de match non remplie.</p>;
  const rows = [...data.players].sort((a, b) => (b.line.values.pts ?? 0) - (a.line.values.pts ?? 0)).slice(0, 3);
  return (
    <ul>
      {rows.map(({ player, line }) => (
        <LeaderRow key={player.id} ref_={player} photo={roster.get(player.id)} cols={[line.values.pts, line.values.reb, line.values.ast]} />
      ))}
    </ul>
  );
}

export function MatchCard({ g, score, season, us, roster, canRotate, onEdit, onDelete }: {
  g: GameView;
  score?: SeasonGame | undefined;
  season: Season | null;
  us: TeamIdentity;
  roster: Map<string, PlayerView>;
  canRotate: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const games = season?.games ?? [];
  const played = Boolean(score?.outcome);
  const form = formBefore(games, played ? null : g.date).slice(-5);
  const formAtGame = played ? formBefore(games.filter((x) => x.date <= g.date), null) : form;
  const h2h = headToHead(games, g.opponent.name, g.id);
  const h2hRecord = recordOf(h2h);
  const seasonRecord = season ? recordText(season.record) : '—';
  const day = frDay(g.date, { weekday: 'short', day: 'numeric', month: 'short' });
  const opp: TeamIdentity = { name: g.opponent.name };
  const [home, away] = g.home ? [us, opp] : [opp, us];
  const usIsHome = g.home;
  const detailsId = `match-details-${g.id}`;

  const sideFor = (t: TeamIdentity, isUs: boolean, align: 'left' | 'right') => (
    <Side team={t} align={align}
      sub={isUs ? `Bilan ${seasonRecord}` : h2h.length > 0 ? `Face à face ${recordText(h2hRecord)}` : 'Première confrontation'}
      form={isUs ? formAtGame : undefined} pending={isUs && !played} />
  );

  return (
    <Card className="gap-0 overflow-hidden p-0">
      <div className="grid lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <div className="relative p-4 sm:p-5">
          {g.editable && (
            <div className="absolute right-2 top-2 flex items-center gap-1">
              <Button size="icon" variant="ghost" className="size-8" aria-label={`Modifier le match contre ${g.opponent.name}`} onClick={onEdit}><Pencil /></Button>
              {confirm ? (
                <>
                  <Button size="sm" variant="destructive" onClick={onDelete}>Supprimer{g.hasRotation ? ' avec sa rotation' : ''}</Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>Annuler</Button>
                </>
              ) : (
                <Button size="icon" variant="ghost" className="size-8 text-destructive" aria-label={`Supprimer le match contre ${g.opponent.name}`} onClick={() => setConfirm(true)}><Trash2 /></Button>
              )}
            </div>
          )}
          <p className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 pr-20 text-xs font-medium text-muted-foreground">
            {g.competition && <span className="inline-flex items-center gap-1 text-foreground"><Trophy className="size-3.5 text-primary" />{g.competition}</span>}
            <span className="inline-flex items-center gap-1">{g.home ? <Home className="size-3.5" /> : <Plane className="size-3.5" />}{g.home ? 'Domicile' : 'Extérieur'}</span>
          </p>
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-4">
            {sideFor(home, usIsHome, 'left')}
            <div className="flex flex-col items-center gap-1 px-1 text-center">
              {played && score ? (
                <>
                  <span className="whitespace-nowrap text-2xl font-black tabular-nums tracking-tight sm:text-4xl">
                    {usIsHome ? score.ourScore : score.theirScore}<span className="mx-1.5 text-muted-foreground">–</span>{usIsHome ? score.theirScore : score.ourScore}
                  </span>
                  <Badge variant={score.outcome === 'WIN' ? 'success' : score.outcome === 'LOSS' ? 'destructive' : 'secondary'}>{OUTCOME_LABEL[score.outcome!]}</Badge>
                  <span className="text-xs text-muted-foreground">{day}</span>
                </>
              ) : (
                <>
                  <span className="text-xs font-medium text-muted-foreground">{day}</span>
                  <span className="whitespace-nowrap text-2xl font-black tabular-nums tracking-tight sm:text-4xl">{g.startTime ? frTime(g.startTime) : 'Horaire à fixer'}</span>
                  {g.past ? <Badge variant="outline">Résultat à saisir</Badge> : <span className="rounded bg-muted px-2 py-0.5 text-xs font-bold text-muted-foreground">VS</span>}
                </>
              )}
            </div>
            {sideFor(away, !usIsHome, 'right')}
          </div>
          {g.place && <p className="mt-3 flex items-center justify-center gap-1 text-center text-xs text-muted-foreground"><MapPin className="size-3.5 shrink-0" />{g.place}</p>}
          <div className="mt-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            <Button asChild size="sm" variant="outline" className="flex-1 sm:flex-none"><Link to={`/matchs/${g.id}`}><ClipboardList />{g.past ? 'Feuille de match' : 'Plan de match'}</Link></Button>
            {canRotate && (
              <Button asChild size="sm" variant="outline" className="flex-1 sm:flex-none">
                <Link to={`/rotations/${g.id}`}><Repeat />{!g.past ? (g.hasRotation ? 'Rotation prête' : 'Préparer la rotation') : 'Rotations'}</Link>
              </Button>
            )}
            <Button size="sm" variant={open ? 'default' : 'secondary'} className="col-span-2 sm:ml-auto" aria-expanded={open} aria-controls={detailsId} onClick={() => setOpen((o) => !o)}>
              {open ? <Minus /> : <Plus />}{open ? 'Moins d\'informations' : 'Toutes les informations'}
            </Button>
          </div>
        </div>
        <div className="border-t bg-muted/20 p-4 sm:p-5 lg:border-l lg:border-t-0">
          <SeasonLeaders season={season} roster={roster} />
        </div>
      </div>

      {open && (
        <div id={detailsId} className="grid gap-5 border-t bg-background/40 p-4 sm:p-5 md:grid-cols-3">
          <section aria-label="Informations du match">
            <h3 className="mb-1 text-sm font-semibold">Informations</h3>
            <InfoRow icon={CalendarDays} label="Date" value={frDay(g.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} />
            <InfoRow icon={Clock} label="Heure" value={g.startTime ? frTime(g.startTime) : 'À fixer'} />
            <InfoRow icon={MapPin} label="Lieu" value={g.place ?? 'À préciser'} />
            <InfoRow icon={g.home ? Home : Plane} label="Statut" value={g.home ? 'À domicile' : 'À l\'extérieur'} />
            <InfoRow icon={Trophy} label="Compétition" value={g.competition ?? 'Match amical'} />
            {g.notes && <p className="mt-2 rounded-md bg-muted/50 p-2 text-sm text-muted-foreground">{g.notes}</p>}
          </section>
          <section aria-label="Bilan de l'équipe">
            <h3 className="mb-1 text-sm font-semibold">Bilan et forme</h3>
            <InfoRow icon={Trophy} label="Bilan saison" value={<span className="tabular-nums">{seasonRecord}</span>} />
            <InfoRow icon={Trophy} label="Série" value={streakText(form) ?? '—'} />
            <InfoRow icon={Trophy} label="Points marqués" value={<span className="tabular-nums">{fr1(season?.pointsFor)} / match</span>} />
            <InfoRow icon={Trophy} label="Points encaissés" value={<span className="tabular-nums">{fr1(season?.pointsAgainst)} / match</span>} />
            <div className="flex items-center justify-between gap-3 border-t py-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">5 derniers</span>
              <FormBadges outcomes={form} />
            </div>
          </section>
          <section aria-label={`Confrontations avec ${g.opponent.name}`}>
            <h3 className="mb-1 text-sm font-semibold">{played ? 'Meilleurs joueurs du match' : `Confrontations avec ${g.opponent.name}`}</h3>
            {played ? <GameTopPlayers gameId={g.id} roster={roster} /> : null}
            {(!played || h2h.length > 0) && (
              <>
                {played && <h3 className="mb-1 mt-4 text-sm font-semibold">Autres confrontations</h3>}
                {h2h.length === 0 ? <p className="py-2 text-sm text-muted-foreground">Aucune rencontre précédente cette saison.</p> : (
                  <ul>
                    {h2h.slice(0, 5).map((x) => (
                      <li key={x.gameId} className="flex items-center justify-between gap-2 border-t py-2 text-sm first:border-t-0">
                        <Link to={`/matchs/${x.gameId}`} className="hover:underline">{frDay(x.date, { day: 'numeric', month: 'short', year: 'numeric' })} · {x.home ? 'dom.' : 'ext.'}</Link>
                        <span className="inline-flex items-center gap-2 tabular-nums">{x.ourScore} – {x.theirScore}<FormBadges outcomes={[x.outcome!]} /></span>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </Card>
  );
}
