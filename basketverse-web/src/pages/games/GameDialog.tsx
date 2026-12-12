/** Création / modification d'un match (F-MAT-01) : adversaire (réutilisé s'il existe), date, heure, lieu, compétition. */
import { Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { describeError } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { gamesApi, type GameView, type OpponentView } from './gamesApi';
import { radioGroup } from '@/lib/radioGroup';

export function GameDialog({ open, teamId, editing, onClose, onSaved }: {
  open: boolean; teamId: string; editing: GameView | null; onClose: () => void; onSaved: (g: GameView) => void;
}) {
  const [opponent, setOpponent] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [place, setPlace] = useState('');
  const [home, setHome] = useState(true);
  const [competition, setCompetition] = useState('');
  const [opponents, setOpponents] = useState<OpponentView[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setOpponent(editing?.opponent.name ?? '');
    setDate(editing?.date ?? '');
    setTime(editing?.startTime?.slice(0, 5) ?? '');
    setPlace(editing?.place ?? '');
    setHome(editing?.home ?? true);
    setCompetition(editing?.competition ?? '');
    gamesApi.opponents(teamId).then(setOpponents).catch(() => setOpponents([]));
  }, [open, editing, teamId]);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const input = { opponentName: opponent, date, startTime: time || null, place: place || null, home, competition: competition || null };
      onSaved(editing ? await gamesApi.update(editing.id, { ...input, notes: editing.notes, version: editing.version }) : await gamesApi.create(teamId, input));
    } catch (e) {
      setError(describeError(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogTitle>{editing ? 'Modifier le match' : 'Nouveau match'}</DialogTitle>
        <DialogDescription>Un adversaire déjà rencontré est retrouvé par son nom.</DialogDescription>
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <div className="grid gap-1.5">
            <Label htmlFor="g-opp">Adversaire</Label>
            <Input id="g-opp" required maxLength={120} list="g-opponents" value={opponent} onChange={(e) => setOpponent(e.target.value)} />
            <datalist id="g-opponents">{opponents.map((o) => <option key={o.id} value={o.name} />)}</datalist>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="grid gap-1.5"><Label htmlFor="g-date">Date</Label><Input id="g-date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></div>
            <div className="grid gap-1.5"><Label htmlFor="g-time">Heure</Label><Input id="g-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} /></div>
          </div>
          <div className="grid gap-1.5"><Label htmlFor="g-place">Lieu</Label><Input id="g-place" maxLength={120} value={place} onChange={(e) => setPlace(e.target.value)} /></div>
          <div className="grid grid-cols-[1fr_auto] items-end gap-2">
            <div className="grid gap-1.5"><Label htmlFor="g-comp">Compétition</Label><Input id="g-comp" maxLength={120} value={competition} onChange={(e) => setCompetition(e.target.value)} /></div>
            <div className="flex h-9 rounded-md border p-0.5" role="radiogroup" {...radioGroup} aria-label="Domicile ou extérieur">
              {[true, false].map((h) => (
                <button key={String(h)} type="button" role="radio" aria-checked={home === h} onClick={() => setHome(h)}
                  className={`rounded px-3 text-sm ${home === h ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}>
                  {h ? 'Domicile' : 'Extérieur'}
                </button>
              ))}
            </div>
          </div>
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
