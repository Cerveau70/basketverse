/**
 * Module vidéo — bibliothèque de l'équipe (F-VID-01). Import : choix du fichier par le pont (conversion WebM
 * dans l'application desktop si besoin), puis envoi au serveur avec le consentement des joueurs filmés (§17).
 */
import { CheckCircle2, CircleAlert, FileVideo, Loader2, Pencil, Trash2, Upload } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { describeError } from '@/api/client';
import { useCurrentTeam } from '@/auth/session';
import { PlayDiagram } from '@/components/nba/PlayDiagram';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { markUploaded, startVideoImport, useVideoImports, type VideoImportItem } from '@/native/videoImports';
import { useField } from './library/PlayPreview';
import { drillSteps } from './training/sessionPlan';
import { VideoThumb } from './video/VideoThumb';
import { formatBytes, formatTime, videoApi, type Usage, type VideoView } from './video/videoApi';

function UploadDialog({ item, teamId, onClose, onDone }: { item: VideoImportItem; teamId: string; onClose: () => void; onDone: (v: VideoView) => void }) {
  const m = item.metadata;
  const [title, setTitle] = useState(m.name.replace(/\.[a-z0-9]+$/i, ''));
  const [consent, setConsent] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!consent) {
      setError('Cochez la case de consentement pour envoyer la vidéo.');
      return;
    }
    setError(null);
    setProgress(0);
    abort.current = new AbortController();
    try {
      // Le fichier (ou sa conversion WebM) est relu depuis l'adresse locale de l'import, puis envoyé en flux.
      const blob = await (await fetch(m.url ?? '')).blob();
      const webm = m.transcoded || /\.webm$/i.test(m.name) || blob.type === 'video/webm';
      const v = await videoApi.upload(teamId, blob, webm ? 'video/webm' : 'video/mp4', {
        title: title.trim() || m.name, fileName: m.name, consent, durationMs: m.durationMs, width: m.width, height: m.height, fps: m.fps,
      }, setProgress, abort.current.signal);
      markUploaded(item.id, v.id);
      onDone(v);
    } catch (err) {
      setProgress(null);
      setError(describeError(err));
    }
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) { abort.current?.abort(); onClose(); } }}>
      <DialogContent className="max-w-lg">
        <DialogTitle>Envoyer la vidéo à l'équipe</DialogTitle>
        <DialogDescription>
          {m.name} · {formatBytes(m.sizeBytes)}{m.durationMs ? ` · ${formatTime(m.durationMs / 1000, false)}` : ''}
          {m.transcoded ? ' · convertie en WebM' : ''}
        </DialogDescription>
        <form onSubmit={(e) => void submit(e)} className="grid gap-4" noValidate>
          <div className="grid gap-1.5">
            <Label htmlFor="up-title">Titre</Label>
            <Input id="up-title" maxLength={160} value={title} disabled={progress !== null} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 accent-[var(--primary)]" checked={consent} disabled={progress !== null}
              onChange={(e) => setConsent(e.target.checked)} />
            <span>Les joueurs filmés (ou leurs représentants légaux pour les mineurs) ont donné leur accord pour l'utilisation de cette vidéo par l'équipe.</span>
          </label>
          {progress !== null && (
            <div className="grid gap-1">
              <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Envoi de la vidéo" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
                <div className="h-full bg-primary transition-[width]" style={{ width: `${Math.round(progress * 100)}%` }} />
              </div>
              <p className="text-xs text-muted-foreground">{progress < 1 ? `Envoi : ${Math.round(progress * 100)} %` : 'Enregistrement sur le serveur…'}</p>
            </div>
          )}
          {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => { abort.current?.abort(); onClose(); }}>Annuler</Button>
            <Button type="submit" disabled={progress !== null}>{progress !== null ? <Loader2 className="animate-spin" /> : <Upload />}Envoyer</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PendingImport({ item, onSend }: { item: VideoImportItem; onSend: () => void }) {
  const m = item.metadata;
  return (
    <li className="flex items-center gap-3 rounded-lg border p-3">
      {m.status === 'ready' && <CheckCircle2 className="size-5 shrink-0 text-success" aria-hidden="true" />}
      {m.status === 'processing' && <Loader2 className="size-5 shrink-0 animate-spin text-primary motion-reduce:animate-none" aria-hidden="true" />}
      {m.status === 'failed' && <CircleAlert className="size-5 shrink-0 text-destructive" aria-hidden="true" />}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{m.name}</span>
        <span className="block text-xs text-muted-foreground">
          {m.status === 'processing' ? `Conversion pour le lecteur de l'application : ${Math.round(item.progress * 100)} %`
            : m.status === 'failed' ? item.message ?? 'Échec de l\'import'
              : `${formatBytes(m.sizeBytes)}${m.width ? ` · ${m.width}×${m.height}` : ''}${m.transcoded ? ' · convertie en WebM' : ''}`}
        </span>
        {m.status === 'processing' && (
          <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={`Conversion de ${m.name}`}
            aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(item.progress * 100)}>
            <span className="block h-full bg-primary transition-[width]" style={{ width: `${Math.round(item.progress * 100)}%` }} />
          </span>
        )}
      </span>
      {m.status === 'ready' && <Button size="sm" onClick={onSend}><Upload />Envoyer à l'équipe</Button>}
    </li>
  );
}

