/**
 * Analyse d'une vidéo de l'équipe (F-VID-02 à 08) : lecteur annoté, éditeur d'images-clés, marqueurs,
 * annotations enregistrées sur le serveur (versionnées), captures PNG et fiches PDF.
 */
import { ArrowLeft, Download, FileText, Film, Image as ImageIcon, Loader2, Plus, Redo2, Save, Trash2, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ApiError, describeError } from '@/api/client';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { commit, createHistory, redo, undo, type History } from '@/engine/tactic/history';
import { exportCanvasPng, exportPdf } from '@/native/exports';
import { ExportVideoDialog } from './ExportVideoDialog';
import { AnnotatedPlayer, type PlayerController } from './AnnotatedPlayer';
import { cn } from '@/lib/utils';
import { useRoster } from '../useRoster';
import { clipsOf } from './gameTags';
import { GameTagPanel, GameTracks } from './GameTagPanel';
import { AnnotationPanel } from './AnnotationPanel';
import { CommentaryPanel } from './CommentaryPanel';
import {
  addCaption, addMarker, addOverlay, docOf, removeCaption, updateCaption, emptyDoc, placeKeyframe, problems, removeKeyframe, removeMarker, removeOverlay, toInput, toOverlays,
  updateOverlay, type AnnotationDoc,
} from './annotationModel';
import { canPlay, formatTime, videoApi, type AnnotationView, type VideoView } from './videoApi';

const DEFAULT_FPS = 30;

