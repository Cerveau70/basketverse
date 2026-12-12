/** Propriétés de l'étape et de la sélection (F-TAC-04 : numéro, couleur, texte, suppression). */
import { memo } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { isZone, LIMITS, type DrawingType, type FieldSpec, type TacticStep } from '@/engine/tactic/model';
import { cn } from '@/lib/utils';
import { removeDrawing, removeElement, updateDrawing, updateElement, type Selection } from './editorStore';
import { radioGroup } from '@/lib/radioGroup';

const SWATCHES = ['#17408b', '#c9082a', '#ffffff', '#1f2937', '#16a34a', '#ff7a00', '#facc15', '#7c3aed', '#111111'];

export const ELEMENT_LABELS: Record<string, string> = {
  PLAYER: 'Joueur', OPPONENT: 'Adversaire', BALL: 'Ballon', CONE: 'Cône',
  ZONE_POSITION: 'Zone de positionnement', ZONE_SHOT: 'Zone de tir', ZONE_SCREEN: 'Zone de blocage',
};
export const DRAWING_LABELS: Record<DrawingType, string> = {
  MOVE: 'Déplacement', PASS: 'Passe', DRIBBLE: 'Dribble', RUN: 'Ligne de course', SCREEN: 'Écran', TEXT: 'Annotation',
};

const textarea = 'min-h-16 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ring';
const select = 'flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-2 focus-visible:outline-ring';

function Swatches({ value, onPick, disabled }: { value: string | undefined; onPick: (c: string | undefined) => void; disabled: boolean }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" {...radioGroup} aria-label="Couleur">
      <button type="button" role="radio" aria-checked={!value} disabled={disabled} onClick={() => onPick(undefined)}
        className={cn('h-7 rounded-md border px-2 text-xs', !value && 'ring-2 ring-ring')}>Par défaut</button>
      {SWATCHES.map((c) => (
        <button key={c} type="button" role="radio" aria-checked={value === c} aria-label={c} disabled={disabled} onClick={() => onPick(c)}
          className={cn('size-7 rounded-md border border-border', value === c && 'ring-2 ring-ring ring-offset-1 ring-offset-background')} style={{ background: c }} />
      ))}
    </div>
  );
}

