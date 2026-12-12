/** Fiche d'un système (F-SYS-01) : nom, catégorie, objectif, usages, avantages, inconvénients, vigilance. */
import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CATEGORY_LABELS, type TacticSheet } from './tacticsApi';

const textarea = 'min-h-16 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ring';
const select = 'flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring';

export function SheetDialog({ open, onOpenChange, sheet, readOnly, halfAvailable, onSave }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  sheet: TacticSheet;
  readOnly: boolean;
  halfAvailable: boolean;
  onSave: (s: TacticSheet) => void;
}) {
  const [form, setForm] = useState(sheet);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setForm(sheet);
      setError(null);
    }
  }, [open, sheet]);
  const set = <K extends keyof TacticSheet>(k: K, v: TacticSheet[K]) => setForm((f) => ({ ...f, [k]: v }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setError('Le nom du système est obligatoire.');
      return;
    }
    onSave({ ...form, name: form.name.trim() });
    onOpenChange(false);
  };

  const area = (id: keyof TacticSheet, label: string, max: number) => (
    <div className="grid gap-1.5">
      <Label htmlFor={`ts-${id}`}>{label}</Label>
      <textarea id={`ts-${id}`} maxLength={max} className={textarea} disabled={readOnly} value={(form[id] as string | null | undefined) ?? ''}
        onChange={(e) => set(id, e.target.value as never)} />
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogTitle>Fiche du système</DialogTitle>
        <DialogDescription>{readOnly ? 'Consultation : vous ne pouvez pas modifier ce système.' : 'Ces informations accompagnent l\'animation et figurent dans l\'export PDF.'}</DialogDescription>
        <form onSubmit={submit} className="grid gap-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="ts-name">Nom *</Label>
              <Input id="ts-name" maxLength={120} disabled={readOnly} value={form.name} onChange={(e) => set('name', e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ts-cat">Catégorie *</Label>
              <select id="ts-cat" className={select} disabled={readOnly} value={form.category} onChange={(e) => set('category', e.target.value as TacticSheet['category'])}>
                {Object.entries(CATEGORY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ts-family">Famille</Label>
              <Input id="ts-family" maxLength={60} disabled={readOnly} placeholder="Zone, Systèmes, Transition…" value={form.family ?? ''} onChange={(e) => set('family', e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ts-court">Terrain *</Label>
              <select id="ts-court" className={select} disabled={readOnly} value={form.courtMode} onChange={(e) => set('courtMode', e.target.value as TacticSheet['courtMode'])}>
                <option value="FULL">Terrain complet</option>
                {halfAvailable && <option value="HALF">Demi-terrain</option>}
              </select>
            </div>
          </div>
          {area('objective', 'Objectif', 1000)}
          {area('usageNotes', 'Situations d\'usage', 1000)}
          <div className="grid gap-4 sm:grid-cols-2">
            {area('advantages', 'Avantages', 2000)}
            {area('disadvantages', 'Inconvénients', 2000)}
          </div>
          {area('vigilance', 'Points de vigilance', 2000)}
          {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{readOnly ? 'Fermer' : 'Annuler'}</Button>
            {!readOnly && <Button type="submit">Valider</Button>}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
