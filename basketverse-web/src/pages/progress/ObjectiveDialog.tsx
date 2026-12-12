/** Objectif personnalisé (F-SUI-04) : titre, compétence et note cible facultatives, échéance. */
import { Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { describeError } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { progressApi, type ObjectiveView, type ProgressReport } from './progressApi';

const select = 'flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm';

export function ObjectiveDialog({ open, playerId, report, editing, preset, onClose, onSaved }: {
  open: boolean; playerId: string; report: ProgressReport; editing: ObjectiveView | null; preset?: { skill: string; title: string } | null;
  onClose: () => void; onSaved: () => void;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [skill, setSkill] = useState('');
  const [target, setTarget] = useState('');
  const [due, setDue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setTitle(editing?.title ?? preset?.title ?? '');
    setDescription(editing?.description ?? '');
    setSkill(editing?.skillCode ?? preset?.skill ?? '');
    setTarget(editing?.targetValue != null ? String(editing.targetValue) : preset ? String(report.rating.threshold + 1) : '');
    setDue(editing?.dueDate ?? '');
  }, [open, editing, preset, report.rating.threshold]);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const input = { title, description, skillCode: skill || null, targetValue: target ? Number(target) : null, dueDate: due || null };
      if (editing) await progressApi.updateObjective(editing.id, { ...input, status: editing.status, version: editing.version });
      else await progressApi.createObjective(playerId, input);
      onSaved();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogTitle>{editing ? 'Modifier l\'objectif' : 'Nouvel objectif'}</DialogTitle>
        <DialogDescription>Un objectif lié à une compétence se suit automatiquement avec les évaluations.</DialogDescription>
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <div className="grid gap-1.5"><Label htmlFor="ob-title">Objectif</Label><Input id="ob-title" required maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <div className="grid gap-1.5"><Label htmlFor="ob-desc">Moyens, consignes</Label><Input id="ob-desc" maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} /></div>
          <div className="grid grid-cols-[1fr_6rem] gap-2">
            <div className="grid gap-1.5">
              <Label htmlFor="ob-skill">Compétence</Label>
              <select id="ob-skill" className={select} value={skill} onChange={(e) => { setSkill(e.target.value); if (!e.target.value) setTarget(''); }}>
                <option value="">Aucune</option>
                {report.categories.map((c) => (
                  <optgroup key={c.code} label={c.label}>{c.skills.map((s) => <option key={s.code} value={s.code}>{s.label}{s.current != null ? ` (${s.current})` : ''}</option>)}</optgroup>
                ))}
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ob-target">Note cible</Label>
              <Input id="ob-target" type="number" disabled={!skill} min={report.rating.min} max={report.rating.max} value={target} onChange={(e) => setTarget(e.target.value)} />
            </div>
          </div>
          <div className="grid gap-1.5"><Label htmlFor="ob-due">Échéance</Label><Input id="ob-due" type="date" value={due} onChange={(e) => setDue(e.target.value)} /></div>
          {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>Annuler</Button>
            <Button type="submit" disabled={saving}>{saving && <Loader2 className="animate-spin" />}Enregistrer</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