export function VideoAnalysisPage() {
  const { videoId = '' } = useParams();
  const [video, setVideo] = useState<VideoView | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [annotations, setAnnotations] = useState<AnnotationView[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  // Annotation ouverte : document avec annuler/rétablir
  const [current, setCurrent] = useState<{ id: string | null; version?: number }>({ id: null });
  const [hist, setHist] = useState<History<AnnotationDoc>>(() => createHistory(emptyDoc()));
  const [saved, setSaved] = useState<AnnotationDoc>(hist.present);
  const lastKey = useRef<string | null>(null);
  const doc = hist.present;
  const dirty = doc !== saved;

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);
  const [now, setNow] = useState(0);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [discard, setDiscard] = useState<(() => void) | null>(null);
  const player = useRef<PlayerController | null>(null);
  const [tab, setTab] = useState<'actions' | 'overlays' | 'sound'>('actions');
  const [commentarySrc, setCommentarySrc] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);

  const { players } = useRoster(video?.teamId);
  // Lecture enchaînée des actions choisies
  const [reel, setReel] = useState<{ clips: ReturnType<typeof clipsOf>; i: number } | null>(null);
  const duration = (video?.durationMs ?? 0) / 1000;

  const editable = video?.editable ?? false;
  const fps = video?.fps ?? DEFAULT_FPS;
  const overlays = useMemo(() => toOverlays(doc), [doc]);
  const commentaryId = doc.commentary.mediaId;

  // Adresse signée du son de commentaire (même mécanisme que la vidéo)
  useEffect(() => {
    let alive = true;
    setCommentarySrc(null);
    if (commentaryId) videoApi.streamUrl(commentaryId).then((r) => alive && setCommentarySrc(r.url)).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [commentaryId]);

  const open = useCallback((a: AnnotationView | null) => {
    const d = a ? docOf(a) : emptyDoc();
    setCurrent(a ? { id: a.id, version: a.version } : { id: null });
    setHist(createHistory(d));
    setSaved(d);
    setSelectedId(null);
    setPlacing(false);
    lastKey.current = null;
  }, []);

  useEffect(() => {
    let alive = true;
    setError(null);
    Promise.all([videoApi.get(videoId), videoApi.annotations(videoId)])
      .then(async ([v, list]) => {
        if (!alive) return;
        setVideo(v);
        setAnnotations(list);
        open(list[0] ?? null);
        if (canPlay(v.contentType)) setSrc((await videoApi.streamUrl(videoId)).url);
      })
      .catch((e) => alive && setError(describeError(e)));
    return () => {
      alive = false;
    };
  }, [videoId, open]);

  /** Changer d'annotation : confirmation si des modifications seraient perdues */
  const guarded = (run: () => void) => {
    if (dirty && editable) setDiscard(() => run);
    else run();
  };

  const apply = useCallback((fn: (d: AnnotationDoc) => AnnotationDoc, coalesce?: string) => {
    setHist((h) => {
      const next = fn(h.present);
      if (next === h.present) return h;
      const merged = coalesce && coalesce === lastKey.current && h.past.length > 0;
      lastKey.current = coalesce ?? null;
      return merged ? { ...h, present: next, future: [] } : commit(h, next);
    });
  }, []);

  const onPlace = useCallback((x: number, y: number, t: number) => {
    if (!selectedId) return;
    apply((d) => placeKeyframe(d, selectedId, x, y, t, 0.5 / fps));
  }, [apply, selectedId, fps]);

  const onTag = useCallback((label: string, color: string) => apply((d) => addMarker(d, player.current?.time() ?? 0, label, color)), [apply]);

  useEffect(() => {
    const clip = reel?.clips[reel.i];
    if (!reel || !clip) return;
    player.current?.seek(clip.from);
    player.current?.play();
    const started = performance.now();
    const id = setInterval(() => {
      // Le saut vers la séquence suivante n'est pas instantané : on laisse la vidéo s'y placer
      if (performance.now() - started < 500 || (player.current?.time() ?? 0) < clip.to) return;
      if (reel.i + 1 < reel.clips.length) setReel({ clips: reel.clips, i: reel.i + 1 });
      else {
        player.current?.pause();
        setReel(null);
      }
    }, 100);
    return () => clearInterval(id);
  }, [reel]);
  const seekTo = (t: number) => { setReel(null); player.current?.seek(t); };

  const save = useCallback(async () => {
    if (!editable) return;
    const issues = problems(doc);
    if (issues.length) {
      setError(issues.join(' '));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const view = current.id
        ? await videoApi.updateAnnotation(current.id, toInput(doc, current.version))
        : await videoApi.createAnnotation(videoId, toInput(doc));
      setAnnotations((l) => [view, ...l.filter((a) => a.id !== view.id)]);
      setCurrent({ id: view.id, version: view.version });
      setSaved(doc);
      setInfo(`« ${view.title} » enregistrée.`);
    } catch (e) {
      setError(e instanceof ApiError && e.code === 'STALE_VERSION'
        ? 'Cette annotation a été modifiée ailleurs entre-temps. Rechargez la page (vos modifications non enregistrées seront perdues).'
        : describeError(e));
    } finally {
      setSaving(false);
    }
  }, [editable, doc, current, videoId]);

  // Clavier : annuler/rétablir/enregistrer (hors champs de saisie)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === 's') { e.preventDefault(); void save(); }
      else if (k === 'z' && !e.shiftKey) { e.preventDefault(); lastKey.current = null; setHist(undo); }
      else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); lastKey.current = null; setHist(redo); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [save]);

  useEffect(() => {
    if (!dirty || !editable) return;
    const onBefore = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', onBefore);
    return () => window.removeEventListener('beforeunload', onBefore);
  }, [dirty, editable]);

  // Exports (F-VID-10 : capture d'image, fiche PDF)
  const exportFrame = async (kind: 'png' | 'pdf') => {
    const c = player.current;
    const canvas = c?.canvas();
    if (!c || !canvas || !video) return;
    c.pause();
    const t = c.time();
    const at = formatTime(t).replace(':', 'm').replace(',', 's');
    try {
      const path = kind === 'png'
        ? await exportCanvasPng(canvas, `${video.title} - ${at}`)
        : await exportPdf({
          title: 'Fiche d\'analyse vidéo', subtitle: video.title,
          pages: [{
            title: `${doc.title} · ${formatTime(t)}`,
            details: [
              `Vidéo : ${video.title} · image ${c.frame()} · zoom ${c.viewport().scale.toLocaleString('fr-FR', { maximumFractionDigits: 2 })}×`,
              ...doc.markers.slice(0, 6).map((m) => `Marqueur ${formatTime(m.t)} : ${m.label}`),
            ],
            image: canvas,
          }],
        }, `${video.title} - fiche ${at}`);
      if (path) setInfo(`Enregistré : ${path}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : describeError(e));
    }
  };

  if (error && !video) {
    return (
      <>
        <PageHeader title="Analyse vidéo" />
        <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>
        <Button asChild variant="outline" className="mt-4"><Link to="/video"><ArrowLeft />Retour aux vidéos</Link></Button>
      </>
    );
  }
  if (!video) return <Card className="grid h-64 place-items-center"><Loader2 className="animate-spin text-muted-foreground" aria-label="Chargement" /></Card>;

  const select = 'h-9 min-w-0 max-w-full rounded-md border border-input bg-background px-2 text-sm';
  return (
    <>
      <PageHeader
        title={video.title}
        description={<>
          {video.durationMs ? formatTime(video.durationMs / 1000, false) : ''}{video.width ? ` · ${video.width}×${video.height}` : ''}{video.fps ? ` · ${video.fps.toLocaleString('fr-FR')} i/s` : ''}
          {dirty && editable && <Badge variant="outline" className="ml-2">Non enregistré</Badge>}
          {!editable && <Badge variant="secondary" className="ml-2">Consultation</Badge>}
        </>}
        actions={<Button asChild variant="ghost" size="sm"><Link to="/video"><ArrowLeft />Vidéos</Link></Button>}
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label className="flex min-w-0 items-center gap-2 text-sm">
          <span className="text-muted-foreground">Annotation</span>
          <select className={select} aria-label="Annotation affichée" value={current.id ?? ''} onChange={(e) => {
            const a = annotations.find((x) => x.id === e.target.value) ?? null;
            guarded(() => open(a));
          }}>
            {current.id === null && <option value="">{doc.title} (nouvelle)</option>}
            {annotations.map((a) => <option key={a.id} value={a.id}>{a.title} · {a.overlays.length} surimpression{a.overlays.length > 1 ? 's' : ''}</option>)}
          </select>
        </label>
        {editable && (
          <>
            <Input aria-label="Titre de l'annotation" className="h-9 w-56" maxLength={120} value={doc.title}
              onChange={(e) => apply((d) => ({ ...d, title: e.target.value }), 'title')} />
            <Button variant="outline" size="sm" onClick={() => guarded(() => open(null))}><Plus />Nouvelle</Button>
          </>
        )}
        {tab === 'overlays' && (
        <label className="flex items-center gap-1.5 text-sm text-muted-foreground" title="Repli prévu au §17 si la courbe lissée s'écarte du mouvement">
          Interpolation
          <select className={select} value={doc.interpolation} disabled={!editable} onChange={(e) => apply((d) => ({ ...d, interpolation: e.target.value as AnnotationDoc['interpolation'] }))}>
            <option value="smooth">Lissée</option>
            <option value="linear">Linéaire</option>
          </select>
        </label>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {editable && (
            <>
              <Button variant="ghost" size="icon" aria-label="Annuler (Ctrl+Z)" disabled={hist.past.length === 0} onClick={() => { lastKey.current = null; setHist(undo); }}><Undo2 /></Button>
              <Button variant="ghost" size="icon" aria-label="Rétablir (Ctrl+Y)" disabled={hist.future.length === 0} onClick={() => { lastKey.current = null; setHist(redo); }}><Redo2 /></Button>
              {current.id && <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setConfirmDelete(true)}><Trash2 />Supprimer</Button>}
            </>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="outline" size="sm" disabled={!src}><Download />Exporter</Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => void exportFrame('png')}><ImageIcon />Image affichée (PNG)</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void exportFrame('pdf')}><FileText />Fiche d'analyse (PDF)</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => { player.current?.pause(); setExportOpen(true); }}><Film />Vidéo annotée…</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {editable && (
            <Button size="sm" disabled={saving || (!dirty && current.id !== null)} onClick={() => void save()}>
              {saving ? <Loader2 className="animate-spin" /> : <Save />}Enregistrer
            </Button>
          )}
        </div>
      </div>

      {(error || info) && (
        <p role={error ? 'alert' : 'status'} className={error ? 'mb-3 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive' : 'mb-3 rounded-md bg-muted px-3 py-2 text-sm'}>
          {error ?? info}
        </p>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div data-theme="dark" className="h-fit min-w-0 rounded-xl border border-white/10 bg-[#071226] p-3 text-foreground shadow-lg">
          {src ? (
            <AnnotatedPlayer src={src} fps={fps} overlays={overlays} interpolation={doc.interpolation} markers={doc.markers}
              selectedId={selectedId} placing={editable && placing && selectedId !== null} onPlace={onPlace} onTime={setNow}
              onError={setError} controllerRef={player}
              commentarySrc={commentarySrc} commentaryOffset={doc.commentary.offset} captions={doc.captions} />
          ) : !canPlay(video.contentType) ? (
            <Card className="grid gap-2 p-6 text-sm">
              <p className="font-medium">Ce lecteur ne lit pas cette vidéo MP4 (H.264).</p>
              <p className="text-muted-foreground">
                Le moteur Chromium de l'application desktop ne contient pas le décodeur H.264. Ouvrez cette vidéo dans le navigateur,
                ou importez-la depuis l'application desktop : elle sera alors convertie en WebM avant l'envoi.
              </p>
            </Card>
          ) : (
            <Card className="grid aspect-video place-items-center"><Loader2 className="animate-spin text-muted-foreground" aria-label="Chargement de la vidéo" /></Card>
          )}
          {src && <GameTracks markers={doc.markers} duration={duration} now={now} onSeek={seekTo} />}
        </div>
        <Card className="p-4 xl:max-h-[calc(100dvh-14rem)] xl:overflow-y-auto">
          <div className="mb-4 grid grid-cols-3 gap-1 rounded-lg bg-muted p-1 text-xs font-semibold" role="tablist" aria-label="Édition">
            {([['actions', `Actions${doc.markers.length ? ` (${doc.markers.length})` : ''}`], ['overlays', 'Dessins'], ['sound', `Son${doc.captions.length > 0 || doc.commentary.mediaId ? ' •' : ''}`]] as const).map(([v, l]) => (
              <button key={v} type="button" role="tab" aria-selected={tab === v} onClick={() => setTab(v)} className={cn('rounded-md px-2 py-2 transition-colors', tab === v ? 'bg-cta text-cta-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>{l}</button>
            ))}
          </div>
          {tab === 'actions' ? (
            <GameTagPanel markers={doc.markers} players={players ?? []} editable={editable && src !== null} now={now} reelIndex={reel ? reel.clips[reel.i]?.index ?? null : null}
              onTag={onTag} onRemove={(i) => apply((d) => removeMarker(d, i))} onSeek={seekTo}
              onReel={(ev) => { const clips = clipsOf(ev, duration); if (clips.length) setReel({ clips, i: 0 }); }} onStopReel={() => { setReel(null); player.current?.pause(); }} />
          ) : tab === 'sound' ? (
            <CommentaryPanel teamId={video.teamId} doc={doc} editable={editable} now={now}
              onCommentary={(c) => apply((d) => ({ ...d, commentary: c }), 'commentary')}
              onAddCaption={(text) => apply((d) => addCaption(d, player.current?.time() ?? now, text))}
              onUpdateCaption={(i, patch) => apply((d) => updateCaption(d, i, patch), `caption-${i}`)}
              onRemoveCaption={(i) => apply((d) => removeCaption(d, i))}
              onSeek={(t) => player.current?.seek(t)} onError={setError} />
          ) : (
          <AnnotationPanel
            doc={doc} editable={editable} selectedId={selectedId} placing={placing} now={now} fps={fps}
            onSelect={(id) => { setSelectedId(id); lastKey.current = null; }}
            onPlacing={setPlacing}
            onAdd={(type) => {
              let id = '';
              apply((d) => { const r = addOverlay(d, type); id = r.doc.overlays[r.doc.overlays.length - 1]?.id ?? ''; return r.doc; });
              setTimeout(() => { if (id) { setSelectedId(id); setPlacing(true); } });
            }}
            onUpdate={(id, patch, coalesce) => apply((d) => updateOverlay(d, id, patch), coalesce)}
            onRemove={(id) => { apply((d) => removeOverlay(d, id)); setSelectedId(null); setPlacing(false); }}
            onRemoveKeyframe={(id, t) => apply((d) => removeKeyframe(d, id, t))}
            onAddMarker={(label) => apply((d) => addMarker(d, player.current?.time() ?? now, label || `Repère ${formatTime(player.current?.time() ?? now, false)}`))}
            onRemoveMarker={(i) => apply((d) => removeMarker(d, i))}
            onSeek={(t) => player.current?.seek(t)}
          />
          )}
        </Card>
      </div>

      {src && (
        <ExportVideoDialog open={exportOpen} onClose={() => setExportOpen(false)} onDone={(path) => { setExportOpen(false); setInfo(`Vidéo annotée enregistrée : ${path}`); }}
          title={`${video.title} - ${doc.title}`} src={src} duration={(video.durationMs ?? 0) / 1000} now={now} fps={fps} overlays={overlays}
          interpolation={doc.interpolation} captions={doc.captions}
          commentary={commentarySrc ? { src: commentarySrc, offset: doc.commentary.offset } : null} />
      )}
      <Dialog open={discard !== null} onOpenChange={(o) => !o && setDiscard(null)}>
        <DialogContent className="max-w-md">
          <DialogTitle>Modifications non enregistrées</DialogTitle>
          <DialogDescription>Les modifications de « {doc.title} » seront perdues.</DialogDescription>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDiscard(null)}>Annuler</Button>
            <Button variant="destructive" onClick={() => { const run = discard; setDiscard(null); run?.(); }}>Continuer sans enregistrer</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent className="max-w-md">
          <DialogTitle>Supprimer « {doc.title} » ?</DialogTitle>
          <DialogDescription>Les surimpressions et marqueurs de cette annotation seront retirés. La vidéo est conservée.</DialogDescription>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirmDelete(false)}>Annuler</Button>
            <Button variant="destructive" onClick={() => {
              setConfirmDelete(false);
              const id = current.id;
              if (!id) return;
              void videoApi.removeAnnotation(id).then(() => {
                const rest = annotations.filter((a) => a.id !== id);
                setAnnotations(rest);
                open(rest[0] ?? null);
              }).catch((e) => setError(describeError(e)));
            }}>Supprimer</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
