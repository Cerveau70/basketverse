/**
 * Création / modification d'une fiche joueur (F-EFF-01, F-EFF-02). Les contrôles affichés ici aident la
 * saisie ; les règles (postes du profil, un seul poste principal, numéro unique) sont celles du serveur,
 * dont le message d'erreur est affiché tel quel.
 */
import { LoaderCircle } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, describeError } from '@/api/client';
import type { PlayerInput, PlayerView } from '@/api/types';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { SportProfile } from '@/sport/useSportProfile';
import { rosterApi } from './rosterApi';

const EMPTY: PlayerInput = {
  firstName: '', lastName: '', jerseyNumber: null, heightCm: null, dominantHand: null, squadRole: 'SUBSTITUTE',
  joinedOn: null, positions: [], strengths: null, weaknesses: null, objectives: null,
};

function toInput(p: PlayerView): PlayerInput {
  return {
    firstName: p.firstName, lastName: p.lastName, jerseyNumber: p.jerseyNumber, heightCm: p.heightCm, dominantHand: p.dominantHand,
    squadRole: p.squadRole, joinedOn: p.joinedOn, positions: p.positions.map((x) => ({ ...x })),
    strengths: p.strengths, weaknesses: p.weaknesses, objectives: p.objectives,
  };
}

const FIELD_LABELS: Record<string, string> = {
  firstName: 'Prénom', lastName: 'Nom', jerseyNumber: 'Numéro', heightCm: 'Taille', squadRole: 'Rôle',
  positions: 'Postes', strengths: 'Points forts', weaknesses: 'Points faibles', objectives: 'Objectifs',
};

/** Message du serveur, avec les noms de champs en français pour les erreurs de validation. */
export function formError(err: unknown): string {
  if (err instanceof ApiError && err.code === 'VALIDATION_ERROR' && err.problem.detail) {
    return err.problem.detail.replace(/\b([a-zA-Z]+)(\[\d+\]\.\w+)? : /g, (_m, f: string) => `${FIELD_LABELS[f] ?? f} : `);
  }
  return describeError(err);
}

const select = 'flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring';
const textarea = 'min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ring';

