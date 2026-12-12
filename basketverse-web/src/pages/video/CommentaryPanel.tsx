/**
 * Piste sonore de commentaire et sous-titres pédagogiques (F-VID-09) : le coach importe ou enregistre un son,
 * le cale sur la vidéo (décalage) et place des textes explicatifs à des instants précis.
 */
import { Captions, Loader2, Mic, Square, Trash2, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { describeError } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { AnnotationDoc } from './annotationModel';
import { formatTime, videoApi, type Caption, type MediaView } from './videoApi';

const select = 'flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm';

interface Props {
  teamId: string;
  doc: AnnotationDoc;
  editable: boolean;
  now: number;
  onCommentary: (c: AnnotationDoc['commentary']) => void;
  onAddCaption: (text: string) => void;
  onUpdateCaption: (index: number, patch: Partial<Caption>) => void;
  onRemoveCaption: (index: number) => void;
  onSeek: (t: number) => void;
  onError: (message: string) => void;
}

const num = (v: number) => Math.round(v * 100) / 100;

export function CommentaryPanel(p: Props) {
  const { doc, editable, now } = p;
  const [audios, setAudios] = useState<MediaView[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [recording, setRecording] = useState<{ rec: MediaRecorder; started: number } | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [caption, setCaption] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    videoApi.media(p.teamId, 'AUDIO').then(setAudios).catch(() => setAudios([]));
  }, [p.teamId]);

  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => setElapsed((performance.now() - recording.started) / 1000), 200);
    return () => clearInterval(id);
  }, [recording]);

  const upload = async (blob: Blob, name: string, title: string, durationMs?: number) => {
    setBusy('Envoi du son…');
    try {
      const m = await videoApi.uploadMedia(p.teamId, 'AUDIO', blob, blob.type, { title, fileName: name, durationMs });
      setAudios((l) => [m, ...l]);
      // le commentaire démarre à la position actuelle de la vidéo
      p.onCommentary({ mediaId: m.id, offset: num(now) });
    } catch (e) {
      p.onError(describeError(e));
    } finally {
      setBusy(null);
    }
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg'].find((t) => MediaRecorder.isTypeSupported(t)) ?? '';
      const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      const chunks: Blob[] = [];
      const started = performance.now();
      rec.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: (rec.mimeType || 'audio/webm').split(';')[0] ?? 'audio/webm' });
        const at = new Date().toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
        void upload(blob, 'commentaire.webm', `Commentaire du ${at}`, performance.now() - started);
      };
      rec.start();
      setElapsed(0);
      setRecording({ rec, started });
    } catch {
      p.onError("Micro indisponible : autorisez l'accès au micro ou importez un fichier son.");
    }
  };

  const stopRecording = () => {
    recording?.rec.stop();
    setRecording(null);
  };

  const current = audios.find((a) => a.id === doc.commentary.mediaId);

  return (
    <div className="grid content-start gap-5 text-sm">
      <section className="grid gap-2" aria-labelledby="ann-commentary">
        <h2 id="ann-commentary" className="font-semibold">Piste de commentaire</h2>
        <select className={select} aria-label="Son de commentaire" disabled={!editable} value={doc.commentary.mediaId ?? ''}
          onChange={(e) => p.onCommentary({ mediaId: e.target.value || null, offset: doc.commentary.offset })}>
          <option value="">Aucun commentaire</option>
          {audios.map((a) => <option key={a.id} value={a.id}>{a.title}{a.durationMs ? ` (${formatTime(a.durationMs / 1000, false)})` : ''}</option>)}
          {doc.commentary.mediaId && !current && <option value={doc.commentary.mediaId}>Son enregistré</option>}
        </select>
        {editable && (
          <div className="flex flex-wrap gap-1">
            {recording ? (
              <Button size="sm" variant="destructive" onClick={stopRecording}><Square />Arrêter ({formatTime(elapsed, false)})</Button>
            ) : (
              <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void startRecording()}><Mic />Enregistrer au micro</Button>
            )}
            <Button size="sm" variant="outline" disabled={busy !== null || recording !== null} onClick={() => fileRef.current?.click()}><Upload />Importer un son</Button>
            <input ref={fileRef} type="file" accept="audio/*,.mp3,.ogg,.wav,.m4a,.webm" className="hidden" aria-label="Fichier son"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void upload(f, f.name, f.name.replace(/\.[^.]+$/, ''));
              }} />
          </div>
        )}
        {busy && <p className="flex items-center gap-1.5 text-muted-foreground"><Loader2 className="size-3.5 animate-spin" />{busy}</p>}
        {doc.commentary.mediaId && (
          <div className="grid gap-1.5">
            <Label htmlFor="ann-offset">Le commentaire démarre à</Label>
            <div className="flex gap-1">
              <Input id="ann-offset" type="number" min={0} step={0.1} disabled={!editable} value={doc.commentary.offset}
                onChange={(e) => p.onCommentary({ mediaId: doc.commentary.mediaId, offset: Math.max(0, Number(e.target.value) || 0) })} />
              {editable && <Button size="sm" variant="outline" onClick={() => p.onCommentary({ mediaId: doc.commentary.mediaId, offset: num(now) })}>Ici ({formatTime(now, false)})</Button>}
            </div>
            <p className="text-xs text-muted-foreground">Le son suit la lecture, la pause, la vitesse et les déplacements dans la vidéo.</p>
          </div>
        )}
      </section>

      <section className="grid gap-2 border-t pt-4" aria-labelledby="ann-captions">
        <h2 id="ann-captions" className="font-semibold">Sous-titres pédagogiques</h2>
        {editable && (
          <form className="flex gap-1" onSubmit={(e) => { e.preventDefault(); if (caption.trim()) { p.onAddCaption(caption.trim()); setCaption(''); } }}>
            <Input aria-label="Texte du sous-titre" placeholder={`Texte affiché à ${formatTime(now, false)}`} maxLength={200} value={caption} onChange={(e) => setCaption(e.target.value)} />
            <Button type="submit" variant="outline" size="sm"><Captions />Ajouter</Button>
          </form>
        )}
        {doc.captions.length === 0 ? <p className="text-muted-foreground">Aucun sous-titre.</p> : (
          <ul className="grid gap-2">
            {doc.captions.map((c, i) => {
              const active = now >= c.start && now < c.end;
              return (
                <li key={`${c.start}-${i}`} className={active ? 'rounded-md border border-primary bg-primary/10 p-2' : 'rounded-md border p-2'}>
                  <div className="flex items-start gap-2">
                    <button type="button" className="min-w-0 flex-1 text-left hover:underline" onClick={() => p.onSeek(c.start)}>{c.text}</button>
                    {editable && <button type="button" className="text-destructive" aria-label={`Supprimer le sous-titre ${c.text}`} onClick={() => p.onRemoveCaption(i)}><Trash2 className="size-3.5" /></button>}
                  </div>
                  <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                    <input type="number" aria-label="Début (s)" step={0.1} min={0} disabled={!editable} className="h-7 w-16 rounded border bg-background px-1 tabular-nums" value={c.start}
                      onChange={(e) => p.onUpdateCaption(i, { start: Math.max(0, Number(e.target.value) || 0) })} />
                    <span>→</span>
                    <input type="number" aria-label="Fin (s)" step={0.1} min={0} disabled={!editable} className="h-7 w-16 rounded border bg-background px-1 tabular-nums" value={c.end}
                      onChange={(e) => p.onUpdateCaption(i, { end: Math.max(0, Number(e.target.value) || 0) })} />
                    <span>s</span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
