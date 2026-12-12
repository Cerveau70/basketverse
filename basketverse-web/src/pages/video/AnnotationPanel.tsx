/** Panneau de l'éditeur d'annotations (F-VID-03, 04, 08) : surimpressions, images-clés, marqueurs (F-VID-02). */
import { Bookmark, Circle, Crosshair, Spline, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { KIND_STYLE, PALETTE, type AnnotationDoc, type EditableOverlay } from './annotationModel';
import { formatTime, type OverlayKind } from './videoApi';
import { radioGroup } from '@/lib/radioGroup';

const select = 'flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-2 focus-visible:outline-ring';
const KIND_LABELS: Record<OverlayKind, string> = { movement: 'Déplacement', pass: 'Passe', dribble: 'Dribble', run: 'Course' };

interface Props {
  doc: AnnotationDoc;
  editable: boolean;
  selectedId: string | null;
  placing: boolean;
  now: number;
  fps: number;
  onSelect: (id: string | null) => void;
  onPlacing: (p: boolean) => void;
  onAdd: (type: 'point' | 'curve') => void;
  onUpdate: (id: string, patch: Partial<EditableOverlay>, coalesce?: string) => void;
  onRemove: (id: string) => void;
  onRemoveKeyframe: (id: string, t: number) => void;
  onAddMarker: (label: string) => void;
  onRemoveMarker: (i: number) => void;
  onSeek: (t: number) => void;
}

export function AnnotationPanel(p: Props) {
  const { doc, editable, selectedId, now, fps } = p;
  const sel = doc.overlays.find((o) => o.id === selectedId);
  const [marker, setMarker] = useState('');
  const half = 0.5 / fps;

  return (
    <div className="grid content-start gap-5 text-sm">
      <section className="grid gap-2" aria-labelledby="ann-overlays">
        <div className="flex items-center justify-between">
          <h2 id="ann-overlays" className="font-semibold">Surimpressions</h2>
          {editable && (
            <div className="flex gap-1">
              <Button variant="outline" size="sm" onClick={() => p.onAdd('point')}><Circle />Point</Button>
              <Button variant="outline" size="sm" onClick={() => p.onAdd('curve')}><Spline />Courbe</Button>
            </div>
          )}
        </div>
        {doc.overlays.length === 0 ? (
          <p className="text-muted-foreground">{editable ? 'Ajoutez un point (un joueur, le ballon) ou une courbe (une trajectoire), puis posez ses images-clés sur la vidéo.' : 'Aucune surimpression.'}</p>
        ) : (
          <ul className="grid gap-1">
            {doc.overlays.map((o) => {
              const first = o.keyframes[0]?.t;
              const last = o.keyframes[o.keyframes.length - 1]?.t;
              return (
                <li key={o.id}>
                  <button type="button" onClick={() => p.onSelect(o.id === selectedId ? null : o.id)} aria-pressed={o.id === selectedId}
                    className={cn('flex w-full items-center gap-2 rounded-md border px-2 py-1.5 text-left', o.id === selectedId ? 'border-primary bg-primary/10' : 'hover:bg-muted')}>
                    <span className={cn('size-3.5 shrink-0 border-2', o.type === 'point' ? 'rounded-full' : 'rounded-sm')} style={{ borderColor: o.color, background: o.type === 'curve' ? o.color : 'transparent' }} />
                    <span className="min-w-0 flex-1 truncate">{o.label || (o.type === 'point' ? 'Point' : 'Courbe')}</span>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {o.keyframes.length === 0 ? 'aucune clé' : `${o.keyframes.length} clé${o.keyframes.length > 1 ? 's' : ''} · ${formatTime(first ?? 0, false)}–${formatTime(last ?? 0, false)}`}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {sel && (
        <section className="grid gap-3 border-t pt-4" aria-labelledby="ann-sel">
          <div className="flex items-center justify-between gap-2">
            <h2 id="ann-sel" className="font-semibold">{sel.type === 'point' ? 'Point' : 'Courbe'}</h2>
            {editable && (
              <div className="flex gap-1">
                <Button size="sm" variant={p.placing ? 'default' : 'outline'} aria-pressed={p.placing} onClick={() => p.onPlacing(!p.placing)}>
                  <Crosshair />{p.placing ? 'Pose active' : 'Poser des clés'}
                </Button>
                <Button size="icon" variant="ghost" className="text-destructive" aria-label="Supprimer la surimpression" onClick={() => p.onRemove(sel.id)}><Trash2 /></Button>
              </div>
            )}
          </div>
          {editable && (
            <p className="rounded-md bg-muted px-2 py-1.5 text-xs text-muted-foreground">
              Placez la tête de lecture, cliquez sur le joueur dans la vidéo, avancez de quelques images (touche « . ») et cliquez de nouveau.
              Entre deux images-clés, la position est interpolée. Un clic sur une image déjà annotée corrige la position.
            </p>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="ann-label">Étiquette</Label>
            <Input id="ann-label" maxLength={40} disabled={!editable} value={sel.label ?? ''} onChange={(e) => p.onUpdate(sel.id, { label: e.target.value || undefined }, `label-${sel.id}`)} />
          </div>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium">Couleur</span>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" {...radioGroup} aria-label="Couleur">
              {PALETTE.map((c) => (
                <button key={c} type="button" role="radio" aria-checked={sel.color === c} aria-label={c} disabled={!editable} onClick={() => p.onUpdate(sel.id, { color: c })}
                  className={cn('size-7 rounded-md border border-border', sel.color === c && 'ring-2 ring-ring ring-offset-1 ring-offset-background')} style={{ background: c }} />
              ))}
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="ann-size">{sel.type === 'point' ? 'Diamètre' : 'Épaisseur'} : {sel.size} px</Label>
            <input id="ann-size" type="range" min={sel.type === 'point' ? 8 : 1} max={sel.type === 'point' ? 64 : 16} step={1} disabled={!editable} value={sel.size}
              className="accent-[var(--primary)]" onChange={(e) => p.onUpdate(sel.id, { size: Number(e.target.value) }, `size-${sel.id}`)} />
          </div>
          {sel.type === 'curve' && (
            <div className="grid grid-cols-2 gap-2">
              <div className="grid gap-1.5">
                <Label htmlFor="ann-kind">Type</Label>
                <select id="ann-kind" className={select} disabled={!editable} value={sel.kind ?? 'movement'}
                  onChange={(e) => { const kind = e.target.value as OverlayKind; p.onUpdate(sel.id, { kind, style: KIND_STYLE[kind] }); }}>
                  {Object.entries(KIND_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="ann-style">Style</Label>
                <select id="ann-style" className={select} disabled={!editable} value={sel.style ?? 'solid'} onChange={(e) => p.onUpdate(sel.id, { style: e.target.value as EditableOverlay['style'] })}>
                  <option value="solid">Plein</option>
                  <option value="dashed">Pointillé</option>
                  <option value="arrow">Flèche</option>
                </select>
              </div>
              <div className="col-span-2 grid gap-1.5">
                <Label htmlFor="ann-reveal">Affichage</Label>
                <select id="ann-reveal" className={select} disabled={!editable} value={sel.reveal ?? 'progressive'} onChange={(e) => p.onUpdate(sel.id, { reveal: e.target.value as EditableOverlay['reveal'] })}>
                  <option value="progressive">Tracée progressivement avec la vidéo</option>
                  <option value="full">Affichée en entier dès le début</option>
                </select>
              </div>
            </div>
          )}
          <div className="grid gap-1">
            <span className="text-sm font-medium">Images-clés</span>
            {sel.keyframes.length === 0 ? <p className="text-xs text-muted-foreground">Aucune : activez la pose et cliquez sur la vidéo.</p> : (
              <ol className="max-h-48 overflow-y-auto rounded-md border">
                {sel.keyframes.map((k) => {
                  const current = Math.abs(k.t - now) <= half;
                  return (
                    <li key={k.t} className={cn('flex items-center gap-2 px-2 py-1 text-xs', current && 'bg-sky-500/15')}>
                      <button type="button" className="font-mono tabular-nums underline-offset-2 hover:underline" onClick={() => p.onSeek(k.t)}>{formatTime(k.t)}</button>
                      <span className="text-muted-foreground">image {Math.round(k.t * fps)}</span>
                      <span className="ml-auto tabular-nums text-muted-foreground">{Math.round(k.x * 100)} %, {Math.round(k.y * 100)} %</span>
                      {editable && (
                        <button type="button" className="text-destructive" aria-label={`Supprimer l'image-clé à ${formatTime(k.t)}`} onClick={() => p.onRemoveKeyframe(sel.id, k.t)}>
                          <Trash2 className="size-3.5" />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </section>
      )}

      <section className="grid gap-2 border-t pt-4" aria-labelledby="ann-markers">
        <h2 id="ann-markers" className="font-semibold">Marqueurs temporels</h2>
        {editable && (
          <form className="flex gap-1" onSubmit={(e) => { e.preventDefault(); p.onAddMarker(marker); setMarker(''); }}>
            <Input aria-label="Nom du marqueur" placeholder={`Repère à ${formatTime(now, false)}`} maxLength={60} value={marker} onChange={(e) => setMarker(e.target.value)} />
            <Button type="submit" variant="outline" size="sm"><Bookmark />Ajouter</Button>
          </form>
        )}
        {doc.markers.length === 0 ? <p className="text-muted-foreground">Aucun marqueur.</p> : (
          <ul className="grid gap-1">
            {doc.markers.map((m, i) => (
              <li key={`${m.t}-${i}`} className="flex items-center gap-2">
                <span className="size-2.5 rounded-sm" style={{ background: m.color ?? '#facc15' }} />
                <button type="button" className="min-w-0 flex-1 truncate text-left hover:underline" onClick={() => p.onSeek(m.t)}>{m.label}</button>
                <span className="font-mono text-xs tabular-nums text-muted-foreground">{formatTime(m.t)}</span>
                {editable && <button type="button" className="text-destructive" aria-label={`Supprimer le marqueur ${m.label}`} onClick={() => p.onRemoveMarker(i)}><Trash2 className="size-3.5" /></button>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
