/**
 * Séance d'entraînement (F-ENT-01) : blocs rangés par phase du profil de sport, exercices de la bibliothèque ou
 * blocs libres, durées. La durée totale et la durée par phase font foi telles que calculées par le serveur (F-ENT-03).
 */
import { ArrowDown, ArrowLeft, ArrowUp, Copy, Loader2, Plus, Save, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { ApiError, describeError } from '@/api/client';
import { useCurrentTeam } from '@/auth/session';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useSportProfile } from '@/sport/useSportProfile';
import { formError } from '../roster/PlayerFormDialog';
import { frDay, iso, minutes, mondayOf, parseIso, trainingApi, type BlockInput, type ExerciseView, type ProgramView, type SessionInput, type SessionView } from './trainingApi';
import { DrillCourt } from './DrillCourt';
import { SessionProfile } from './SessionProfile';
import { KIND_STYLE, LOAD_LABEL, loadLevel, phaseMeta, sessionGaps, sessionLoad } from './sessionPlan';

const textarea = 'min-h-14 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ring';
const select = 'flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring';

type Draft = Omit<SessionInput, 'blocks'> & { blocks: (BlockInput & { key: string })[] };
let keySeq = 0;
const k = () => `b${keySeq++}`;

const fromView = (v: SessionView): Draft => ({
  date: v.date, startTime: v.startTime?.slice(0, 5) ?? '', title: v.title, place: v.place ?? '', notes: v.notes ?? '', programId: v.programId,
  version: v.version, blocks: v.blocks.map((b) => ({ ...b, key: k() })),
});

