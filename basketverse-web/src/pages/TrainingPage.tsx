/**
 * Entraînements (F-ENT-01 à 04). Encadrement : calendrier et programmes hebdomadaires, bibliothèque d'exercices,
 * assignations. Joueur : « Mes exercices » (auto-entraînement et suivi de réalisation) et calendrier de l'équipe.
 */
import { CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Circle, Clock, Dumbbell, Loader2, Pencil, Plus, Search, Send, Trash2, TriangleAlert, Trophy, Users } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { describeError } from '@/api/client';
import { useCurrentTeam } from '@/auth/session';
import { CountUp } from '@/components/nba/CountUp';
import { SectionTitle } from '@/components/nba/SectionTitle';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { useSportProfile, type SportProfile } from '@/sport/useSportProfile';
import { TeamCrest } from '@/components/sport/TeamCrest';
import { gamesApi, type GameView } from './games/gamesApi';
import { PlayerPhoto } from './roster/PlayerPhoto';
import { DrillCourt } from './training/DrillCourt';
import { ExerciseDialog } from './training/ExerciseDialog';
import { SessionProfile } from './training/SessionProfile';
import { KIND_STYLE, LOAD_LABEL, loadLevel, matchAdvice, phaseMeta, sessionGaps, sessionLoad } from './training/sessionPlan';
import {
  addDays, DIFFICULTY, frDay, frTime, iso, minutes, mondayOf, parseIso, trainingApi,
  type AssignmentView, type ExerciseView, type ProgramView, type SessionView,
} from './training/trainingApi';
import { useRoster } from './useRoster';

const textarea = 'min-h-16 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ring';

function skillLabels(profile: SportProfile | null, codes: string[]): string[] {
  const all = new Map((profile?.skillCategories ?? []).flatMap((c) => c.skills).map((s) => [s.code, s.label]));
  return codes.map((c) => all.get(c) ?? c);
}

// ---------------------------------------------------------------- Calendrier et programmes (F-ENT-03)

