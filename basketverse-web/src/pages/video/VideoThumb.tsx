/** Vignette : une image de la vidéo, lue en sourdine au survol. Adresse signée demandée quand la carte devient visible. */
import { Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { canPlay, formatTime, videoApi, type VideoView } from './videoApi';

export function VideoThumb({ video: v }: { video: VideoView }) {
  const box = useRef<HTMLDivElement>(null);
  const el = useRef<HTMLVideoElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const poster = Math.min(8, ((v.durationMs ?? 4000) / 1000) * 0.2);
  useEffect(() => {
    const node = box.current;
    if (!node || !canPlay(v.contentType)) return;
    let alive = true;
    const load = () => void videoApi.streamUrl(v.id).then((r) => alive && setSrc(r.url)).catch(() => undefined);
    if (typeof IntersectionObserver === 'undefined') {
      load();
      return () => { alive = false; };
    }
    const io = new IntersectionObserver((l) => { if (l.some((x) => x.isIntersecting)) { io.disconnect(); load(); } }, { rootMargin: '100px' });
    io.observe(node);
    return () => { alive = false; io.disconnect(); };
  }, [v.id, v.contentType]);
  const stop = () => {
    const x = el.current;
    if (!x) return;
    x.pause();
    x.currentTime = poster;
  };
  return (
    <div ref={box} className="relative aspect-video overflow-hidden bg-gradient-to-br from-[#071226] to-nba-blue" onPointerEnter={() => void el.current?.play().catch(() => undefined)} onPointerLeave={stop}>
      {src && <video ref={el} src={src} muted loop playsInline preload="metadata" aria-hidden="true" tabIndex={-1} onLoadedMetadata={(e) => { e.currentTarget.currentTime = poster; }} onSeeked={() => setReady(true)}
        className={`size-full object-cover transition-opacity duration-300 ${ready ? 'opacity-100' : 'opacity-0'}`} />}
      <span aria-hidden="true" className="absolute left-1/2 top-1/2 grid size-14 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-nba-red/90 text-white shadow-lg transition-opacity group-hover:opacity-0"><Play className="size-6 translate-x-0.5 fill-current" /></span>
      {v.durationMs && <span className="absolute bottom-2 right-2 rounded bg-black/80 px-1.5 py-0.5 text-xs font-bold tabular-nums text-white">{formatTime(v.durationMs / 1000, false)}</span>}
    </div>
  );
}
