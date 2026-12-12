/**
 * Entraînements (F-ENT-01 à 04). Encadrement : calendrier et programmes hebdomadaires, bibliothèque d'exercices,
 * assignations. Joueur : « Mes exercices » (auto-entraînement et suivi de réalisation) et calendrier de l'équipe.
 */
import { CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Circle, Clock, Dumbbell, Loader2, Pencil, Plus, Search, Send, Trash2, Users } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { describeError } from '@/api/client';
import { useCurrentTeam } from '@/auth/session';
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
import { ExerciseDialog } from './training/ExerciseDialog';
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

function CalendarTab({ teamId, canWrite }: { teamId: string; canWrite: boolean }) {
  const [params, setParams] = useSearchParams();
  const monday = mondayOf(params.get('semaine') ? parseIso(params.get('semaine') as string) : new Date());
  const from = iso(monday);
  const to = iso(addDays(monday, 6));
  const [sessions, setSessions] = useState<SessionView[] | null>(null);
  const [programs, setPrograms] = useState<ProgramView[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [programDialog, setProgramDialog] = useState<ProgramView | 'new' | null>(null);
  const navigate = useNavigate();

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

      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <CalendarDays className="size-5 text-primary" aria-hidden="true" />
          {program ? (
            <div className="min-w-0 flex-1">
              <p className="font-semibold">Programme : {program.name}</p>
              {program.goals && <p className="text-sm text-muted-foreground">{program.goals}</p>}
              <p className="text-sm text-muted-foreground">{program.sessionCount} séance{program.sessionCount > 1 ? 's' : ''} · {minutes(program.totalMinutes)} d'entraînement dans la semaine</p>
            </div>
          ) : (
            <p className="flex-1 text-sm text-muted-foreground">Aucun programme pour cette semaine.</p>
          )}
          {canWrite && (
            <Button variant="outline" size="sm" onClick={() => setProgramDialog(program ?? 'new')}>{program ? <><Pencil />Modifier</> : <><Plus />Programme de la semaine</>}</Button>
          )}
        </CardContent>
      </Card>

      {sessions === null ? (
        <Card className="grid h-40 place-items-center"><Loader2 className="animate-spin text-muted-foreground" aria-label="Chargement" /></Card>
      ) : (
        <ol className="grid gap-2 md:grid-cols-7">
          {days.map((d) => {
            const list = sessions.filter((s) => s.date === d);
            return (
              <li key={d} className={cn('min-h-28 rounded-lg border p-2', d === today && 'border-primary')}>
                <p className={cn('mb-2 text-xs font-medium capitalize', d === today ? 'text-primary' : 'text-muted-foreground')}>{frDay(d, { weekday: 'short', day: 'numeric' })}</p>
                <ul className="grid gap-1.5">
                  {list.map((s) => (
                    <li key={s.id}>
                      <Link to={`/entrainements/seance/${s.id}`} className="block rounded-md bg-primary/10 p-2 text-xs outline-none hover:bg-primary/20 focus-visible:ring-2 focus-visible:ring-ring">
                        <span className="block font-semibold">{s.title}</span>
                        <span className="block text-muted-foreground">{frTime(s.startTime)}{s.startTime ? ' · ' : ''}{minutes(s.totalMinutes)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
                {canWrite && list.length === 0 && (
                  <Link to={`/entrainements/seance/nouvelle?date=${d}`} className="mt-1 hidden text-xs text-muted-foreground hover:text-primary md:block">+ séance</Link>
                )}
              </li>
            );
          })}
        </ol>
      )}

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

function ExercisesTab({ teamId, profile, canWrite }: { teamId: string; profile: SportProfile; canWrite: boolean }) {
  const [list, setList] = useState<ExerciseView[] | null>(null);
  const [query, setQuery] = useState('');
  const [skill, setSkill] = useState('');
  const [editing, setEditing] = useState<ExerciseView | 'new' | null>(null);
  const [assigning, setAssigning] = useState<ExerciseView | null>(null);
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
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((e) => (
            <li key={e.id}>
              <Card className="h-full">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">{e.name}</CardTitle>
                  {e.objective && <CardDescription>{e.objective}</CardDescription>}
                </CardHeader>
                <CardContent className="grid gap-2 text-sm">
                  <p className="flex flex-wrap gap-x-3 gap-y-1 text-muted-foreground">
                    <span className="flex items-center gap-1"><Clock className="size-3.5" />{e.durationMin} min</span>
                    {(e.playersMin || e.playersMax) && <span className="flex items-center gap-1"><Users className="size-3.5" />{e.playersMin ?? '?'}–{e.playersMax ?? '?'} joueurs</span>}
                    <span>{DIFFICULTY[e.difficulty]}</span>
                    {e.tacticSystemId && <Link className="text-primary hover:underline" to={`/tactique/${e.tacticSystemId}`}>Schéma</Link>}
                    {e.mediaId && <Link className="text-primary hover:underline" to={`/video/${e.mediaId}`}>Vidéo</Link>}
                  </p>
                  <div className="flex flex-wrap gap-1">{skillLabels(profile, e.skills).map((s) => <Badge key={s} variant="secondary">{s}</Badge>)}</div>
                  {canWrite && (
                    <div className="mt-1 flex gap-1">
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
  const reload = useCallback(() => { void trainingApi.assignments(teamId).then(setList); }, [teamId]);
  useEffect(reload, [reload]);
  if (!list) return <Card className="grid h-40 place-items-center"><Loader2 className="animate-spin text-muted-foreground" aria-label="Chargement" /></Card>;
  const todo = list.filter((a) => a.status === 'ASSIGNED');
  const done = list.filter((a) => a.status === 'DONE');
  const row = (a: AssignmentView) => (
    <li key={a.id} className="flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm">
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
      <section className="grid gap-2"><h2 className="font-semibold">À réaliser ({todo.length})</h2><ul className="grid gap-2">{todo.map(row)}</ul></section>
      <section className="grid gap-2"><h2 className="font-semibold">Réalisés ({done.length})</h2><ul className="grid gap-2">{done.map(row)}</ul></section>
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
          <Card key={a.id} className={cn(done && 'opacity-80')}>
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
        <TabsContent value="calendrier"><CalendarTab teamId={team.id} canWrite={canWrite} /></TabsContent>
        {staff && profile && <TabsContent value="exercices"><ExercisesTab teamId={team.id} profile={profile} canWrite={canWrite} /></TabsContent>}
        {staff && <TabsContent value="assignations"><AssignmentsTab teamId={team.id} /></TabsContent>}
        {!staff && <TabsContent value="mes-exercices"><MyExercises teamId={team.id} profile={profile} /></TabsContent>}
      </Tabs>
    </>
  );
}
