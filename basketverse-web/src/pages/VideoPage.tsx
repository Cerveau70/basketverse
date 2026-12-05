import { CheckCircle2, CircleAlert, FileVideo, Loader2, Upload } from 'lucide-react';
import { MockNotice } from '@/components/MockNotice';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { startVideoImport, useVideoImports, type VideoImportItem } from '@/native/videoImports';
import { VideoPrototype } from '@/prototypes/video/VideoPrototype';
import '@/prototypes/prototypes.css';

function duration(ms?: number): string {
  if (!ms) return '—';
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h} h ${String(m).padStart(2, '0')} min` : `${m}:${sec}`;
}

function size(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} Go`;
  return `${Math.max(1, Math.round(bytes / 1024 ** 2))} Mo`;
}

function ImportRow({ item, selected, onSelect }: { item: VideoImportItem; selected: boolean; onSelect: () => void }) {
  const m = item.metadata;
  const ready = m.status === 'ready';
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        disabled={!ready}
        aria-current={selected ? 'true' : undefined}
        className={cn(
          'flex w-full items-center gap-3 rounded-lg border p-3 text-left transition-colors',
          selected ? 'border-primary bg-primary/5' : 'hover:bg-muted/50',
          !ready && 'cursor-default',
        )}
      >
        {m.status === 'ready' && <CheckCircle2 className="size-5 shrink-0 text-success" aria-hidden="true" />}
        {m.status === 'processing' && <Loader2 className="size-5 shrink-0 animate-spin text-primary motion-reduce:animate-none" aria-hidden="true" />}
        {m.status === 'failed' && <CircleAlert className="size-5 shrink-0 text-destructive" aria-hidden="true" />}
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{m.name}</span>
          <span className="block text-xs text-muted-foreground">
            {duration(m.durationMs)} · {m.width && m.height ? `${m.width}×${m.height}` : 'résolution inconnue'} · {size(m.sizeBytes)}
            {m.videoCodec ? ` · ${m.videoCodec.toUpperCase()}` : ''}
          </span>
          {m.status === 'processing' && (
            <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={`Conversion de ${m.name}`}
              aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(item.progress * 100)}>
              <span className="block h-full bg-primary transition-[width]" style={{ width: `${Math.round(item.progress * 100)}%` }} />
            </span>
          )}
          {m.status === 'failed' && <span className="block text-xs text-destructive">{item.message ?? 'Échec de l’import'}</span>}
        </span>
        {m.status === 'processing' && <span className="text-sm tabular-nums text-muted-foreground">{Math.round(item.progress * 100)} %</span>}
        {m.transcoded && ready && <Badge variant="secondary">converti en WebM</Badge>}
      </button>
    </li>
  );
}

/**
 * Module vidéo — import (F-VID-01) et lecteur annoté avec exports (F-VID-10), phase 5.
 * La bibliothèque persistante et l'éditeur d'annotations arrivent en phase 6a.
 */
export function VideoPage() {
  const items = useVideoImports((s) => s.items);
  const selectedId = useVideoImports((s) => s.selectedId);
  const busy = useVideoImports((s) => s.busy);
  const error = useVideoImports((s) => s.error);
  const select = useVideoImports((s) => s.select);

  return (
    <>
      <PageHeader
        title="Analyse vidéo"
        description="Import MP4 ou WebM, surimpressions synchronisées, zoom pendant la lecture, captures et fiches PDF"
        actions={
          <Button onClick={() => void startVideoImport()} disabled={busy}>
            {busy ? <Loader2 className="animate-spin motion-reduce:animate-none" /> : <Upload />}
            Importer une vidéo
          </Button>
        }
      />
      <MockNotice phase="phase 6a (S11–S18)">
        Les vidéos importées sont disponibles pendant la session. La bibliothèque enregistrée sur le serveur et l’éditeur d’annotations arrivent avec le module complet.
      </MockNotice>

      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <Card className="self-start">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><FileVideo className="size-5 text-primary" />Vidéos importées</CardTitle>
            <CardDescription>MP4 (H.264) ou WebM, 8 Go au plus. Dans l’application, les vidéos que le lecteur embarqué ne lit pas sont converties en WebM.</CardDescription>
          </CardHeader>
          <CardContent>
            {error && <p role="alert" className="mb-3 rounded-md bg-destructive/10 p-2 text-sm text-destructive">{error}</p>}
            {items.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucune vidéo pour l’instant. Le lecteur affiche la démo synthétique.</p>
            ) : (
              <ul className="space-y-2">
                {items.map((i) => <ImportRow key={i.id} item={i} selected={i.id === selectedId} onSelect={() => select(i.id)} />)}
              </ul>
            )}
          </CardContent>
        </Card>
        <div className="min-w-0">
          <VideoPrototype title="Lecteur" showImport={false} />
        </div>
      </div>
    </>
  );
}
