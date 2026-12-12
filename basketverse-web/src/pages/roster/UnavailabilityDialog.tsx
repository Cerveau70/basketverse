/** Déclaration ou modification d'une absence / indisponibilité (F-EFF-04). */
import { LoaderCircle } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { UnavailabilityInput, UnavailabilityReason, UnavailabilityView } from '@/api/types';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formError } from './PlayerFormDialog';
import { REASON_LABELS, rosterApi } from './rosterApi';

const today = () => new Date().toLocaleDateString('sv-SE'); // AAAA-MM-JJ, fuseau local

export function UnavailabilityDialog({ open, onOpenChange, playerId, playerName, current, onSaved }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  playerId: string;
  playerName: string;
  current?: UnavailabilityView | undefined;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<UnavailabilityInput>({ reason: 'INJURY', startDate: today() });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setForm(current
      ? { reason: current.reason, note: current.note ?? null, startDate: current.startDate, endDate: current.endDate ?? null, expectedReturn: current.expectedReturn ?? null }
      : { reason: 'INJURY', startDate: today() });
    setError(null);
  }, [open, current]);

  const set = <K extends keyof UnavailabilityInput>(k: K, v: UnavailabilityInput[K]) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      if (current) await rosterApi.updateUnavailability(current.id, form);
      else await rosterApi.addUnavailability(playerId, form);
      onSaved();
      onOpenChange(false);
    } catch (err) {
      setError(formError(err));
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>{current ? 'Modifier l\'indisponibilité' : 'Déclarer une indisponibilité'}</DialogTitle>
        <DialogDescription>{playerName} sera indisponible du début à la fin indiquée (laisser la fin vide tant que l'absence dure).</DialogDescription>
        <form onSubmit={(e) => void submit(e)} className="grid gap-4">
          <div className="grid gap-1.5"><Label htmlFor="un-reason">Motif *</Label>
            <select id="un-reason" className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={form.reason}
              onChange={(e) => set('reason', e.target.value as UnavailabilityReason)}>
              {Object.entries(REASON_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select></div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-1.5"><Label htmlFor="un-start">Début *</Label>
              <Input id="un-start" type="date" required value={form.startDate} onChange={(e) => set('startDate', e.target.value)} /></div>
            <div className="grid gap-1.5"><Label htmlFor="un-end">Fin</Label>
              <Input id="un-end" type="date" value={form.endDate ?? ''} onChange={(e) => set('endDate', e.target.value || null)} /></div>
            <div className="grid gap-1.5"><Label htmlFor="un-return">Retour prévu</Label>
              <Input id="un-return" type="date" value={form.expectedReturn ?? ''} onChange={(e) => set('expectedReturn', e.target.value || null)} /></div>
          </div>
          <div className="grid gap-1.5"><Label htmlFor="un-note">Précision</Label>
            <Input id="un-note" maxLength={500} placeholder="Ex. : entorse de la cheville droite" value={form.note ?? ''} onChange={(e) => set('note', e.target.value || null)} /></div>
          {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Annuler</Button>
            <Button type="submit" disabled={pending}>{pending && <LoaderCircle className="animate-spin" aria-hidden="true" />}Enregistrer</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