export function SessionEditorPage() {
  const { sessionId = 'nouvelle' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { team, can } = useCurrentTeam();
  const profile = useSportProfile(team?.sport.code);
  const isNew = sessionId === 'nouvelle';

  const [view, setView] = useState<SessionView | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [exercises, setExercises] = useState<ExerciseView[]>([]);
  const [programs, setPrograms] = useState<ProgramView[]>([]);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const [duplicating, setDuplicating] = useState(false);
  const editable = can('SESSIONS_WRITE') && (isNew || (view?.editable ?? false));

  useEffect(() => {
    if (!team) return;
    void trainingApi.exercises(team.id).then(setExercises).catch(() => setExercises([]));
    void trainingApi.programs(team.id).then(setPrograms).catch(() => setPrograms([]));
    if (isNew) {
      setView(null);
      setDraft({ date: params.get('date') ?? iso(new Date()), startTime: '18:30', title: '', place: '', notes: '', programId: null, blocks: [] });
      return;
    }
    trainingApi.session(sessionId).then((v) => { setView(v); setDraft(fromView(v)); }).catch((e) => setMessage({ error: true, text: describeError(e) }));
  }, [team, sessionId, isNew, params]);

  const weekPrograms = useMemo(() => (draft ? programs.filter((p) => p.weekStart === iso(mondayOf(parseIso(draft.date)))) : []), [programs, draft]);
  if (!team || !profile || !draft) {
    return message ? <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{message.text}</p>
      : <Card className="grid h-64 place-items-center"><Loader2 className="animate-spin text-muted-foreground" aria-label="Chargement" /></Card>;
  }

  const set = <K extends keyof Draft>(key: K, v: Draft[K]) => setDraft((d) => (d ? { ...d, [key]: v } : d));
  const setBlock = (key: string, patch: Partial<BlockInput>) => setDraft((d) => (d ? { ...d, blocks: d.blocks.map((b) => (b.key === key ? { ...b, ...patch } : b)) } : d));
  const move = (key: string, dir: -1 | 1) => setDraft((d) => {
    if (!d) return d;
    const i = d.blocks.findIndex((b) => b.key === key);
    const phase = d.blocks[i]?.phaseCode;
    let j = i + dir;
    while (j >= 0 && j < d.blocks.length && d.blocks[j]?.phaseCode !== phase) j += dir;
    if (j < 0 || j >= d.blocks.length) return d;
    const blocks = d.blocks.slice();
    [blocks[i], blocks[j]] = [blocks[j]!, blocks[i]!];
    return { ...d, blocks };
  });
  const exerciseName = (id: string | null | undefined) => exercises.find((e) => e.id === id)?.name ?? view?.blocks.find((b) => b.exerciseId === id)?.exerciseName ?? 'Exercice';
  // Aperçu pendant la saisie ; la valeur enregistrée est celle calculée par le serveur
  const preview = draft.blocks.reduce((s, b) => s + (Number(b.durationMin) || 0), 0);
  const dirty = !view || JSON.stringify(fromViewComparable(view)) !== JSON.stringify(comparable(draft));

  const save = async () => {
    if (!draft.title.trim()) {
      setMessage({ error: true, text: 'Donnez un titre à la séance.' });
      return;
    }
    setSaving(true);
    setMessage(null);
    const body: SessionInput = {
      date: draft.date, title: draft.title, startTime: draft.startTime || null, place: draft.place, notes: draft.notes, programId: draft.programId || null,
      blocks: draft.blocks.map(({ key: _key, ...b }) => ({ ...b, durationMin: Number(b.durationMin) })),
      ...(view ? { version: view.version } : {}),
    };
    try {
      const saved = view ? await trainingApi.updateSession(view.id, body) : await trainingApi.createSession(team.id, body);
      setView(saved);
      setDraft(fromView(saved));
      setMessage({ error: false, text: `Séance enregistrée : ${minutes(saved.totalMinutes)} au total.` });
      if (isNew) navigate(`/entrainements/seance/${saved.id}`, { replace: true });
    } catch (e) {
      setMessage({ error: true, text: e instanceof ApiError && e.code === 'STALE_VERSION' ? 'Séance modifiée ailleurs entre-temps : rechargez la page.' : formError(e) });
    } finally {
      setSaving(false);
    }
  };

  const phasePlan = profile.sessionPhases.map((p) => ({ phaseCode: p.code, label: p.label, minutes: draft.blocks.filter((b) => b.phaseCode === p.code).reduce((s, b) => s + (Number(b.durationMin) || 0), 0) }));

  return (
    <>
      <PageHeader
        title={isNew ? 'Nouvelle séance' : draft.title || 'Séance'}
        description={<>{frDay(draft.date)}{draft.startTime ? ` · ${draft.startTime.replace(':', ' h ')}` : ''}{draft.place ? ` · ${draft.place}` : ''}
          {!editable && <Badge variant="secondary" className="ml-2">Consultation</Badge>}</>}
        actions={<Button asChild variant="ghost" size="sm"><Link to={`/entrainements?semaine=${iso(mondayOf(parseIso(draft.date)))}`}><ArrowLeft />Calendrier</Link></Button>}
      />

      <section data-theme="dark" aria-label="Profil de la séance" className="mb-4 grid gap-4 rounded-xl bg-[#071226] p-5 text-white sm:grid-cols-[auto_minmax(0,1fr)] sm:items-end">
        <div className="min-w-52">
          <p className="text-xs font-bold uppercase tracking-widest text-white/75">Profil de la séance</p>
          <p className="text-3xl font-black">{minutes(phasePlan.reduce((s, p) => s + p.minutes, 0))}</p>
          <p className="text-sm text-white/85">{LOAD_LABEL[loadLevel(sessionLoad(phasePlan))]}</p>
          {sessionGaps(phasePlan).map((g) => <p key={g} className="text-sm text-[#ffb3bd]">{g}</p>)}
        </div>
        <SessionProfile phases={phasePlan} labels className="h-24" />
      </section>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid content-start gap-3">
          {profile.sessionPhases.map((phase, pi) => {
            const blocks = draft.blocks.filter((b) => b.phaseCode === phase.code);
            const total = blocks.reduce((s, b) => s + (Number(b.durationMin) || 0), 0);
            if (!editable && blocks.length === 0) return null;
            return (
              <Card key={phase.code}>
                <CardHeader className="flex flex-row items-center gap-3 space-y-0 py-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold text-white" style={{ background: KIND_STYLE[phaseMeta(phase.code).kind].color }}>{pi + 1}</span>
                  <CardTitle className="flex-1 text-base">{phase.label}</CardTitle>
                  {total > 0 && <span className="font-mono text-sm tabular-nums text-muted-foreground">{minutes(total)}</span>}
                  {editable && <Button size="sm" variant="outline" onClick={() => setAdding(phase.code)}><Plus />Ajouter</Button>}
                </CardHeader>
                {blocks.length > 0 && (
                  <CardContent className="grid gap-2 pt-0">
                    {blocks.map((b) => (
                      <div key={b.key} data-play-card className="grid gap-3 rounded-md border p-2 sm:grid-cols-[8rem_minmax(0,1fr)_6rem_auto] sm:items-start">
                        <DrillCourt exercise={exercises.find((x) => x.id === b.exerciseId) ?? { skills: b.phaseCode === 'game_situations' ? ['passing'] : [] }} sportCode={team.sport.code} className="rounded max-sm:hidden" />
                        <div className="grid gap-1">
                          {b.exerciseId ? (
                            <p className="font-medium">{exerciseName(b.exerciseId)}</p>
                          ) : editable ? (
                            <Input aria-label="Titre du bloc" maxLength={120} value={b.title ?? ''} onChange={(e) => setBlock(b.key, { title: e.target.value })} />
                          ) : <p className="font-medium">{b.title}</p>}
                          {editable ? (
                            <Input aria-label="Notes du bloc" placeholder="Notes (facultatif)" maxLength={500} value={b.notes ?? ''} onChange={(e) => setBlock(b.key, { notes: e.target.value })} />
                          ) : b.notes && <p className="text-sm text-muted-foreground">{b.notes}</p>}
                        </div>
                        {editable ? (
                          <label className="flex items-center gap-1 text-sm">
                            <Input type="number" min={1} max={240} aria-label="Durée en minutes" value={b.durationMin} onChange={(e) => setBlock(b.key, { durationMin: Number(e.target.value) })} />
                            min
                          </label>
                        ) : <span className="font-mono text-sm tabular-nums">{b.durationMin} min</span>}
                        {editable && (
                          <div className="flex">
                            <Button size="icon" variant="ghost" aria-label="Monter" onClick={() => move(b.key, -1)}><ArrowUp /></Button>
                            <Button size="icon" variant="ghost" aria-label="Descendre" onClick={() => move(b.key, 1)}><ArrowDown /></Button>
                            <Button size="icon" variant="ghost" className="text-destructive" aria-label="Retirer le bloc"
                              onClick={() => set('blocks', draft.blocks.filter((x) => x.key !== b.key))}><Trash2 /></Button>
                          </div>
                        )}
                      </div>
                    ))}
                  </CardContent>
                )}
              </Card>
            );
          })}
        </div>

        <Card className="h-fit xl:sticky xl:top-4">
          <CardContent className="grid gap-3 p-4">
            <div className="rounded-md bg-primary/10 p-3">
              <p className="text-sm text-muted-foreground">Durée totale</p>
              <p className="text-2xl font-bold tabular-nums">{minutes(view && !dirty ? view.totalMinutes : preview)}</p>
              <p className="text-xs text-muted-foreground">{view && !dirty ? 'Calculée par le serveur' : 'Aperçu : recalculée par le serveur à l\'enregistrement'}</p>
            </div>
            <div className="grid gap-1.5"><Label htmlFor="se-title">Titre *</Label><Input id="se-title" maxLength={120} disabled={!editable} value={draft.title} onChange={(e) => set('title', e.target.value)} /></div>
            <div className="grid grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] gap-2">
              <div className="grid gap-1.5"><Label htmlFor="se-date">Date *</Label><Input id="se-date" type="date" disabled={!editable} value={draft.date} onChange={(e) => set('date', e.target.value)} /></div>
              <div className="grid gap-1.5"><Label htmlFor="se-time">Heure</Label><Input id="se-time" type="time" disabled={!editable} value={draft.startTime ?? ''} onChange={(e) => set('startTime', e.target.value)} /></div>
            </div>
            <div className="grid gap-1.5"><Label htmlFor="se-place">Lieu</Label><Input id="se-place" maxLength={120} disabled={!editable} value={draft.place ?? ''} onChange={(e) => set('place', e.target.value)} /></div>
            <div className="grid gap-1.5">
              <Label htmlFor="se-program">Programme de la semaine</Label>
              <select id="se-program" className={select} disabled={!editable} value={draft.programId ?? ''} onChange={(e) => set('programId', e.target.value || null)}>
                <option value="">Aucun</option>
                {weekPrograms.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div className="grid gap-1.5"><Label htmlFor="se-notes">Notes</Label><textarea id="se-notes" maxLength={1000} disabled={!editable} className={textarea} value={draft.notes ?? ''} onChange={(e) => set('notes', e.target.value)} /></div>
            {message && <p role={message.error ? 'alert' : 'status'} className={message.error ? 'rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive' : 'rounded-md bg-muted px-3 py-2 text-sm'}>{message.text}</p>}
            {editable && (
              <div className="flex flex-wrap gap-2">
                <Button disabled={saving || !dirty} onClick={() => void save()}>{saving ? <Loader2 className="animate-spin" /> : <Save />}Enregistrer</Button>
                {view && <Button variant="outline" onClick={() => setDuplicating(true)}><Copy />Dupliquer</Button>}
                {view && <Button variant="ghost" className="text-destructive" onClick={() => void trainingApi.deleteSession(view.id).then(() => navigate(`/entrainements?semaine=${iso(mondayOf(parseIso(view.date)))}`))}><Trash2 />Supprimer</Button>}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {adding && (
        <AddBlockDialog phaseLabel={profile.sessionPhases.find((p) => p.code === adding)?.label ?? adding} exercises={exercises}
          onClose={() => setAdding(null)}
          onAdd={(b) => { set('blocks', [...draft.blocks, { ...b, phaseCode: adding, key: k() }]); setAdding(null); }} />
      )}
      {duplicating && view && (
        <Dialog open onOpenChange={(o) => !o && setDuplicating(false)}>
          <DialogContent className="max-w-sm">
            <DialogTitle>Dupliquer la séance</DialogTitle>
            <DialogDescription>Mêmes blocs et mêmes durées, à une autre date.</DialogDescription>
            <form className="grid gap-3" onSubmit={(e) => {
              e.preventDefault();
              const date = String(new FormData(e.currentTarget).get('date'));
              void trainingApi.duplicateSession(view.id, date).then((c) => { setDuplicating(false); navigate(`/entrainements/seance/${c.id}`); })
                .catch((err) => setMessage({ error: true, text: describeError(err) }));
            }}>
              <Input name="date" type="date" aria-label="Date" defaultValue={iso(new Date(parseIso(view.date).getTime() + 7 * 86400000))} />
              <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setDuplicating(false)}>Annuler</Button><Button type="submit">Dupliquer</Button></div>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

function AddBlockDialog({ phaseLabel, exercises, onClose, onAdd }: { phaseLabel: string; exercises: ExerciseView[]; onClose: () => void; onAdd: (b: Omit<BlockInput, 'phaseCode'>) => void }) {
  const [query, setQuery] = useState('');
  const [title, setTitle] = useState('');
  const [duration, setDuration] = useState(15);
  const shown = exercises.filter((e) => e.name.toLowerCase().includes(query.toLowerCase()));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto">
        <DialogTitle>Ajouter à « {phaseLabel} »</DialogTitle>
        <DialogDescription>Un exercice de la bibliothèque (sa durée est reprise), ou un bloc libre.</DialogDescription>
        <Input placeholder="Rechercher un exercice" aria-label="Rechercher un exercice" value={query} onChange={(e) => setQuery(e.target.value)} />
        <ul className="grid max-h-64 gap-1 overflow-y-auto">
          {shown.map((e) => (
            <li key={e.id}>
              <button type="button" className="flex w-full items-center justify-between rounded-md border px-3 py-2 text-left text-sm hover:bg-muted"
                onClick={() => onAdd({ exerciseId: e.id, durationMin: e.durationMin })}>
                <span>{e.name}</span><span className="text-muted-foreground">{e.durationMin} min</span>
              </button>
            </li>
          ))}
          {shown.length === 0 && <li className="text-sm text-muted-foreground">Aucun exercice.</li>}
        </ul>
        <form className="grid gap-2 border-t pt-3" onSubmit={(e) => { e.preventDefault(); if (title.trim()) onAdd({ title: title.trim(), durationMin: duration }); }}>
          <span className="text-sm font-medium">Bloc libre</span>
          <div className="flex gap-2">
            <Input aria-label="Titre du bloc libre" placeholder="Ex. : match 5 contre 5" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
            <Input aria-label="Durée en minutes" type="number" min={1} max={240} className="w-24" value={duration} onChange={(e) => setDuration(Number(e.target.value))} />
            <Button type="submit" variant="outline" disabled={!title.trim()}>Ajouter</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function comparable(d: Draft) {
  return { ...d, version: undefined, startTime: d.startTime || '', blocks: d.blocks.map(({ key: _k, ...b }) => ({ phaseCode: b.phaseCode, exerciseId: b.exerciseId ?? null, title: b.title || null, durationMin: Number(b.durationMin), notes: b.notes || null })) };
}

function fromViewComparable(v: SessionView) {
  return comparable(fromView(v));
}