export function PlayerFormDialog({ open, onOpenChange, teamId, profile, player, onSaved }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  teamId: string;
  profile: SportProfile | null;
  /** Fiche à modifier ; absente pour une création. */
  player?: PlayerView | undefined;
  onSaved: (p: PlayerView) => void;
}) {
  const [form, setForm] = useState<PlayerInput>(EMPTY);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setForm(player ? toInput(player) : EMPTY);
    setError(null);
  }, [open, player]);

  const set = <K extends keyof PlayerInput>(k: K, v: PlayerInput[K]) => setForm((f) => ({ ...f, [k]: v }));
  const num = (v: string) => (v.trim() === '' ? null : Number(v));
  const text = (v: string) => (v.trim() === '' ? null : v);

  const hasPos = (code: string) => form.positions.some((p) => p.code === code);
  const togglePos = (code: string) =>
    setForm((f) => {
      if (f.positions.some((p) => p.code === code)) {
        const rest = f.positions.filter((p) => p.code !== code);
        // Le poste principal retiré passe au premier poste restant
        if (rest.length > 0 && !rest.some((p) => p.main)) rest[0] = { ...rest[0]!, main: true };
        return { ...f, positions: rest };
      }
      return { ...f, positions: [...f.positions, { code, main: f.positions.length === 0 }] };
    });
  const setMain = (code: string) =>
    setForm((f) => ({ ...f, positions: f.positions.map((p) => ({ ...p, main: p.code === code })) }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const saved = player ? await rosterApi.update(player.id, form) : await rosterApi.create(teamId, form);
      onSaved(saved);
      onOpenChange(false);
    } catch (err) {
      setError(formError(err));
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogTitle>{player ? `Modifier la fiche de ${player.firstName} ${player.lastName}` : 'Ajouter un joueur'}</DialogTitle>
        <DialogDescription>Les champs marqués d'un astérisque sont obligatoires.</DialogDescription>
        <form onSubmit={(e) => void submit(e)} className="grid gap-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5"><Label htmlFor="pf-first">Prénom *</Label>
              <Input id="pf-first" required maxLength={80} value={form.firstName} onChange={(e) => set('firstName', e.target.value)} autoFocus /></div>
            <div className="grid gap-1.5"><Label htmlFor="pf-last">Nom *</Label>
              <Input id="pf-last" required maxLength={80} value={form.lastName} onChange={(e) => set('lastName', e.target.value)} /></div>
            <div className="grid gap-1.5"><Label htmlFor="pf-num">Numéro</Label>
              <Input id="pf-num" type="number" min={0} max={99} value={form.jerseyNumber ?? ''} onChange={(e) => set('jerseyNumber', num(e.target.value))} /></div>
            <div className="grid gap-1.5"><Label htmlFor="pf-height">Taille (cm)</Label>
              <Input id="pf-height" type="number" min={100} max={260} value={form.heightCm ?? ''} onChange={(e) => set('heightCm', num(e.target.value))} /></div>
            <div className="grid gap-1.5"><Label htmlFor="pf-hand">Main dominante</Label>
              <select id="pf-hand" className={select} value={form.dominantHand ?? ''} onChange={(e) => set('dominantHand', (e.target.value || null) as PlayerInput['dominantHand'])}>
                <option value="">Non renseignée</option><option value="RIGHT">Droitier</option><option value="LEFT">Gaucher</option><option value="BOTH">Ambidextre</option>
              </select></div>
            <div className="grid gap-1.5"><Label htmlFor="pf-role">Rôle dans l'effectif *</Label>
              <select id="pf-role" className={select} value={form.squadRole} onChange={(e) => set('squadRole', e.target.value as PlayerInput['squadRole'])}>
                <option value="STARTER">Titulaire</option><option value="SUBSTITUTE">Remplaçant</option>
              </select></div>
            <div className="grid gap-1.5"><Label htmlFor="pf-joined">Date d'intégration</Label>
              <Input id="pf-joined" type="date" value={form.joinedOn ?? ''} onChange={(e) => set('joinedOn', e.target.value || null)} /></div>
          </div>

          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">Postes * <span className="font-normal text-muted-foreground">(cochez les postes, puis choisissez le poste principal)</span></legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {(profile?.positions ?? []).map((pos) => (
                <div key={pos.code} className="flex items-center justify-between gap-2 rounded-md border px-3 py-2">
                  <label className="flex cursor-pointer items-center gap-2 text-sm">
                    <input type="checkbox" checked={hasPos(pos.code)} onChange={() => togglePos(pos.code)} className="size-4 accent-[var(--primary)]" />
                    {pos.label}
                  </label>
                  <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <input type="radio" name="pf-main" disabled={!hasPos(pos.code)} checked={form.positions.some((p) => p.code === pos.code && p.main)}
                      onChange={() => setMain(pos.code)} className="accent-[var(--primary)]" />
                    principal
                  </label>
                </div>
              ))}
            </div>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5"><Label htmlFor="pf-strengths">Points forts</Label>
              <textarea id="pf-strengths" maxLength={2000} className={textarea} value={form.strengths ?? ''} onChange={(e) => set('strengths', text(e.target.value))} /></div>
            <div className="grid gap-1.5"><Label htmlFor="pf-weak">Points faibles</Label>
              <textarea id="pf-weak" maxLength={2000} className={textarea} value={form.weaknesses ?? ''} onChange={(e) => set('weaknesses', text(e.target.value))} /></div>
          </div>
          <div className="grid gap-1.5"><Label htmlFor="pf-obj">Objectifs</Label>
            <textarea id="pf-obj" maxLength={2000} className={textarea} value={form.objectives ?? ''} onChange={(e) => set('objectives', text(e.target.value))} /></div>

          {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Annuler</Button>
            <Button type="submit" disabled={pending}>{pending && <LoaderCircle className="animate-spin" aria-hidden="true" />}{player ? 'Enregistrer' : 'Ajouter'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