export function VideoPage() {
  const { team, can } = useCurrentTeam();
  const navigate = useNavigate();
  const imports = useVideoImports((s) => s.items);
  const busy = useVideoImports((s) => s.busy);
  const importError = useVideoImports((s) => s.error);
  const [videos, setVideos] = useState<VideoView[] | null>(null);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState<VideoImportItem | null>(null);
  const [renaming, setRenaming] = useState<VideoView | null>(null);
  const [deleting, setDeleting] = useState<VideoView | null>(null);
  const canWrite = can('MEDIA_WRITE');
  const field = useField(team?.sport.code);
  const intro = useMemo(() => drillSteps(['three_point']), []);

  const reload = useCallback(async () => {
    if (!team) return;
    try {
      setVideos(await videoApi.list(team.id));
      if (canWrite) setUsage(await videoApi.usage(team.id));
    } catch (e) {
      setError(describeError(e));
    }
  }, [team, canWrite]);
  useEffect(() => {
    void reload();
  }, [reload]);

  const pending = imports.filter((i) => !i.uploadedAs);
  const importVideo = async () => {
    const id = await startVideoImport();
    const item = useVideoImports.getState().items.find((i) => i.id === id);
    if (item?.metadata.status === 'ready') setSending(item);
  };

  if (!team) return <PageHeader title="Analyse vidéo" description="Aucune équipe sélectionnée." />;

  return (
    <>
      <PageHeader
        title="Analyse vidéo"
        description="Taguez les actions du match, enchaînez les séquences et dessinez sur l'image"
        actions={canWrite && (
          <Button onClick={() => void importVideo()} disabled={busy}>
            {busy ? <Loader2 className="animate-spin motion-reduce:animate-none" /> : <Upload />}Importer une vidéo
          </Button>
        )}
      />

      {(error || importError) && <p role="alert" className="mb-4 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error ?? importError}</p>}

      {canWrite && pending.length > 0 && (
        <Card className="mb-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><FileVideo className="size-5 text-primary" />Imports en cours</CardTitle>
            <CardDescription>MP4 (H.264) ou WebM. Dans l'application desktop, les vidéos que le lecteur embarqué ne lit pas sont d'abord converties en WebM.</CardDescription>
          </CardHeader>
          <CardContent><ul className="grid gap-2">{pending.map((i) => <PendingImport key={i.id} item={i} onSend={() => setSending(i)} />)}</ul></CardContent>
        </Card>
      )}

      {usage && (
        <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <span>Espace vidéo : {formatBytes(usage.usedBytes)} sur {formatBytes(usage.quotaBytes)}</span>
          <span aria-hidden="true" className="h-1.5 w-40 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-chart-1" style={{ width: `${Math.max(1, Math.min(100, (usage.usedBytes / Math.max(1, usage.quotaBytes)) * 100))}%` }} /></span>
          <span>{formatBytes(usage.maxFileBytes)} au plus par fichier</span>
        </div>
      )}

      {videos === null ? (
        <Card className="grid h-40 place-items-center"><Loader2 className="animate-spin text-muted-foreground" aria-label="Chargement" /></Card>
      ) : videos.length === 0 ? (
        <section data-theme="dark" className="grid overflow-hidden rounded-xl bg-[#071226] text-white shadow-lg lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <div className="flex flex-col items-start justify-center gap-4 p-6 sm:p-8">
            <h2 className="text-3xl font-black uppercase leading-none tracking-tight sm:text-4xl">Aucune vidéo pour l'instant</h2>
            <p className="text-white/85">{canWrite ? 'Importez un match ou une séance : vous taguez les actions pendant la lecture, puis vous enchaînez les séquences avec l\'équipe.' : 'Les vidéos partagées par l\'encadrement apparaîtront ici.'}</p>
            {canWrite && (
              <>
                <ol className="grid gap-2 text-sm">{['Importer la vidéo, au format MP4 ou WebM', 'Taguer tirs, rebonds et interceptions, par joueur', 'Revoir les séquences filtrées et dessiner dessus'].map((x, i) => <li key={x} className="flex items-center gap-3"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-nba-blue text-sm font-black">{i + 1}</span>{x}</li>)}</ol>
                <Button className="bg-nba-red text-white hover:bg-nba-red/90" onClick={() => void importVideo()} disabled={busy}><Upload />Importer une vidéo</Button>
              </>
            )}
          </div>
          {field && <PlayDiagram steps={intro} field={field} mode="HALF" playing className="h-full" />}
        </section>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {videos.map((v) => (
            <li key={v.id}>
              <Card className="group relative h-full overflow-hidden transition-all duration-200 hover:-translate-y-1 hover:shadow-xl motion-reduce:hover:translate-y-0">
                <Link to={`/video/${v.id}`} className="block rounded-t-xl focus-visible:outline-2 focus-visible:outline-ring">
                  <VideoThumb video={v} />
                  <span className="block px-4 pt-3">
                    <span className="block truncate text-lg font-black uppercase tracking-tight">{v.title}</span>
                    <span className="block text-xs text-muted-foreground">Ajoutée le {new Date(v.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}{v.height ? ` · ${v.height}p` : ''} · {formatBytes(v.sizeBytes)}</span>
                  </span>
                </Link>
                <div className="flex min-h-13 items-center gap-2 px-4 pb-3 pt-2">
                  <Badge variant={v.annotationCount ? 'default' : 'secondary'}>{v.annotationCount ? `${v.annotationCount} analyse${v.annotationCount > 1 ? 's' : ''}` : 'À analyser'}</Badge>
                  {v.editable && (
                    <span className="ml-auto flex gap-1">
                      <Button variant="ghost" size="icon" aria-label={`Renommer ${v.title}`} onClick={() => setRenaming(v)}><Pencil /></Button>
                      <Button variant="ghost" size="icon" className="text-destructive" aria-label={`Supprimer ${v.title}`} onClick={() => setDeleting(v)}><Trash2 /></Button>
                    </span>
                  )}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      {sending && (
        <UploadDialog item={sending} teamId={team.id} onClose={() => setSending(null)}
          onDone={(v) => { setSending(null); void reload(); navigate(`/video/${v.id}`); }} />
      )}

      <Dialog open={renaming !== null} onOpenChange={(o) => !o && setRenaming(null)}>
        <DialogContent className="max-w-md">
          <DialogTitle>Renommer la vidéo</DialogTitle>
          <DialogDescription>{renaming?.originalName ?? ''}</DialogDescription>
          <form className="grid gap-4" onSubmit={(e) => {
            e.preventDefault();
            const title = String(new FormData(e.currentTarget).get('title') ?? '').trim();
            if (!renaming || !title) return;
            void videoApi.rename(renaming.id, title).then(() => { setRenaming(null); void reload(); }).catch((err) => setError(describeError(err)));
          }}>
            <Input name="title" aria-label="Titre" maxLength={160} defaultValue={renaming?.title} />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setRenaming(null)}>Annuler</Button>
              <Button type="submit">Enregistrer</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={deleting !== null} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent className="max-w-md">
          <DialogTitle>Supprimer « {deleting?.title} » ?</DialogTitle>
          <DialogDescription>La vidéo et ses annotations ne seront plus accessibles ; le fichier est effacé du serveur.</DialogDescription>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleting(null)}>Annuler</Button>
            <Button variant="destructive" onClick={() => {
              const v = deleting;
              setDeleting(null);
              if (v) void videoApi.remove(v.id).then(reload).catch((err) => setError(describeError(err)));
            }}>Supprimer</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