export const Inspector = memo(function Inspector({ step, stepIndex, selection, field, disabled, onChange, onSelect }: {
  step: TacticStep;
  stepIndex: number;
  selection: Selection;
  field: FieldSpec;
  disabled: boolean;
  onChange: (fn: (s: TacticStep) => TacticStep, coalesce?: string) => void;
  onSelect: (s: Selection) => void;
}) {
  const element = selection?.kind === 'element' ? step.elements.find((e) => e.id === selection.id) : undefined;
  const drawing = selection?.kind === 'drawing' ? step.drawings.find((d) => d.id === selection.id) : undefined;

  return (
    <div className="grid content-start gap-5 text-sm">
      <section className="grid gap-3" aria-labelledby="insp-step">
        <h2 id="insp-step" className="font-semibold">Étape {stepIndex + 1}</h2>
        <div className="grid gap-1.5">
          <Label htmlFor="insp-label">Titre</Label>
          <Input id="insp-label" maxLength={80} disabled={disabled} value={step.label ?? ''} placeholder="Ex. : écran du pivot"
            onChange={(e) => onChange((s) => ({ ...s, label: e.target.value }), `label-${stepIndex}`)} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="insp-note">Consigne</Label>
          <textarea id="insp-note" maxLength={500} disabled={disabled} className={textarea} value={step.note ?? ''}
            onChange={(e) => onChange((s) => ({ ...s, note: e.target.value }), `note-${stepIndex}`)} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="insp-duration">Durée : {(step.durationMs / 1000).toLocaleString('fr-FR')} s</Label>
          <input id="insp-duration" type="range" min={LIMITS.minDurationMs} max={8000} step={100} disabled={disabled} value={Math.min(8000, step.durationMs)}
            className="accent-[var(--primary)]" onChange={(e) => onChange((s) => ({ ...s, durationMs: Number(e.target.value) }), `duration-${stepIndex}`)} />
        </div>
      </section>

      {element && (
        <section className="grid gap-3 border-t pt-4" aria-labelledby="insp-sel">
          <div className="flex items-center justify-between">
            <h2 id="insp-sel" className="font-semibold">{ELEMENT_LABELS[element.type]}</h2>
            <Button variant="ghost" size="sm" disabled={disabled} className="text-destructive" onClick={() => { onChange((s) => removeElement(s, element.id)); onSelect(null); }}>
              <Trash2 />Supprimer
            </Button>
          </div>
          {(element.type === 'PLAYER' || element.type === 'OPPONENT') && (
            <div className="grid gap-1.5">
              <Label htmlFor="insp-num">Numéro ou repère</Label>
              <Input id="insp-num" maxLength={4} disabled={disabled} value={element.label ?? ''}
                onChange={(e) => onChange((s) => updateElement(s, element.id, { label: e.target.value.slice(0, 4) || undefined }), `num-${element.id}`)} />
            </div>
          )}
          <div className="grid gap-1.5">
            <span className="text-sm font-medium">Couleur</span>
            <Swatches value={element.color} disabled={disabled} onPick={(c) => onChange((s) => updateElement(s, element.id, { color: c }))} />
          </div>
          {isZone(element.type) && (
            <>
              <div className="grid gap-1.5">
                <Label htmlFor="insp-w">Largeur : {((element.w ?? 0) * field.lengthM).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} m</Label>
                <input id="insp-w" type="range" min={0.5} max={field.lengthM / 2} step={0.1} disabled={disabled} value={(element.w ?? 0.05) * field.lengthM}
                  className="accent-[var(--primary)]" onChange={(e) => onChange((s) => updateElement(s, element.id, { w: Number(e.target.value) / field.lengthM }), `w-${element.id}`)} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="insp-h">Hauteur : {((element.h ?? 0) * field.widthM).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} m</Label>
                <input id="insp-h" type="range" min={0.5} max={field.widthM} step={0.1} disabled={disabled} value={(element.h ?? 0.1) * field.widthM}
                  className="accent-[var(--primary)]" onChange={(e) => onChange((s) => updateElement(s, element.id, { h: Number(e.target.value) / field.widthM }), `h-${element.id}`)} />
              </div>
            </>
          )}
          {element.type === 'BALL' && (
            <div className="grid gap-1.5">
              <Label htmlFor="insp-holder">Porteur</Label>
              <select id="insp-holder" className={select} disabled={disabled} value={element.holderId ?? ''}
                onChange={(e) => onChange((s) => updateElement(s, element.id, { holderId: e.target.value || undefined }))}>
                <option value="">Aucun (ballon libre)</option>
                {step.elements.filter((e) => e.type === 'PLAYER' || e.type === 'OPPONENT').map((e) => (
                  <option key={e.id} value={e.id}>{ELEMENT_LABELS[e.type]} {e.label ?? ''}</option>
                ))}
              </select>
            </div>
          )}
        </section>
      )}

      {drawing && (
        <section className="grid gap-3 border-t pt-4" aria-labelledby="insp-draw">
          <div className="flex items-center justify-between">
            <h2 id="insp-draw" className="font-semibold">{DRAWING_LABELS[drawing.type]}</h2>
            <Button variant="ghost" size="sm" disabled={disabled} className="text-destructive" onClick={() => { onChange((s) => removeDrawing(s, drawing.id)); onSelect(null); }}>
              <Trash2 />Supprimer
            </Button>
          </div>
          {drawing.type === 'TEXT' ? (
            <div className="grid gap-1.5">
              <Label htmlFor="insp-text">Texte</Label>
              <textarea id="insp-text" maxLength={200} disabled={disabled} className={textarea} value={drawing.text ?? ''}
                onChange={(e) => onChange((s) => updateDrawing(s, drawing.id, { text: e.target.value }), `text-${drawing.id}`)} />
            </div>
          ) : (
            <div className="grid gap-1.5">
              <Label htmlFor="insp-type">Type de tracé</Label>
              <select id="insp-type" className={select} disabled={disabled} value={drawing.type}
                onChange={(e) => onChange((s) => updateDrawing(s, drawing.id, { type: e.target.value as DrawingType }))}>
                {(['MOVE', 'PASS', 'DRIBBLE', 'RUN', 'SCREEN'] as const).map((t) => <option key={t} value={t}>{DRAWING_LABELS[t]}</option>)}
              </select>
              <p className="text-xs text-muted-foreground">
                {drawing.elementId
                  ? `Suivi pendant l'animation par : ${(() => { const e = step.elements.find((x) => x.id === drawing.elementId); return e ? `${ELEMENT_LABELS[e.type]} ${e.label ?? ''}` : '—'; })()}`
                  : 'Tracé libre : aucun élément ne le suit.'}
              </p>
            </div>
          )}
          <div className="grid gap-1.5">
            <span className="text-sm font-medium">Couleur</span>
            <Swatches value={drawing.color} disabled={disabled} onPick={(c) => onChange((s) => updateDrawing(s, drawing.id, { color: c }))} />
          </div>
        </section>
      )}

      {!element && !drawing && (
        <p className="border-t pt-4 text-muted-foreground">
          Sélectionnez un élément ou un tracé pour le modifier. Un tracé commencé sur un joueur est suivi par ce joueur pendant l'animation ;
          une passe commencée sur le porteur déplace le ballon.
        </p>
      )}
    </div>
  );
});
