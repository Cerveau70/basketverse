/** Fiche d'exercice (F-ENT-02) : création et modification. Codes de compétences et de matériel issus du profil. */
import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import type { SportProfile } from '@/sport/useSportProfile';
import { formError } from '../roster/PlayerFormDialog';
import { tacticsApi, type TacticSummary } from '../tactics/tacticsApi';
import { videoApi, type VideoView } from '../video/videoApi';
import { DIFFICULTY, trainingApi, type ExerciseInput, type ExerciseView } from './trainingApi';

const textarea = 'min-h-16 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ring';
const select = 'flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring';

const empty: ExerciseInput = { name: '', durationMin: 15, difficulty: 2, skills: [], equipment: [] };

function Chips({ options, value, onChange, label }: { options: { code: string; label: string }[]; value: string[]; onChange: (v: string[]) => void; label: string }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
      {options.map((o) => {
        const on = value.includes(o.code);
        return (
          <button key={o.code} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== o.code) : [...value, o.code])}
            className={cn('rounded-full border px-2.5 py-1 text-xs transition-colors', on ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted')}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function ExerciseDialog({ open, onOpenChange, teamId, profile, exercise, onSaved }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  teamId: string;
  profile: SportProfile;
  exercise: ExerciseView | null;
  onSaved: (e: ExerciseView) => void;
}) {
  const [form, setForm] = useState<ExerciseInput>(empty);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [systems, setSystems] = useState<TacticSummary[]>([]);
  const [videos, setVideos] = useState<VideoView[]>([]);

  useEffect(() => {
    if (!open) return;
    setForm(exercise ? { ...exercise } : empty);
    setError(null);
    void tacticsApi.list(teamId).then(setSystems).catch(() => setSystems([]));
    void videoApi.list(teamId).then(setVideos).catch(() => setVideos([]));
  }, [open, exercise, teamId]);

  const set = <K extends keyof ExerciseInput>(k: K, v: ExerciseInput[K]) => setForm((f) => ({ ...f, [k]: v }));
  const num = (v: string) => (v === '' ? null : Number(v));
  const skillOptions = profile.skillCategories.flatMap((c) => c.skills);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setError('Le nom est obligatoire.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const saved = exercise ? await trainingApi.updateExercise(exercise.id, form) : await trainingApi.createExercise(teamId, form);
      onSaved(saved);
      onOpenChange(false);
    } catch (err) {
      setError(formError(err));
    } finally {
      setSaving(false);
    }
  };

  const area = (k: 'description' | 'objective' | 'instructions' | 'successCriteria', label: string, max: number) => (
    <div className="grid gap-1.5">
      <Label htmlFor={`ex-${k}`}>{label}</Label>
      <textarea id={`ex-${k}`} maxLength={max} className={textarea} value={form[k] ?? ''} onChange={(e) => set(k, e.target.value)} />
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogTitle>{exercise ? 'Modifier l\'exercice' : 'Nouvel exercice'}</DialogTitle>
        <DialogDescription>Bibliothèque de l'équipe : l'exercice pourra être placé dans les séances et assigné aux joueurs.</DialogDescription>
        <form onSubmit={(e) => void submit(e)} className="grid gap-4" noValidate>
          <div className="grid gap-1.5">
            <Label htmlFor="ex-name">Nom *</Label>
            <Input id="ex-name" maxLength={120} value={form.name} onChange={(e) => set('name', e.target.value)} />
          </div>
          {area('objective', 'Objectif pédagogique', 1000)}
          {area('description', 'Description', 2000)}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="grid gap-1.5">
              <Label htmlFor="ex-dur">Durée (min) *</Label>
              <Input id="ex-dur" type="number" min={1} max={240} value={form.durationMin} onChange={(e) => set('durationMin', Number(e.target.value))} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ex-pmin">Joueurs min.</Label>
              <Input id="ex-pmin" type="number" min={1} max={60} value={form.playersMin ?? ''} onChange={(e) => set('playersMin', num(e.target.value))} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ex-pmax">Joueurs max.</Label>
              <Input id="ex-pmax" type="number" min={1} max={60} value={form.playersMax ?? ''} onChange={(e) => set('playersMax', num(e.target.value))} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ex-diff">Difficulté *</Label>
              <select id="ex-diff" className={select} value={form.difficulty} onChange={(e) => set('difficulty', Number(e.target.value))}>
                {[1, 2, 3, 4, 5].map((d) => <option key={d} value={d}>{d} · {DIFFICULTY[d]}</option>)}
              </select>
            </div>
          </div>
          {area('instructions', 'Consignes', 2000)}
          {area('successCriteria', 'Critères de réussite', 1000)}
          <div className="grid gap-1.5">
            <span className="text-sm font-medium">Compétences travaillées</span>
            <Chips label="Compétences" options={skillOptions} value={form.skills} onChange={(v) => set('skills', v)} />
          </div>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium">Matériel</span>
            <Chips label="Matériel" options={profile.equipment} value={form.equipment} onChange={(v) => set('equipment', v)} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="ex-tactic">Schéma (tableau tactique)</Label>
              <select id="ex-tactic" className={select} value={form.tacticSystemId ?? ''} onChange={(e) => set('tacticSystemId', e.target.value || null)}>
                <option value="">Aucun</option>
                {systems.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ex-media">Vidéo associée</Label>
              <select id="ex-media" className={select} value={form.mediaId ?? ''} onChange={(e) => set('mediaId', e.target.value || null)}>
                <option value="">Aucune</option>
                {videos.map((v) => <option key={v.id} value={v.id}>{v.title}</option>)}
              </select>
            </div>
          </div>
          {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Annuler</Button>
            <Button type="submit" disabled={saving}>Enregistrer</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