/** Séance détaillée, dans l'ordre du terrain : chaque bloc avec sa phase, sa durée et son schéma. */
function SessionBoard({ session, exercises, sportCode, games }: { session: SessionView; exercises: ExerciseView[]; sportCode: string; games: GameView[] }) {
  const load = sessionLoad(session.phases);
  const advice = matchAdvice(session.date, load, games);
  const gaps = sessionGaps(session.phases);
  let clock = 0;
  return (
    <section aria-label={`Déroulé de la séance ${session.title}`} className="overflow-hidden rounded-xl border bg-card shadow-sm">
      <div data-theme="dark" className="grid gap-4 bg-[#071226] p-5 text-white md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] md:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-white/75">{frDay(session.date, { weekday: 'long', day: 'numeric', month: 'long' })}{session.startTime ? ` · ${frTime(session.startTime)}` : ''}</p>
          <h2 className="mt-1 text-2xl font-black uppercase leading-none tracking-tight sm:text-3xl">{session.title}</h2>
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-white/85"><span>{minutes(session.totalMinutes)}</span><span>{LOAD_LABEL[loadLevel(load)]}</span>{session.place && <span>{session.place}</span>}</p>
          {advice && <p className={cn('mt-3 inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm font-semibold', advice.warn ? 'bg-nba-red' : 'bg-white/10')}>{advice.warn && <TriangleAlert className="size-4" aria-hidden="true" />}{advice.label}</p>}
          {gaps.length > 0 && <p className="mt-2 text-sm text-[#ffb3bd]">À compléter : {gaps.join(', ').toLowerCase()}.</p>}
        </div>
        <SessionProfile phases={session.phases} labels className="h-24" />
      </div>
      <ol className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-4 p-5">
        {session.blocks.map((b, i) => {
          const start = clock;
          clock += b.durationMin;
          const ex = exercises.find((e) => e.id === b.exerciseId);
          const kind = KIND_STYLE[phaseMeta(b.phaseCode).kind];
          return (
            <li key={i} data-play-card className="flex flex-col overflow-hidden rounded-lg border">
              <div className="relative">
                <DrillCourt exercise={ex ?? { skills: b.phaseCode === 'game_situations' ? ['passing'] : b.phaseCode === 'defensive_drills' ? ['steal'] : [] }} sportCode={sportCode} />
                <span className="absolute left-2 top-2 rounded bg-[#071226]/90 px-2 py-0.5 text-xs font-bold tabular-nums text-white">{start}′ à {clock}′</span>
              </div>
              <span aria-hidden="true" className="h-1" style={{ background: kind.color }} />
              <div className="p-3">
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{session.phases.find((p) => p.phaseCode === b.phaseCode)?.label ?? b.phaseCode}</p>
                <p className="font-bold leading-tight">{b.exerciseName ?? b.title}</p>
                {(b.notes ?? ex?.objective) && <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{b.notes ?? ex?.objective}</p>}
              </div>
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t px-5 py-3">
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {[...new Set(session.phases.filter((p) => p.minutes > 0).map((p) => phaseMeta(p.phaseCode).kind))].map((k) => <li key={k} className="flex items-center gap-1.5"><span aria-hidden="true" className="size-2.5 rounded-sm" style={{ background: KIND_STYLE[k].color }} />{KIND_STYLE[k].label}</li>)}
          <li>Hauteur : intensité type de la phase</li>
        </ul>
        <Button asChild size="sm" variant="outline"><Link to={`/entrainements/seance/${session.id}`}>{session.editable ? <><Pencil />Modifier la séance</> : 'Ouvrir la séance'}</Link></Button>
      </div>
    </section>
  );
}

function CalendarTab({ teamId, sportCode, canWrite }: { teamId: string; sportCode: string; canWrite: boolean }) {
  const [params, setParams] = useSearchParams();
  const monday = mondayOf(params.get('semaine') ? parseIso(params.get('semaine') as string) : new Date());
  const from = iso(monday);
  const to = iso(addDays(monday, 6));
  const [sessions, setSessions] = useState<SessionView[] | null>(null);
  const [programs, setPrograms] = useState<ProgramView[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [programDialog, setProgramDialog] = useState<ProgramView | 'new' | null>(null);
  const navigate = useNavigate();
  const [games, setGames] = useState<GameView[]>([]);
  const [exercises, setExercises] = useState<ExerciseView[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  const [upcoming, setUpcoming] = useState<SessionView | null>(null);
  const empty = sessions?.length === 0;
  // Semaine sans séance : la prochaine séance programmée, dans le mois qui suit
  useEffect(() => {
    if (!empty) return;
    let alive = true;
    trainingApi.sessions(teamId, to, iso(addDays(parseIso(to), 28))).then((l) => alive && setUpcoming([...l].sort((a, b) => a.date.localeCompare(b.date))[0] ?? null)).catch(() => undefined);
    return () => { alive = false; };
  }, [empty, teamId, to]);
  // Matchs et exercices enrichissent la semaine ; leur absence (droits) ne bloque pas le calendrier
  useEffect(() => {
    gamesApi.list(teamId).then(setGames).catch(() => setGames([]));
    trainingApi.exercises(teamId).then(setExercises).catch(() => setExercises([]));
  }, [teamId]);

  const reload = useCallback(() => {
    setSessions(null);
    Promise.all([trainingApi.sessions(teamId, from, to), trainingApi.programs(teamId)])
      .then(([s, p]) => { setSessions(s); setPrograms(p); })
      .catch((e) => setError(describeError(e)));
  }, [teamId, from, to]);
  useEffect(reload, [reload]);

  const program = programs.find((p) => p.weekStart === from);
  const goWeek = (n: number) => setParams((p) => { p.set('semaine', iso(addDays(monday, 7 * n))); return p; });
  const days = Array.from({ length: 7 }, (_, i) => iso(addDays(monday, i)));
  const today = iso(new Date());
  const weekGames = games.filter((g) => g.date >= from && g.date <= to);
  const shown = sessions?.find((s) => s.id === picked) ?? sessions?.find((s) => s.date >= today) ?? sessions?.[0] ?? (empty ? upcoming : null);
  const weekMinutes = (sessions ?? []).reduce((a, s) => a + s.totalMinutes, 0);
  const weekLoad = (sessions ?? []).reduce((a, s) => a + sessionLoad(s.phases), 0);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="icon" aria-label="Semaine précédente" onClick={() => goWeek(-1)}><ChevronLeft /></Button>
        <Button variant="outline" size="sm" onClick={() => setParams((p) => { p.delete('semaine'); return p; })}>Cette semaine</Button>
        <Button variant="outline" size="icon" aria-label="Semaine suivante" onClick={() => goWeek(1)}><ChevronRight /></Button>
        <h2 className="ml-1 font-semibold">Semaine du {frDay(from, { day: 'numeric', month: 'long' })} au {frDay(to, { day: 'numeric', month: 'long', year: 'numeric' })}</h2>
        {canWrite && <Button className="ml-auto" size="sm" onClick={() => navigate(`/entrainements/seance/nouvelle?date=${today >= from && today <= to ? today : from}`)}><Plus />Nouvelle séance</Button>}
      </div>
      {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

      <section data-theme="dark" aria-label="Programme de la semaine" className="relative overflow-hidden rounded-xl bg-[#071226] text-white">
        <div aria-hidden="true" className="absolute inset-y-0 right-0 w-2/3 bg-gradient-to-l from-nba-blue to-transparent" />
        <div className="relative flex flex-wrap items-center gap-x-8 gap-y-4 p-5">
          <div className="min-w-60 flex-1">
            <p className="text-xs font-bold uppercase tracking-widest text-white/75">Programme de la semaine</p>
            <p className="mt-1 text-xl font-black uppercase leading-tight tracking-tight">{program ? program.name : 'Aucun programme'}</p>
            {program?.goals && <p className="mt-1 text-sm text-white/85">{program.goals}</p>}
          </div>
          {([['Séances', sessions?.length ?? 0], ['Minutes', weekMinutes], ['Charge', weekLoad], ['Matchs', weekGames.length]] as const).map(([label, v]) => (
            <p key={label} className="text-center" title={label === 'Charge' ? 'Minutes pondérées par l\'intensité type de chaque phase' : undefined}><span className="block text-3xl font-black leading-none"><CountUp value={v} /></span><span className="text-[11px] font-bold uppercase tracking-wider text-white/75">{label}</span></p>
          ))}
          {canWrite && <Button size="sm" className="bg-white text-nba-blue hover:bg-white/90" onClick={() => setProgramDialog(program ?? 'new')}>{program ? <><Pencil />Modifier</> : <><Plus />Programme</>}</Button>}
        </div>
        <div aria-hidden="true" className="relative flex h-1"><span className="flex-1 bg-nba-blue" /><span className="flex-1 bg-white" /><span className="flex-1 bg-nba-red" /></div>
      </section>

      {sessions === null ? (
        <Card className="grid h-40 place-items-center"><Loader2 className="animate-spin text-muted-foreground" aria-label="Chargement" /></Card>
      ) : (
        <ol className="grid gap-2 md:grid-cols-7">
          {days.map((d) => {
            const list = sessions.filter((s) => s.date === d);
            return (
              <li key={d} className={cn('flex min-h-40 flex-col rounded-lg border bg-card p-2', d === today && 'border-2 border-nba-red')}>
                <p className="mb-2 flex items-baseline justify-between"><span className="text-xs font-bold uppercase text-muted-foreground">{d === today ? 'Aujourd\'hui' : frDay(d, { weekday: 'short' })}</span><span className="text-xl font-black leading-none">{Number(d.slice(8))}</span></p>
                <ul className="grid gap-1.5">
                  {weekGames.filter((g) => g.date === d).map((g) => (
                    <li key={g.id}>
                      <Link to={`/matchs/${g.id}`} className="block rounded-md bg-nba-red p-2 text-xs text-white hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                        <span className="mb-1 flex items-center gap-1 font-bold"><Trophy className="size-3 shrink-0" aria-hidden="true" />{g.startTime ? frTime(g.startTime) : 'Match'}</span>
                        <span className="flex items-center gap-1.5"><TeamCrest name={g.opponent.name} className="size-6" /><span className="min-w-0 font-semibold leading-tight">{g.home ? 'vs' : '@'} {g.opponent.name}</span></span>
                      </Link>
                    </li>
                  ))}
                  {list.map((s) => (
                    <li key={s.id}>
                      <button type="button" aria-pressed={shown?.id === s.id} onClick={() => setPicked(s.id)} className={cn('block w-full rounded-md border p-2 text-left text-xs transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-ring', shown?.id === s.id ? 'border-primary bg-primary/10' : 'bg-background')}>
                        <span className="block font-bold leading-tight">{s.title}</span>
                        <span className="mb-1.5 block text-muted-foreground">{frTime(s.startTime)}{s.startTime ? ' · ' : ''}{minutes(s.totalMinutes)}</span>
                        <SessionProfile phases={s.phases} className="h-7" />
                      </button>
                    </li>
                  ))}
                </ul>
                {canWrite && list.length === 0 && (
                  <Link to={`/entrainements/seance/nouvelle?date=${d}`} className="mt-auto rounded-md border border-dashed py-1.5 text-center text-xs text-muted-foreground hover:border-primary hover:text-primary">Ajouter une séance</Link>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {shown && empty && <SectionTitle className="mb-0 mt-2">Prochaine séance</SectionTitle>}
      {shown && <SessionBoard session={shown} exercises={exercises} sportCode={sportCode} games={games} />}

      {programDialog && (
        <ProgramDialog teamId={teamId} weekStart={from} program={programDialog === 'new' ? null : programDialog}
          onClose={() => setProgramDialog(null)} onSaved={() => { setProgramDialog(null); reload(); }} />
      )}
    </div>
  );
}

function ProgramDialog({ teamId, weekStart, program, onClose, onSaved }: { teamId: string; weekStart: string; program: ProgramView | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(program?.name ?? '');
  const [goals, setGoals] = useState(program?.goals ?? '');
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const body = { name: name.trim() || 'Programme', weekStart, goals };
      if (program) await trainingApi.updateProgram(program.id, body);
      else await trainingApi.createProgram(teamId, body);
      onSaved();
    } catch (err) {
      setError(describeError(err));
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogTitle>Programme de la semaine</DialogTitle>
        <DialogDescription>Semaine du {frDay(weekStart, { day: 'numeric', month: 'long' })} : les séances de la semaine y sont rattachées.</DialogDescription>
        <form className="grid gap-3" onSubmit={(e) => void submit(e)}>
          <div className="grid gap-1.5"><Label htmlFor="pg-name">Nom</Label><Input id="pg-name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="grid gap-1.5"><Label htmlFor="pg-goals">Objectifs</Label><textarea id="pg-goals" maxLength={1000} className={textarea} value={goals} onChange={(e) => setGoals(e.target.value)} /></div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            {program && <Button type="button" variant="ghost" className="mr-auto text-destructive" onClick={() => void trainingApi.deleteProgram(program.id).then(onSaved)}><Trash2 />Supprimer</Button>}
            <Button type="button" variant="outline" onClick={onClose}>Annuler</Button>
            <Button type="submit">Enregistrer</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- Bibliothèque d'exercices (F-ENT-02, F-ENT-03)

const LEVEL = ({ n }: { n: number }) => <span className="flex items-center gap-1.5" title={`Difficulté : ${DIFFICULTY[n] ?? n}`}><span className="flex gap-0.5" aria-hidden="true">{[1, 2, 3, 4, 5].map((i) => <span key={i} className={cn('h-3 w-1.5 -skew-x-12 rounded-[1px]', i <= n ? 'bg-nba-red' : 'bg-muted-foreground/25')} />)}</span>{DIFFICULTY[n]}</span>;

/** Fiche de l'exercice, telle qu'on l'explique au bord du terrain. */
function ExerciseSheet({ exercise: e, profile, sportCode, onClose }: { exercise: ExerciseView; profile: SportProfile; sportCode: string; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] max-w-4xl overflow-y-auto">
        <DialogTitle className="text-2xl font-black uppercase tracking-tight">{e.name}</DialogTitle>
        <DialogDescription>{e.objective ?? 'Exercice de la bibliothèque'}</DialogDescription>
        <div className="grid gap-5 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <div className="grid content-start gap-2">
            <DrillCourt exercise={e} sportCode={sportCode} playing className="rounded-lg" />
            <p className="text-xs text-muted-foreground">{e.tacticSystemId ? 'Système relié à l\'exercice.' : 'Schéma type de la compétence travaillée. Reliez un système du tableau tactique pour montrer le vôtre.'} Trait plein : déplacement, zigzag : dribble, pointillé : passe ou tir.</p>
            <p className="flex flex-wrap gap-3 text-sm">
              {e.tacticSystemId && <Link className="font-semibold text-primary hover:underline" to={`/tactique/${e.tacticSystemId}`}>Ouvrir le schéma</Link>}
              {e.mediaId && <Link className="font-semibold text-primary hover:underline" to={`/video/${e.mediaId}`}>Voir la vidéo</Link>}
            </p>
          </div>
          <div className="grid content-start gap-4 text-sm">
            <p className="flex flex-wrap gap-x-4 gap-y-2"><span className="flex items-center gap-1.5 font-semibold"><Clock className="size-4" aria-hidden="true" />{e.durationMin} min</span>{(e.playersMin || e.playersMax) && <span className="flex items-center gap-1.5 font-semibold"><Users className="size-4" aria-hidden="true" />{e.playersMin ?? '?'} à {e.playersMax ?? '?'}</span>}<LEVEL n={e.difficulty} /></p>
            {([['Déroulement', e.description], ['Consignes', e.instructions]] as const).map(([k, v]) => v && <div key={k}><h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{k}</h3><p className="mt-1 whitespace-pre-line">{v}</p></div>)}
            {e.successCriteria && <div className="rounded-lg bg-nba-blue p-3 text-white"><h3 className="text-xs font-bold uppercase tracking-wider text-white/85">Réussi si</h3><p className="mt-1 font-medium">{e.successCriteria}</p></div>}
            <div className="flex flex-wrap gap-1">{skillLabels(profile, e.skills).map((s) => <Badge key={s} variant="secondary">{s}</Badge>)}</div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ExercisesTab({ teamId, sportCode, profile, canWrite }: { teamId: string; sportCode: string; profile: SportProfile; canWrite: boolean }) {
  const [list, setList] = useState<ExerciseView[] | null>(null);
  const [query, setQuery] = useState('');
  const [skill, setSkill] = useState('');
  const [editing, setEditing] = useState<ExerciseView | 'new' | null>(null);
  const [assigning, setAssigning] = useState<ExerciseView | null>(null);
  const [opened, setOpened] = useState<ExerciseView | null>(null);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);

  const reload = useCallback(() => { void trainingApi.exercises(teamId).then(setList).catch((e) => setMessage({ error: true, text: describeError(e) })); }, [teamId]);
  useEffect(reload, [reload]);

  const shown = (list ?? []).filter((e) => (!skill || e.skills.includes(skill))
    && (!query || `${e.name} ${e.objective ?? ''}`.toLowerCase().includes(query.toLowerCase())));
  const skills = profile.skillCategories.flatMap((c) => c.skills);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1">
          <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" aria-hidden="true" />
          <Input className="pl-8" placeholder="Rechercher un exercice" aria-label="Rechercher un exercice" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <select aria-label="Compétence" className="h-10 rounded-md border border-input bg-background px-3 text-sm" value={skill} onChange={(e) => setSkill(e.target.value)}>
          <option value="">Toutes les compétences</option>
          {skills.map((s) => <option key={s.code} value={s.code}>{s.label}</option>)}
        </select>
        {canWrite && <Button onClick={() => setEditing('new')}><Plus />Nouvel exercice</Button>}
      </div>
      {message && <p role={message.error ? 'alert' : 'status'} className={cn('rounded-md px-3 py-2 text-sm', message.error ? 'bg-destructive/10 text-destructive' : 'bg-muted')}>{message.text}</p>}
      {list === null ? <Card className="grid h-40 place-items-center"><Loader2 className="animate-spin text-muted-foreground" aria-label="Chargement" /></Card> : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((e) => (
            <li key={e.id}>
              <Card data-play-card className="relative flex h-full flex-col overflow-hidden transition-all duration-200 hover:-translate-y-1 hover:shadow-xl motion-reduce:hover:translate-y-0">
                <button type="button" aria-label={`Ouvrir ${e.name}`} onClick={() => setOpened(e)} className="absolute inset-0 z-[1] rounded-xl focus-visible:outline-2 focus-visible:outline-ring" />
                <DrillCourt exercise={e} sportCode={sportCode} />
                <CardHeader className="pb-2 pt-4">
                  <CardTitle className="text-lg font-black uppercase leading-tight tracking-tight">{e.name}</CardTitle>
                  {e.objective && <CardDescription>{e.objective}</CardDescription>}
                </CardHeader>
                <CardContent className="grid flex-1 content-between gap-3 text-sm">
                  <p className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
                    <span className="flex items-center gap-1"><Clock className="size-3.5" />{e.durationMin} min</span>
                    {(e.playersMin || e.playersMax) && <span className="flex items-center gap-1"><Users className="size-3.5" />{e.playersMin ?? '?'} à {e.playersMax ?? '?'} joueurs</span>}
                    <LEVEL n={e.difficulty} />
                  </p>
                  <div className="flex flex-wrap gap-1">{skillLabels(profile, e.skills).map((s) => <Badge key={s} variant="secondary">{s}</Badge>)}</div>
                  {canWrite && (
                    <div className="relative z-[2] mt-1 flex gap-1">
                      <Button size="sm" variant="outline" onClick={() => setAssigning(e)}><Send />Assigner</Button>
                      <Button size="icon" variant="ghost" aria-label={`Modifier ${e.name}`} onClick={() => setEditing(e)}><Pencil /></Button>
                      <Button size="icon" variant="ghost" className="text-destructive" aria-label={`Supprimer ${e.name}`}
                        onClick={() => void trainingApi.deleteExercise(e.id).then(reload).catch((err) => setMessage({ error: true, text: describeError(err) }))}><Trash2 /></Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            </li>
          ))}
          {shown.length === 0 && <li className="text-sm text-muted-foreground">Aucun exercice ne correspond.</li>}
        </ul>
      )}
      {opened && <ExerciseSheet exercise={opened} profile={profile} sportCode={sportCode} onClose={() => setOpened(null)} />}
      <ExerciseDialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)} teamId={teamId} profile={profile}
        exercise={editing === 'new' ? null : editing} onSaved={(e) => { setMessage({ error: false, text: `« ${e.name} » enregistré.` }); reload(); }} />
      {assigning && <AssignDialog teamId={teamId} exercise={assigning} onClose={() => setAssigning(null)}
        onDone={(n) => { setAssigning(null); setMessage({ error: false, text: `Exercice assigné à ${n} joueur${n > 1 ? 's' : ''}.` }); }} />}
    </div>
  );
}

function AssignDialog({ teamId, exercise, onClose, onDone }: { teamId: string; exercise: ExerciseView; onClose: () => void; onDone: (n: number) => void }) {
  const { players } = useRoster(teamId);
  const [picked, setPicked] = useState<string[]>([]);
  const [due, setDue] = useState(iso(addDays(new Date(), 7)));
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (picked.length === 0) {
      setError('Choisissez au moins un joueur.');
      return;
    }
    try {
      const res = await trainingApi.assign(teamId, { exerciseId: exercise.id, playerIds: picked, ...(due ? { dueDate: due } : {}), ...(note.trim() ? { note } : {}) });
      onDone(res.length);
    } catch (err) {
      setError(describeError(err));
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto">
        <DialogTitle>Assigner « {exercise.name} »</DialogTitle>
        <DialogDescription>Auto-entraînement : chaque joueur voit l'exercice dans « Mes exercices » et indique quand il l'a réalisé.</DialogDescription>
        <form className="grid gap-3" onSubmit={(e) => void submit(e)}>
          <fieldset className="grid gap-1">
            <legend className="mb-1 text-sm font-medium">Joueurs</legend>
            <div className="grid max-h-56 gap-1 overflow-y-auto rounded-md border p-2 sm:grid-cols-2">
              {(players ?? []).map((p) => (
                <label key={p.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={picked.includes(p.id)}
                    onChange={(e) => setPicked((l) => (e.target.checked ? [...l, p.id] : l.filter((x) => x !== p.id)))} />
                  <span className="tabular-nums text-muted-foreground">{p.jerseyNumber ?? '–'}</span> {p.firstName} {p.lastName}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid gap-1.5"><Label htmlFor="as-due">À réaliser avant le</Label><Input id="as-due" type="date" value={due} onChange={(e) => setDue(e.target.value)} /></div>
          <div className="grid gap-1.5"><Label htmlFor="as-note">Consigne personnelle</Label><textarea id="as-note" maxLength={500} className={textarea} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>Annuler</Button>
            <Button type="submit"><Send className="size-4" />Assigner</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- Assignations et suivi (F-ENT-04)

function AssignmentsTab({ teamId }: { teamId: string }) {
  const [list, setList] = useState<AssignmentView[] | null>(null);
  const { players } = useRoster(teamId);
  const reload = useCallback(() => { void trainingApi.assignments(teamId).then(setList); }, [teamId]);
  useEffect(reload, [reload]);
  if (!list) return <Card className="grid h-40 place-items-center"><Loader2 className="animate-spin text-muted-foreground" aria-label="Chargement" /></Card>;
  const todo = list.filter((a) => a.status === 'ASSIGNED');
  const done = list.filter((a) => a.status === 'DONE');
  const row = (a: AssignmentView) => (
    <li key={a.id} className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-3 text-sm">
      <PlayerPhoto playerId={a.playerId} hasPhoto={players?.find((p) => p.id === a.playerId)?.hasPhoto ?? false} name={a.playerName} className="size-11 ring-2 ring-border" />
      {a.status === 'DONE' ? <CheckCircle2 className="size-5 text-success" aria-label="Réalisé" /> : <Circle className={cn('size-5', a.overdue ? 'text-destructive' : 'text-muted-foreground')} aria-label={a.overdue ? 'En retard' : 'À faire'} />}
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{a.exercise.name}</span>
        <span className="block text-muted-foreground">{a.playerName}{a.dueDate ? ` · avant le ${frDay(a.dueDate, { day: 'numeric', month: 'long' })}` : ''}{a.overdue ? ' · en retard' : ''}</span>
        {a.playerFeedback && <span className="block text-muted-foreground">Retour du joueur : « {a.playerFeedback} »</span>}
      </span>
      {a.status === 'DONE' && a.completedAt && <Badge variant="secondary">Réalisé le {new Date(a.completedAt).toLocaleDateString('fr-FR')}</Badge>}
      <Button size="icon" variant="ghost" className="text-destructive" aria-label={`Retirer l'assignation de ${a.playerName}`} onClick={() => void trainingApi.unassign(a.id).then(reload)}><Trash2 /></Button>
    </li>
  );
  return (
    <div className="grid gap-4">
      <section className="grid gap-2"><SectionTitle>À réaliser ({todo.length})</SectionTitle><ul className="grid gap-2">{todo.map(row)}</ul></section>
      <section className="grid gap-2"><SectionTitle>Réalisés ({done.length})</SectionTitle><ul className="grid gap-2">{done.map(row)}</ul></section>
      {list.length === 0 && <p className="text-sm text-muted-foreground">Aucun exercice assigné. Assignez-en depuis la bibliothèque.</p>}
    </div>
  );
}

// ---------------------------------------------------------------- Vue joueur : mes exercices (F-ENT-04)

function MyExercises({ teamId, profile }: { teamId: string; profile: SportProfile | null }) {
  const [list, setList] = useState<AssignmentView[] | null>(null);
  const [feedback, setFeedback] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(() => { void trainingApi.assignments(teamId).then(setList).catch((e) => setError(describeError(e))); }, [teamId]);
  useEffect(reload, [reload]);
  const mark = async (a: AssignmentView, done: boolean) => {
    try {
      await trainingApi.setStatus(a.id, done, feedback[a.id] ?? a.playerFeedback ?? undefined);
      reload();
    } catch (e) {
      setError(describeError(e));
    }
  };
  if (!list) return <Card className="grid h-40 place-items-center"><Loader2 className="animate-spin text-muted-foreground" aria-label="Chargement" /></Card>;
  return (
    <div className="grid gap-3">
      {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
      {list.length === 0 && <p className="text-sm text-muted-foreground">Aucun exercice assigné pour l'instant.</p>}
      {list.map((a) => {
        const e = a.exercise;
        const done = a.status === 'DONE';
        return (
          <Card key={a.id} data-play-card className={cn('overflow-hidden md:grid md:grid-cols-[18rem_minmax(0,1fr)]', done && 'opacity-80')}>
            <DrillCourt exercise={e} sportCode={profile?.code} className="md:h-full" />
            <div>
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-base">{e.name}</CardTitle>
                {done ? <Badge>Réalisé</Badge> : a.overdue ? <Badge variant="destructive">En retard</Badge> : <Badge variant="secondary">À faire</Badge>}
              </div>
              <CardDescription>
                {a.dueDate ? `À réaliser avant le ${frDay(a.dueDate)}` : 'Sans échéance'} · {e.durationMin} min · {DIFFICULTY[e.difficulty]}
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-2 text-sm">
              {a.note && <p className="rounded-md bg-primary/10 px-3 py-2"><strong>Consigne de l'entraîneur :</strong> {a.note}</p>}
              {e.objective && <p><strong>Objectif :</strong> {e.objective}</p>}
              {e.description && <p>{e.description}</p>}
              {e.instructions && <p><strong>Consignes :</strong> {e.instructions}</p>}
              {e.successCriteria && <p><strong>Réussi si :</strong> {e.successCriteria}</p>}
              <div className="flex flex-wrap gap-1">{skillLabels(profile, e.skills).map((s) => <Badge key={s} variant="secondary">{s}</Badge>)}</div>
              <p className="flex gap-3">
                {e.tacticSystemId && <Link className="text-primary hover:underline" to={`/tactique/${e.tacticSystemId}`}>Voir le schéma</Link>}
                {e.mediaId && <Link className="text-primary hover:underline" to={`/video/${e.mediaId}`}>Voir la vidéo</Link>}
              </p>
              <div className="grid gap-1.5">
                <Label htmlFor={`fb-${a.id}`}>Mon retour (résultat, ressenti)</Label>
                <textarea id={`fb-${a.id}`} maxLength={500} className={textarea} value={feedback[a.id] ?? a.playerFeedback ?? ''}
                  onChange={(ev) => setFeedback((f) => ({ ...f, [a.id]: ev.target.value }))} />
              </div>
              <div>
                {done
                  ? <Button variant="outline" size="sm" onClick={() => void mark(a, false)}>Marquer à refaire</Button>
                  : <Button size="sm" onClick={() => void mark(a, true)}><CheckCircle2 />J'ai réalisé cet exercice</Button>}
              </div>
            </CardContent>
            </div>
          </Card>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- Page

export function TrainingPage() {
  const { team, can } = useCurrentTeam();
  const profile = useSportProfile(team?.sport.code);
  const canWrite = can('SESSIONS_WRITE');
  const staff = can('ROSTER_READ');
  const [params, setParams] = useSearchParams();
  const tab = params.get('onglet') ?? (staff ? 'calendrier' : 'mes-exercices');
  const setTab = (v: string) => setParams((p) => { p.set('onglet', v); return p; });
  const title = useMemo(() => (staff ? 'Entraînements' : 'Mes exercices'), [staff]);

  if (!team) return <PageHeader title={title} description="Aucune équipe sélectionnée." />;
  return (
    <>
      <PageHeader title={title} description={staff ? 'Séances par phases, programmes de la semaine, bibliothèque d\'exercices et auto-entraînement' : 'Exercices d\'auto-entraînement assignés par l\'encadrement et calendrier de l\'équipe'} />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-4">
          {staff ? (
            <>
              <TabsTrigger value="calendrier"><CalendarDays className="size-4" />Calendrier</TabsTrigger>
              <TabsTrigger value="exercices"><Dumbbell className="size-4" />Exercices</TabsTrigger>
              <TabsTrigger value="assignations"><Send className="size-4" />Assignations</TabsTrigger>
            </>
          ) : (
            <>
              <TabsTrigger value="mes-exercices"><Dumbbell className="size-4" />Mes exercices</TabsTrigger>
              <TabsTrigger value="calendrier"><CalendarDays className="size-4" />Calendrier</TabsTrigger>
            </>
          )}
        </TabsList>
        <TabsContent value="calendrier"><CalendarTab teamId={team.id} sportCode={team.sport.code} canWrite={canWrite} /></TabsContent>
        {staff && profile && <TabsContent value="exercices"><ExercisesTab teamId={team.id} sportCode={team.sport.code} profile={profile} canWrite={canWrite} /></TabsContent>}
        {staff && <TabsContent value="assignations"><AssignmentsTab teamId={team.id} /></TabsContent>}
        {!staff && <TabsContent value="mes-exercices"><MyExercises teamId={team.id} profile={profile} /></TabsContent>}
      </Tabs>
    </>
  );
}
