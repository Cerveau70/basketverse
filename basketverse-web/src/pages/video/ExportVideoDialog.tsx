/**
 * Export de la vidéo annotée (F-VID-10) : choix de la séquence, de la résolution, du son et du commentaire,
 * puis rendu en temps réel avec les surimpressions et les sous-titres, et enregistrement (MP4 en desktop).
 */
import { Film, Loader2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { bridge } from '@/bridge/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { Overlay } from '@/engine/overlay';
import type { Interpolation } from '@/engine/timeline';
import { clampSegment, MAX_EXPORT_SECONDS, renderAnnotatedVideo, saveVideoExport, type ExportCaption } from '@/native/videoExport';
import { formatTime } from './videoApi';

const select = 'h-9 w-full rounded-md border border-input bg-background px-2 text-sm';

export function ExportVideoDialog({ open, onClose, onDone, title, src, duration, now, fps, overlays, interpolation, captions, commentary }: {
  open: boolean; onClose: () => void; onDone: (path: string) => void; title: string; src: string; duration: number; now: number; fps: number;
  overlays: readonly Overlay[]; interpolation: Interpolation; captions: readonly ExportCaption[]; commentary: { src: string; offset: number } | null;
}) {
  const desktop = bridge.runtime === 'jcef';
  const [from, setFrom] = useState(0);
  const [to, setTo] = useState(duration);
  const [width, setWidth] = useState(1920);
  const [sound, setSound] = useState(true);
  const [withCommentary, setWithCommentary] = useState(true);
  const [format, setFormat] = useState<'mp4' | 'webm'>(desktop ? 'mp4' : 'webm');
  const [phase, setPhase] = useState<'idle' | 'render' | 'save'>('idle');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) return;
    setFrom(0);
    setTo(Math.min(duration, MAX_EXPORT_SECONDS));
    setError(null);
    setPhase('idle');
    setProgress(0);
  }, [open, duration]);

  const segment = clampSegment(from, to, duration);
  const run = async () => {
    if (!segment) return;
    const ctrl = new AbortController();
    abort.current = ctrl;
    setError(null);
    setPhase('render');
    try {
      const blob = await renderAnnotatedVideo({
        src, from: segment.from, to: segment.to, maxWidth: width, overlays, interpolation, captions, fps, sound,
        commentary: withCommentary ? commentary : null, onProgress: setProgress, signal: ctrl.signal,
      });
      setPhase('save');
      setProgress(0);
      const path = await saveVideoExport(blob, `${title} - ${formatTime(segment.from, false).replace(':', 'm')}`, format, setProgress);
      setPhase('idle');
      if (path) onDone(path);
    } catch (e) {
      setPhase('idle');
      if (!(e instanceof DOMException && e.name === 'AbortError')) setError(e instanceof Error ? e.message : String(e));
    } finally {
      abort.current = null;
    }
  };
  const busy = phase !== 'idle';

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogTitle className="flex items-center gap-2"><Film className="size-5" />Exporter la vidéo annotée</DialogTitle>
        <DialogDescription>
          Surimpressions, sous-titres et commentaire sont incrustés dans la vidéo. Le rendu se fait en temps réel : gardez la fenêtre visible.
        </DialogDescription>
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-2">
            <div className="grid gap-1.5">
              <Label htmlFor="xv-from">Début (s) · {formatTime(from, false)}</Label>
              <div className="flex gap-1">
                <Input id="xv-from" type="number" min={0} max={duration} step={0.5} value={from} disabled={busy} onChange={(e) => setFrom(Number(e.target.value))} />
                <Button type="button" variant="outline" size="sm" className="h-9" disabled={busy} onClick={() => setFrom(Math.round(now * 10) / 10)} title="Position actuelle">Ici</Button>
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="xv-to">Fin (s) · {formatTime(to, false)}</Label>
              <div className="flex gap-1">
                <Input id="xv-to" type="number" min={0} max={duration} step={0.5} value={to} disabled={busy} onChange={(e) => setTo(Number(e.target.value))} />
                <Button type="button" variant="outline" size="sm" className="h-9" disabled={busy} onClick={() => setTo(Math.round(now * 10) / 10)} title="Position actuelle">Ici</Button>
              </div>
            </div>
          </div>
          {!segment && <p role="alert" className="text-sm text-destructive">Séquence d'au moins 1 s et d'au plus {MAX_EXPORT_SECONDS / 60} min, dans la vidéo.</p>}
          <div className="grid grid-cols-2 gap-2">
            <div className="grid gap-1.5">
              <Label htmlFor="xv-res">Résolution</Label>
              <select id="xv-res" className={select} value={width} disabled={busy} onChange={(e) => setWidth(Number(e.target.value))}>
                <option value={1920}>1080p (jusqu'à 1920 px)</option>
                <option value={1280}>720p</option>
                <option value={854}>480p</option>
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="xv-format">Format</Label>
              <select id="xv-format" className={select} value={format} disabled={busy || !desktop} onChange={(e) => setFormat(e.target.value as 'mp4' | 'webm')}>
                {desktop && <option value="mp4">MP4 (lisible partout)</option>}
                <option value="webm">WebM</option>
              </select>
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={sound} disabled={busy} onChange={(e) => setSound(e.target.checked)} />Son d'origine de la vidéo</label>
          {commentary && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={withCommentary} disabled={busy} onChange={(e) => setWithCommentary(e.target.checked)} />Piste de commentaire</label>}
          {!desktop && <p className="text-xs text-muted-foreground">Dans le navigateur, la vidéo est téléchargée en WebM. L'application desktop l'enregistre aussi en MP4.</p>}
          {busy && (
            <div className="grid gap-1" role="status">
              <p className="flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin" />
                {phase === 'render' ? `Rendu de la vidéo… ${Math.round(progress * 100)} %` : desktop && format === 'mp4' ? 'Enregistrement et conversion en MP4…' : 'Enregistrement…'}
              </p>
              <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary transition-[width]" style={{ width: `${Math.round(progress * 100)}%` }} /></div>
            </div>
          )}
          {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            {busy ? <Button variant="outline" disabled={phase === 'save'} onClick={() => abort.current?.abort()}>Annuler</Button>
              : <Button variant="outline" onClick={onClose}>Fermer</Button>}
            <Button disabled={busy || !segment} onClick={() => void run()}>Exporter{segment ? ` (${formatTime(segment.to - segment.from, false)})` : ''}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
