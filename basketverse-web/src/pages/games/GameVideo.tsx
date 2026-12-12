/**
 * Lien match ↔ vidéo (F-MAT-05) : vidéo du match, marqueurs d'événements (tir, perte de balle…) avec saut direct
 * au moment, et saisie d'événements au temps de la vidéo pendant le visionnage.
 */
import { Film, Loader2, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { describeError } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { formatTime, videoApi, type VideoView } from '../video/videoApi';
import { eventLabel, matchApi, type MatchStats } from './matchApi';

export function GameVideo({ data, teamId, onChange, onError }: { data: MatchStats; teamId: string; onChange: (d: MatchStats) => void; onError: (m: string | null) => void }) {
  const [videos, setVideos] = useState<VideoView[] | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [time, setTime] = useState(0);
  const [player, setPlayer] = useState<string | null>(data.roster.find((p) => p.available)?.id ?? null);
  const [busy, setBusy] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const edit = data.canEdit && data.played;
  const c = data.catalog;

  useEffect(() => {
    if (edit) videoApi.list(teamId).then(setVideos).catch(() => setVideos([]));
  }, [teamId, edit]);
  useEffect(() => {
    setSrc(null);
    if (data.video) videoApi.streamUrl(data.video.mediaId).then((r) => setSrc(r.url)).catch((e) => onError(describeError(e)));
  }, [data.video, onError]);

  const name = (id: string | null) => (id ? data.roster.find((p) => p.id === id)?.label ?? data.players.find((x) => x.player.id === id)?.player.label ?? '' : 'Équipe');
  const markers = data.events.filter((e) => e.videoT != null).sort((a, b) => a.videoT! - b.videoT!);
  const duration = data.video?.durationMs ? data.video.durationMs / 1000 : video.current?.duration || 0;
  const seek = (t: number) => { if (video.current) { video.current.currentTime = Math.max(0, t - 2); void video.current.play().catch(() => undefined); } };
  const tag = async (type: string, made: boolean | null) => {
    setBusy(true);
    onError(null);
    try {
      await matchApi.addEvent(data.gameId, { playerId: player, type, made, videoT: Math.round((video.current?.currentTime ?? 0) * 100) / 100 });
      onChange(await matchApi.stats(data.gameId));
    } catch (e) { onError(describeError(e)); } finally { setBusy(false); }
  };

  return (
    <div className="grid gap-4">
      {edit && (
        <Card>
          <CardContent className="flex flex-wrap items-center gap-2 pt-6">
            <Film className="size-4 text-muted-foreground" />
            <label className="text-sm" htmlFor="game-video">Vidéo du match</label>
            <select id="game-video" className="h-9 min-w-64 rounded-md border border-input bg-background px-2 text-sm" value={data.video?.mediaId ?? ''}
              onChange={(e) => void matchApi.video(data.gameId, e.target.value || null).then(onChange).catch((x) => onError(describeError(x)))}>
              <option value="">Aucune</option>
              {(videos ?? []).map((v) => <option key={v.id} value={v.id}>{v.title}</option>)}
            </select>
            {videos && videos.length === 0 && <span className="text-sm text-muted-foreground">Aucune vidéo : importez-la dans <Link to="/video" className="text-primary hover:underline">Analyse vidéo</Link>.</span>}
          </CardContent>
        </Card>
      )}
      {!data.video ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">Aucune vidéo associée à ce match.</Card>
      ) : (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem] [&>*]:min-w-0">
          <Card className="overflow-hidden">
            <div className="bg-black">
              {src ? <video ref={video} src={src} controls className="aspect-video w-full" onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)} aria-label={`Vidéo : ${data.video.title}`} />
                : <div className="grid aspect-video place-items-center"><Loader2 className="animate-spin text-white/70" aria-label="Chargement" /></div>}
            </div>
            {/* Frise des marqueurs */}
            <div className="relative mx-3 my-3 h-6 rounded bg-muted" aria-label="Marqueurs d'événements">
              {duration > 0 && markers.map((m) => (
                <button key={m.id} type="button" onClick={() => seek(m.videoT!)} title={`${formatTime(m.videoT!, false)} · ${name(m.playerId)} — ${eventLabel(c, m.type, m.made)}`}
                  aria-label={`Aller à ${formatTime(m.videoT!, false)} : ${eventLabel(c, m.type, m.made)}`}
                  className={cn('absolute top-0.5 h-5 w-1.5 -translate-x-1/2 rounded-sm', m.made === true ? 'bg-success' : m.made === false ? 'bg-foreground' : 'bg-primary')}
                  style={{ left: `${(m.videoT! / duration) * 100}%` }} />
              ))}
              {duration > 0 && <span className="pointer-events-none absolute top-0 h-6 w-0.5 bg-destructive" style={{ left: `${(time / duration) * 100}%` }} />}
            </div>
            {edit && (
              <CardContent className="grid gap-2 border-t pt-3">
                <p className="text-sm">Saisir à <span className="font-mono">{formatTime(time, false)}</span> pour
                  <select aria-label="Joueur" className="ml-2 h-8 rounded-md border border-input bg-background px-2 text-sm" value={player ?? ''} onChange={(e) => setPlayer(e.target.value || null)}>
                    {data.roster.filter((p) => p.available).map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                    <option value="">Équipe</option>
                  </select>
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {c.scoring.map((s) => (
                    <span key={s.code} className="inline-flex gap-1">
                      <Button size="sm" className="h-8" disabled={busy || !src} onClick={() => void tag(s.code, true)}>{s.shortLabel} ✓</Button>
                      <Button size="sm" variant="outline" className="h-8" disabled={busy || !src} onClick={() => void tag(s.code, false)}>{s.shortLabel} ✗</Button>
                    </span>
                  ))}
                  {c.counters.map((k) => <Button key={k.code} size="sm" variant="secondary" className="h-8" disabled={busy || !src} onClick={() => void tag(k.code, null)}>{k.label}</Button>)}
                </div>
              </CardContent>
            )}
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Événements de la vidéo</CardTitle>
              <CardDescription>{markers.length} marqueur(s) · cliquez pour revoir l’action.</CardDescription>
            </CardHeader>
            <CardContent className="max-h-[28rem] overflow-y-auto">
              <ul className="grid gap-1 text-sm">
                {markers.map((m) => (
                  <li key={m.id} className="flex items-center gap-2">
                    <button type="button" className="flex min-w-0 flex-1 items-center gap-2 rounded px-1 py-0.5 text-left hover:bg-muted" onClick={() => seek(m.videoT!)}>
                      <span className="font-mono text-xs text-muted-foreground">{formatTime(m.videoT!, false)}</span>
                      <span className="truncate">{name(m.playerId)} — {eventLabel(c, m.type, m.made)}</span>
                    </button>
                    {edit && <Button size="icon" variant="ghost" className="size-7 text-destructive" aria-label="Supprimer l'événement"
                      onClick={() => void matchApi.removeEvent(m.id).then(() => matchApi.stats(data.gameId)).then(onChange).catch((e) => onError(describeError(e)))}><Trash2 /></Button>}
                  </li>
                ))}
                {markers.length === 0 && <li className="text-muted-foreground">Aucun événement saisi sur la vidéo.</li>}
              </ul>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
