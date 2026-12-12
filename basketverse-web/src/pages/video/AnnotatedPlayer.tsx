/**
 * Lecteur vidéo annoté (F-VID-02 à 08), issu du prototype J0 :
 *  - horloge unique : la vidéo et les surimpressions sont peintes dans le même canvas, au temps de l'image affichée ;
 *  - zoom (molette, rectangle, pincement, jusqu'à 8×) et panoramique sans interrompre la lecture ;
 *  - lecture, pause, image par image, avance/retour, vitesse 0,25× à 2×, boucle A–B, marqueurs temporels ;
 *  - mode édition : un clic pose une image-clé à l'instant de l'image affichée (F-VID-08) ;
 *  - piste de commentaire calée sur l'horloge de la vidéo et sous-titres pédagogiques peints dans l'image (F-VID-09).
 */
import { Crosshair, Maximize, Mic, MicOff, Minus, Pause, Play, Plus, Repeat, SkipBack, SkipForward, StepBack, StepForward, ZoomIn } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { bridge } from '@/bridge/client';
import type { Overlay } from '@/engine/overlay';
import { renderCaptions } from '@/engine/renderCaptions';
import { renderOverlays } from '@/engine/renderOverlays';
import { pathUntil, type Interpolation } from '@/engine/timeline';
import { clampViewport, containRect, IDENTITY, MAX_ZOOM, mediaToScreen, panBy, screenToMedia, zoomAt, zoomToRect, type Rect, type Viewport } from '@/engine/viewport';
import { cn } from '@/lib/utils';
import { captionsAt, commentaryTime } from './annotationModel';
import { formatTime, type Caption, type Marker } from './videoApi';

/** Écart toléré entre la vidéo et le commentaire avant recalage (secondes). */
const AUDIO_DRIFT = 0.15;

export const SPEEDS = [0.25, 0.5, 0.75, 1, 1.5, 2] as const;

export interface PlayerController {
  seek: (t: number) => void;
  play: () => void;
  pause: () => void;
  time: () => number;
  frame: () => number;
  canvas: () => HTMLCanvasElement | null;
  viewport: () => Viewport;
}

type Gesture =
  | { kind: 'pan'; lastX: number; lastY: number; moved: boolean; x0: number; y0: number }
  | { kind: 'rect'; x0: number; y0: number; x1: number; y1: number }
  | { kind: 'pinch'; d0: number; vp0: Viewport; mx: number; my: number }
  | null;

interface Props {
  src: string;
  fps: number;
  overlays: readonly Overlay[];
  interpolation: Interpolation;
  markers: readonly Marker[];
  /** Surimpression en cours d'édition : ses images-clés sont affichées */
  selectedId?: string | null | undefined;
  /** Mode édition : un clic sur l'image pose une image-clé */
  placing?: boolean | undefined;
  onPlace?: ((x: number, y: number, t: number) => void) | undefined;
  onTime?: ((t: number) => void) | undefined;
  onError?: ((message: string) => void) | undefined;
  controllerRef?: MutableRefObject<PlayerController | null> | undefined;
  /** Adresse signée du son de commentaire (F-VID-09) */
  commentarySrc?: string | null | undefined;
  /** Décalage du commentaire : il commence à cet instant de la vidéo */
  commentaryOffset?: number | undefined;
  captions?: readonly Caption[] | undefined;
}

