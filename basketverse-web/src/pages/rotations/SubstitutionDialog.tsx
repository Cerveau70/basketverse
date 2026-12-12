/**
 * Modification manuelle (F-ROT-05) : à partir d'une case de la chronologie, faire entrer ou sortir un joueur
 * sur une plage de minutes. Le serveur réanalyse aussitôt le plan modifié.
 */
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import type { FormatView, Lineup, RosterPlayer } from './rotationApi';
import { slotLabel, stateEnd } from './rotationApi';

const select = 'flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm';

export function SubstitutionDialog({ open, format, players, lineups, playerId, slot, actualMode, onClose, onApply }: {
  open: boolean; format: FormatView; players: RosterPlayer[]; lineups: Lineup[]; playerId: string; slot: number; actualMode: boolean;
  onClose: () => void; onApply: (out: string, inId: string, from: number, to: number) => void;
}) {
  const player = players.find((p) => p.id === playerId);
  const lineup = lineups[slot] ?? [];
  const onCourt = lineup.includes(playerId);
  const options = useMemo(
    () => players.filter((p) => p.available && p.id !== playerId && (onCourt ? !lineup.includes(p.id) : lineup.includes(p.id))),
    [players, playerId, onCourt, lineup],
  );
  const [other, setOther] = useState('');
  const [to, setTo] = useState(slot);

  useEffect(() => {
    if (!open) return;
    setOther(options[0]?.id ?? '');
    setTo(actualMode ? slot : stateEnd(lineups, playerId, slot));
  }, [open, options, slot, lineups, playerId, actualMode]);

  if (!player) return null;
  const name = (id: string) => players.find((p) => p.id === id)?.label ?? '?';
  const out = onCourt ? playerId : other;
  const inId = onCourt ? other : playerId;
  const ends = Array.from({ length: format.slots - slot }, (_, i) => slot + i);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogTitle>{actualMode ? 'Changement effectué' : 'Modifier la rotation'} · {slotLabel(format, slot)}</DialogTitle>
        <DialogDescription>
          {player.label} est {onCourt ? 'sur le terrain' : 'sur le banc'} à la minute {slot + 1}{actualMode ? ' (réalisé)' : ' (prévu)'}.
        </DialogDescription>
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); if (other) onApply(out, inId, slot, to); }}>
          <div className="grid gap-1.5">
            <Label htmlFor="sub-other">{onCourt ? 'Remplacé par' : 'Entre à la place de'}</Label>
            <select id="sub-other" className={select} value={other} onChange={(e) => setOther(e.target.value)}>
              {options.map((p) => <option key={p.id} value={p.id}>{p.label} · {p.positions.join('/').toUpperCase()}</option>)}
            </select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="sub-to">Jusqu'à la minute (incluse)</Label>
            <select id="sub-to" className={select} value={to} onChange={(e) => setTo(Number(e.target.value))}>
              {ends.map((s) => <option key={s} value={s}>{s + 1} · {slotLabel(format, s)}{s === format.slots - 1 ? ' (fin du match)' : ''}</option>)}
            </select>
          </div>
          {other && (
            <p className="flex flex-wrap items-center gap-3 rounded-md bg-muted px-3 py-2 text-sm">
              <span className="inline-flex items-center gap-1 text-destructive"><ArrowDownRight className="size-4" />{name(out)}</span>
              <span className="inline-flex items-center gap-1 text-success"><ArrowUpRight className="size-4" />{name(inId)}</span>
              <span className="text-muted-foreground">minutes {slot + 1} à {to + 1}</span>
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>Annuler</Button>
            <Button type="submit" disabled={!other}>Appliquer</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
