/** Saisie d'une évaluation (F-SUI-01) : une note par compétence, groupées par famille, préremplies avec les notes actuelles. */
import { Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ApiError, describeError } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { cleanScores, progressApi, type EvaluationView, type ProgressReport } from './progressApi';

const today = () => new Date().toISOString().slice(0, 10);

interface Props {
  open: boolean;
  playerId: string;
  report: ProgressReport;
  /** Évaluation à modifier ; sinon nouvelle évaluation */
  editing: EvaluationView | null;
  onClose: () => void;
  onSaved: () => void;
}

export function EvaluationDialog({ open, playerId, report, editing, onClose, onSaved }: Props) {
  const [date, setDate] = useState(today());
  const [notes, setNotes] = useState('');
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const allowed = (code: string) => !report.physicalOnly || report.physicalSkills.includes(code);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editing) {
      setDate(editing.date);
      setNotes(editing.notes ?? '');
      setDraft(Object.fromEntries(Object.entries(editing.scores).map(([k, v]) => [k, String(v)])));
    } else {
      setDate(today());
      setNotes('');
      // préremplissage avec les notes actuelles : on ne modifie que ce qui a changé
      setDraft(Object.fromEntries(report.categories.flatMap((c) => c.skills).filter((s) => allowed(s.code) && s.current != null).map((s) => [s.code, String(s.current)])));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing]);

  const scores = cleanScores(draft, report.rating);
  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const input = { date, notes, scores, ...(editing ? { version: editing.version } : {}) };
      if (editing) await progressApi.updateEvaluation(editing.id, input);
      else await progressApi.createEvaluation(playerId, input);
      onSaved();
    } catch (e) {
      setError(e instanceof ApiError && e.code === 'STALE_VERSION' ? 'Cette évaluation a été modifiée ailleurs : rechargez la page.' : describeError(e));
    } finally {
      setSaving(false);
    }
  };

  const { min, max } = report.rating;
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] max-w-3xl overflow-y-auto">
        <DialogTitle>{editing ? 'Modifier l\'évaluation' : 'Nouvelle évaluation'}</DialogTitle>
        <DialogDescription>
          Notes de {min} à {max}. Laissez vide une compétence non évaluée.
          {report.physicalOnly && ' En tant que préparateur physique, vous notez les compétences physiques.'}
        </DialogDescription>
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
            <div className="grid gap-1.5"><Label htmlFor="ev-date">Date</Label><Input id="ev-date" type="date" required max={today()} value={date} onChange={(e) => setDate(e.target.value)} /></div>
            <div className="grid gap-1.5"><Label htmlFor="ev-notes">Commentaire</Label><Input id="ev-notes" maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {report.categories.map((c) => {
              const skills = c.skills.filter((s) => allowed(s.code));
              if (skills.length === 0) return null;
              return (
                <fieldset key={c.code} className="grid gap-1.5 rounded-lg border p-3">
                  <legend className="px-1 text-sm font-semibold">{c.label}</legend>
                  {skills.map((s) => {
                    const v = draft[s.code] ?? '';
                    const n = Number(v);
                    const low = v !== '' && n < report.rating.threshold;
                    return (
                      <label key={s.code} className="grid grid-cols-[1fr_4.5rem] items-center gap-2 text-sm">
                        <span className="truncate">{s.label}{s.current != null && <span className="ml-1 text-xs text-muted-foreground">(actuel {s.current})</span>}</span>
                        <Input type="number" min={min} max={max} step={1} aria-label={s.label} value={v}
                          className={cn('h-8 text-right tabular-nums', low && 'border-warning')}
                          onChange={(e) => setDraft((d) => ({ ...d, [s.code]: e.target.value }))} />
                      </label>
                    );
                  })}
                </fieldset>
              );
            })}
          </div>
          {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          <div className="flex items-center justify-end gap-2">
            <span className="mr-auto text-xs text-muted-foreground">{Object.keys(scores).length} compétence(s) notée(s)</span>
            <Button type="button" variant="outline" onClick={onClose}>Annuler</Button>
            <Button type="submit" disabled={saving || Object.keys(scores).length === 0}>{saving && <Loader2 className="animate-spin" />}Enregistrer</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