function Tip({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function AnnotatedPlayer({ src, fps, overlays, interpolation, markers, selectedId, placing, onPlace, onTime, onError, controllerRef,
  commentarySrc, commentaryOffset = 0, captions = [] }: Props) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [commentaryOn, setCommentaryOn] = useState(true);
  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const vpRef = useRef<Viewport>(IDENTITY);
  const stageSize = useRef({ width: 0, height: 0 });
  const contentRef = useRef<Rect>({ x: 0, y: 0, width: 0, height: 0 });
  const frameTimeRef = useRef<number | null>(null);
  const gestureRef = useRef<Gesture>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const loopRef = useRef<{ a: number | null; b: number | null }>({ a: null, b: null });
  const stepTargetRef = useRef<number | null>(null);

  // Données lues par la boucle de rendu sans la relancer
  const live = useRef({ overlays, interpolation, selectedId, fps, onTime, captions, commentaryOffset, commentaryOn });
  live.current = { ...live.current, overlays, interpolation, selectedId, fps, onTime, captions, commentaryOffset, commentaryOn };

  const [rate, setRate] = useState(1);
  const [rectMode, setRectMode] = useState(false);
  const [rectPreview, setRectPreview] = useState<Rect | null>(null);
  const [loop, setLoop] = useState<{ a: number | null; b: number | null }>({ a: null, b: null });
  const [hud, setHud] = useState({ t: 0, duration: 0, playing: false, zoom: 1, frame: 0 });
  loopRef.current = loop;

  const setViewport = useCallback((next: Viewport) => {
    vpRef.current = clampViewport(next, stageSize.current, contentRef.current);
  }, []);
  const resetView = useCallback(() => setViewport(IDENTITY), [setViewport]);
  const currentTime = () => frameTimeRef.current ?? videoRef.current?.currentTime ?? 0;

  // Mesure de la scène et du rectangle « contain » de la vidéo
  useEffect(() => {
    const stage = stageRef.current;
    const video = videoRef.current;
    if (!stage || !video) return;
    const measure = () => {
      const { width, height } = stage.getBoundingClientRect();
      stageSize.current = { width, height };
      contentRef.current = containRect(width, height, video.videoWidth, video.videoHeight);
      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = window.devicePixelRatio || 1;
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }
      vpRef.current = clampViewport(vpRef.current, stageSize.current, contentRef.current);
    };
    const ro = new ResizeObserver(measure);
    ro.observe(stage);
    video.addEventListener('loadedmetadata', measure);
    const onErr = () => onError?.('Lecture impossible : format non pris en charge par ce lecteur ou fichier indisponible.');
    video.addEventListener('error', onErr);
    measure();
    return () => {
      ro.disconnect();
      video.removeEventListener('loadedmetadata', measure);
      video.removeEventListener('error', onErr);
    };
  }, [src, onError]);

  // Horloge unique et boucle de rendu
  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!video || !canvas || !ctx) return;
    let raf = 0;
    let vfc = 0;
    const hasVfc = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
    const onFrame: VideoFrameRequestCallback = (_now, meta) => {
      frameTimeRef.current = meta.mediaTime;
      vfc = video.requestVideoFrameCallback(onFrame);
    };
    if (hasVfc) vfc = video.requestVideoFrameCallback(onFrame);
    const onSeeking = () => {
      frameTimeRef.current = null;
    };
    video.addEventListener('seeking', onSeeking);
    const hasVideoFrame = typeof VideoFrame !== 'undefined';
    let lastHud = 0;

    const draw = (now: number) => {
      const { overlays: ovs, interpolation: interp, selectedId: sel, fps: f } = live.current;
      const vp = vpRef.current;
      const content = contentRef.current;
      const dpr = window.devicePixelRatio || 1;
      let t = frameTimeRef.current ?? video.currentTime;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && content.width > 0) {
        ctx.setTransform(dpr * vp.scale, 0, 0, dpr * vp.scale, dpr * vp.tx, dpr * vp.ty);
        ctx.imageSmoothingQuality = 'high';
        if (hasVideoFrame) {
          let frame: VideoFrame | null = null;
          try {
            frame = new VideoFrame(video);
            t = frame.timestamp / 1e6;
            ctx.drawImage(frame, content.x, content.y, content.width, content.height);
          } catch {
            ctx.drawImage(video, content.x, content.y, content.width, content.height);
          } finally {
            frame?.close();
          }
        } else {
          ctx.drawImage(video, content.x, content.y, content.width, content.height);
        }
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderOverlays(ctx, ovs, t, vp, content, interp, 0.5 / f);

      // Édition : trajectoire complète et images-clés de la surimpression choisie
      const selected = sel ? ovs.find((o) => o.id === sel) : undefined;
      if (selected && selected.keyframes.length > 0) {
        const last = selected.keyframes[selected.keyframes.length - 1]!.t;
        const ghost = pathUntil(selected.keyframes, last, 1 / 30, interp).map((p) => mediaToScreen(vp, content, p.x, p.y));
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ghost.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.stroke();
        ctx.setLineDash([]);
        for (const k of selected.keyframes) {
          const s = mediaToScreen(vp, content, k.x, k.y);
          const current = Math.abs(k.t - t) <= 0.5 / f;
          ctx.fillStyle = current ? '#0ea5e9' : '#ffffff';
          ctx.strokeStyle = '#000';
          ctx.lineWidth = 1.5;
          ctx.fillRect(s.x - 4, s.y - 4, 8, 8);
          ctx.strokeRect(s.x - 4, s.y - 4, 8, 8);
        }
        ctx.restore();
      }

      // Sous-titres pédagogiques : peints dans l'image (présents dans les captures et fiches PDF)
      const caps = captionsAt(live.current.captions, t);
      renderCaptions(ctx, caps.map((c) => c.text), canvas.width / dpr, canvas.height / dpr);

      // Piste de commentaire : suit lecture, pause, déplacement et vitesse de la vidéo
      const audio = audioRef.current;
      if (audio && audio.readyState >= 1) {
        const target = live.current.commentaryOn ? commentaryTime(t, live.current.commentaryOffset, audio.duration) : null;
        if (target === null || video.paused || video.seeking) {
          if (!audio.paused) audio.pause();
          if (target !== null && Math.abs(audio.currentTime - target) > AUDIO_DRIFT) audio.currentTime = target;
        } else {
          if (audio.playbackRate !== video.playbackRate) audio.playbackRate = video.playbackRate;
          if (Math.abs(audio.currentTime - target) > AUDIO_DRIFT) audio.currentTime = target;
          if (audio.paused) void audio.play().catch(() => undefined);
        }
      }

      // Boucle A–B
      const { a, b } = loopRef.current;
      if (a !== null && b !== null && b > a && !video.paused && t >= b) video.currentTime = a;

      if (now - lastHud > 100) {
        lastHud = now;
        setHud({ t, duration: Number.isFinite(video.duration) ? video.duration : 0, playing: !video.paused, zoom: vp.scale, frame: Math.round(t * f) });
        live.current.onTime?.(t);
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      if (hasVfc) video.cancelVideoFrameCallback(vfc);
      video.removeEventListener('seeking', onSeeking);
    };
  }, [src]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = rate;
  }, [rate, src]);

  // ---- Commandes
  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) void v.play();
    else v.pause();
  }, []);

  const stepFrame = useCallback((dir: 1 | -1) => {
    const v = videoRef.current;
    if (!v) return;
    v.pause();
    const f = live.current.fps;
    // Appuis rapprochés : on part de l'image visée par le déplacement précédent, encore en cours
    const base = v.seeking && stepTargetRef.current !== null ? stepTargetRef.current : (frameTimeRef.current ?? v.currentTime);
    const current = Math.floor(base * f + 1e-6);
    // Viser le milieu de l'image cible évite d'atterrir sur l'image précédente par arrondi.
    const target = Math.min(v.duration || Infinity, Math.max(0, (current + dir + 0.5) / f));
    stepTargetRef.current = target;
    v.currentTime = target;
  }, []);

  const seek = useCallback((t: number) => {
    const v = videoRef.current;
    if (v) v.currentTime = Math.min(v.duration || Infinity, Math.max(0, t));
  }, []);

  const zoomCenter = useCallback((factor: number) => {
    const { width, height } = stageSize.current;
    setViewport(zoomAt(vpRef.current, width / 2, height / 2, factor));
  }, [setViewport]);

  const changeRate = useCallback((dir: 1 | -1) => {
    setRate((r) => SPEEDS[Math.min(SPEEDS.length - 1, Math.max(0, SPEEDS.indexOf(r as (typeof SPEEDS)[number]) + dir))] ?? r);
  }, []);

  if (controllerRef) {
    controllerRef.current = {
      seek,
      play: () => void videoRef.current?.play().catch(() => undefined),
      pause: () => videoRef.current?.pause(),
      time: currentTime,
      frame: () => Math.round(currentTime() * live.current.fps),
      canvas: () => canvasRef.current,
      viewport: () => vpRef.current,
    };
  }

  // ---- Gestes : molette, panoramique, rectangle, pincement, pose d'images-clés
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = stage.getBoundingClientRect();
      setViewport(zoomAt(vpRef.current, e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0015)));
    };
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, [setViewport]);

  const local = (e: React.PointerEvent) => {
    const r = stageRef.current?.getBoundingClientRect();
    return { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as Element).setPointerCapture(e.pointerId);
    stageRef.current?.focus();
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
      gestureRef.current = { kind: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), vp0: vpRef.current, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
      setRectPreview(null);
    } else if (rectMode || e.shiftKey) {
      gestureRef.current = { kind: 'rect', x0: p.x, y0: p.y, x1: p.x, y1: p.y };
    } else {
      gestureRef.current = { kind: 'pan', lastX: p.x, lastY: p.y, moved: false, x0: p.x, y0: p.y };
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    const g = gestureRef.current;
    if (!g) return;
    if (g.kind === 'pan') {
      const moved = g.moved || Math.hypot(p.x - g.x0, p.y - g.y0) > 4;
      // En édition, un clic pose une image-clé : on ne déplace la vue qu'après un vrai glisser
      if (moved && (!placing || g.moved || Math.hypot(p.x - g.x0, p.y - g.y0) > 8)) setViewport(panBy(vpRef.current, p.x - g.lastX, p.y - g.lastY));
      gestureRef.current = { ...g, lastX: p.x, lastY: p.y, moved };
    } else if (g.kind === 'rect') {
      const next = { ...g, x1: p.x, y1: p.y };
      gestureRef.current = next;
      setRectPreview({ x: Math.min(next.x0, next.x1), y: Math.min(next.y0, next.y1), width: Math.abs(next.x1 - next.x0), height: Math.abs(next.y1 - next.y0) });
    } else if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      setViewport(panBy(zoomAt(g.vp0, g.mx, g.my, d / g.d0), mx - g.mx, my - g.my));
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    const g = gestureRef.current;
    if (g?.kind === 'rect' && rectPreview) {
      setViewport(zoomToRect(vpRef.current, stageSize.current, rectPreview));
      setRectMode(false);
    }
    if (g?.kind === 'pan' && !g.moved && placing && onPlace && e.type === 'pointerup') {
      const m = screenToMedia(vpRef.current, contentRef.current, g.x0, g.y0);
      if (m.x >= 0 && m.x <= 1 && m.y >= 0 && m.y <= 1) {
        videoRef.current?.pause();
        onPlace(m.x, m.y, currentTime());
      }
    }
    setRectPreview(null);
    gestureRef.current = pointers.current.size > 0 && g?.kind === 'pinch'
      ? (() => {
          const [rest] = [...pointers.current.values()];
          return rest ? ({ kind: 'pan', lastX: rest.x, lastY: rest.y, moved: true, x0: rest.x, y0: rest.y } as const) : null;
        })()
      : null;
  };

  // ---- Clavier (le lecteur doit avoir le focus) et raccourcis des menus JavaFX relayés par le pont
  const onKeyDown = (e: React.KeyboardEvent) => {
    const PAN = 40;
    const actions: Record<string, () => void> = {
      ' ': togglePlay,
      k: togglePlay,
      ',': () => stepFrame(-1),
      '.': () => stepFrame(1),
      '+': () => zoomCenter(1.25),
      '=': () => zoomCenter(1.25),
      '-': () => zoomCenter(0.8),
      '0': resetView,
      ArrowLeft: () => (e.shiftKey ? setViewport(panBy(vpRef.current, PAN, 0)) : seek(currentTime() - 5)),
      ArrowRight: () => (e.shiftKey ? setViewport(panBy(vpRef.current, -PAN, 0)) : seek(currentTime() + 5)),
      ArrowUp: () => setViewport(panBy(vpRef.current, 0, PAN)),
      ArrowDown: () => setViewport(panBy(vpRef.current, 0, -PAN)),
    };
    const action = actions[e.key];
    if (action) {
      e.preventDefault();
      action();
    }
  };

  useEffect(() => bridge.onEvent((e) => {
    if (e.type !== 'system.event') return;
    if (e.payload.type === 'suspend') videoRef.current?.pause();
    if (e.payload.type !== 'shortcut') return;
    const actions: Record<string, () => void> = {
      'video-reset-zoom': resetView,
      'video-play-pause': togglePlay,
      'video-prev-frame': () => stepFrame(-1),
      'video-next-frame': () => stepFrame(1),
      'video-slower': () => changeRate(-1),
      'video-faster': () => changeRate(1),
    };
    actions[e.payload.shortcut ?? '']?.();
  }), [resetView, togglePlay, stepFrame, changeRate]);

  const setA = () => setLoop((l) => ({ a: currentTime(), b: l.b !== null && l.b > currentTime() ? l.b : null }));
  const setB = () => setLoop((l) => ({ a: l.a ?? 0, b: currentTime() }));
  const loopOn = loop.a !== null && loop.b !== null && loop.b > loop.a;
  const pct = (t: number) => `${hud.duration ? Math.min(100, (t / hud.duration) * 100) : 0}%`;

  return (
    <div className="grid gap-2">
      <div
        ref={stageRef}
        tabIndex={0}
        role="application"
        aria-label="Lecteur vidéo. Espace : lecture ou pause. Virgule et point : image par image. Flèches : 5 secondes. Plus et moins : zoom. Zéro : plan général."
        className={cn('relative aspect-video w-full touch-none select-none overflow-hidden rounded-lg border bg-black outline-none focus-visible:ring-2 focus-visible:ring-ring',
          placing ? 'cursor-crosshair' : rectMode ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing')}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={() => !placing && resetView()}
      >
        <video ref={videoRef} key={src} src={src} className="pointer-events-none absolute left-0 top-0 size-0.5 opacity-0" muted playsInline preload="auto" crossOrigin="anonymous" />
        <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 size-full" aria-hidden="true" />
        {commentarySrc && <audio ref={audioRef} key={commentarySrc} src={commentarySrc} preload="auto" crossOrigin="anonymous" className="hidden" />}
        {rectPreview && (
          <div className="pointer-events-none absolute border-2 border-dashed border-primary bg-primary/10"
            style={{ left: rectPreview.x, top: rectPreview.y, width: rectPreview.width, height: rectPreview.height }} />
        )}
        <div className="pointer-events-none absolute right-2 top-2 flex gap-1.5 font-mono text-xs text-white">
          {placing && <span className="rounded bg-primary px-2 py-0.5 text-primary-foreground">Édition : cliquez pour poser une image-clé</span>}
          <span className="rounded bg-black/65 px-2 py-0.5">{hud.zoom.toLocaleString('fr-FR', { maximumFractionDigits: 2 })}×</span>
          <span className="rounded bg-black/65 px-2 py-0.5">image {hud.frame}</span>
        </div>
      </div>

      {/* Barre temporelle : position, marqueurs et segment en boucle */}
      <div className="relative h-8">
        <div className="absolute inset-x-0 top-3.5 h-1.5 rounded-full bg-muted" />
        {loopOn && <div className="absolute top-3.5 h-1.5 rounded-full bg-sky-500/50" style={{ left: pct(loop.a!), width: `calc(${pct(loop.b!)} - ${pct(loop.a!)})` }} />}
        <div className="absolute top-3.5 h-1.5 rounded-full bg-primary" style={{ width: pct(hud.t) }} />
        <input type="range" aria-label="Position" min={0} max={hud.duration || 0} step={0.001} value={Math.min(hud.t, hud.duration || 0)}
          onChange={(e) => seek(Number(e.target.value))} className="absolute inset-0 w-full cursor-pointer opacity-0" />
        {markers.map((m, i) => (
          <button key={`${m.t}-${i}`} type="button" title={`${m.label} · ${formatTime(m.t)}`} aria-label={`Marqueur ${m.label} à ${formatTime(m.t)}`}
            onClick={() => seek(m.t)} className="absolute top-0 h-3 w-2 -translate-x-1/2 rounded-sm border border-black/40"
            style={{ left: pct(m.t), background: m.color ?? '#facc15' }} />
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-1.5" role="toolbar" aria-label="Commandes de lecture">
        <Tip label="Reculer de 5 s (←)"><Button variant="outline" size="icon" aria-label="Reculer de 5 secondes" onClick={() => seek(currentTime() - 5)}><SkipBack /></Button></Tip>
        <Tip label="Image précédente (,)"><Button variant="outline" size="icon" aria-label="Image précédente" onClick={() => stepFrame(-1)}><StepBack /></Button></Tip>
        <Tip label="Lecture / pause (Espace)">
          <Button size="icon" aria-label={hud.playing ? 'Pause' : 'Lecture'} onClick={togglePlay}>{hud.playing ? <Pause /> : <Play />}</Button>
        </Tip>
        <Tip label="Image suivante (.)"><Button variant="outline" size="icon" aria-label="Image suivante" onClick={() => stepFrame(1)}><StepForward /></Button></Tip>
        <Tip label="Avancer de 5 s (→)"><Button variant="outline" size="icon" aria-label="Avancer de 5 secondes" onClick={() => seek(currentTime() + 5)}><SkipForward /></Button></Tip>
        <span className="mx-1 font-mono text-sm tabular-nums text-muted-foreground">{formatTime(hud.t)} / {formatTime(hud.duration)}</span>
        <label className="flex items-center gap-1 text-sm text-muted-foreground">
          Vitesse
          <select className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground" value={rate} onChange={(e) => setRate(Number(e.target.value))}>
            {SPEEDS.map((s) => <option key={s} value={s}>{s.toLocaleString('fr-FR')}×</option>)}
          </select>
        </label>
        <span className="mx-1 h-6 w-px bg-border" />
        <Tip label="Début de la boucle à la position actuelle"><Button variant="outline" size="sm" onClick={setA}>A</Button></Tip>
        <Tip label="Fin de la boucle à la position actuelle"><Button variant="outline" size="sm" onClick={setB}>B</Button></Tip>
        <Tip label={loopOn ? `Boucle ${formatTime(loop.a!)} → ${formatTime(loop.b!)} : cliquer pour l'arrêter` : 'Boucle sur un segment : posez A puis B'}>
          <Button variant={loopOn ? 'default' : 'ghost'} size="icon" aria-label="Arrêter la boucle" aria-pressed={loopOn} disabled={!loopOn} onClick={() => setLoop({ a: null, b: null })}><Repeat /></Button>
        </Tip>
        <span className="mx-1 h-6 w-px bg-border" />
        <Tip label="Dézoomer (−)"><Button variant="outline" size="icon" aria-label="Dézoomer" onClick={() => zoomCenter(0.8)}><Minus /></Button></Tip>
        <Tip label="Zoomer (+)"><Button variant="outline" size="icon" aria-label="Zoomer" onClick={() => zoomCenter(1.25)}><Plus /></Button></Tip>
        <Tip label="Zoomer sur une zone (ou Maj + glisser)">
          <Button variant={rectMode ? 'default' : 'outline'} size="icon" aria-label="Zoomer sur une zone" aria-pressed={rectMode} onClick={() => setRectMode((m) => !m)}><ZoomIn /></Button>
        </Tip>
        <Tip label="Plan général (0)"><Button variant="outline" size="icon" aria-label="Plan général" disabled={hud.zoom <= 1.001} onClick={resetView}><Maximize /></Button></Tip>
        <span className="text-xs text-muted-foreground">jusqu'à {MAX_ZOOM}×</span>
        {commentarySrc && (
          <>
            <span className="mx-1 h-6 w-px bg-border" />
            <Tip label={commentaryOn ? 'Couper le commentaire' : 'Écouter le commentaire'}>
              <Button variant={commentaryOn ? 'default' : 'outline'} size="icon" aria-label="Commentaire audio" aria-pressed={commentaryOn} onClick={() => setCommentaryOn((v) => !v)}>
                {commentaryOn ? <Mic /> : <MicOff />}
              </Button>
            </Tip>
          </>
        )}
        {placing && <span className="ml-auto flex items-center gap-1 text-xs text-primary"><Crosshair className="size-3.5" />Pose d'images-clés</span>}
      </div>
    </div>
  );
}
