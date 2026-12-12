import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Overlay, OverlayDocument } from '../../engine/overlay';
import { renderOverlays } from '../../engine/renderOverlays';
import type { Interpolation } from '../../engine/timeline';
import {
  clampViewport, containRect, IDENTITY, MAX_ZOOM, panBy, zoomAt, zoomToRect,
  type Rect, type Viewport,
} from '../../engine/viewport';
import { bridge } from '../../bridge/client';
import { BridgeError } from '../../bridge/protocol';
import { exportCanvasPng, exportPdf } from '../../native/exports';
import { selectedReadyVideo, startVideoImport, useVideoImports } from '../../native/videoImports';

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.5, 2] as const;
const DEMO_SRC = { mp4: './demo/demo.mp4', webm: './demo/demo.webm', overlays: './demo/demo-overlays.json' };

interface Hud {
  t: number;
  duration: number;
  playing: boolean;
  zoom: number;
  renderFps: number;
  dropped: number;
  frame: number;
}

type Gesture =
  | { kind: 'pan'; lastX: number; lastY: number }
  | { kind: 'rect'; x0: number; y0: number; x1: number; y1: number }
  | { kind: 'pinch'; d0: number; vp0: Viewport; mx: number; my: number }
  | null;

/**
 * Prototype J0 — vidéo annotée :
 *  - horloge unique = temps de l'image vidéo présentée (requestVideoFrameCallback) ;
 *  - surimpressions dessinées sur canvas dans le même référentiel que la vidéo ;
 *  - zoom (molette, rectangle, pincement) et panoramique sans interrompre la lecture.
 */
export function VideoPrototype({ title = 'Vidéo annotée : synchronisation et zoom', showImport = true }: { title?: string; showImport?: boolean } = {}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const vpRef = useRef<Viewport>(IDENTITY);
  const stageSize = useRef({ width: 0, height: 0 });
  const contentRef = useRef<Rect>({ x: 0, y: 0, width: 0, height: 0 });
  /** Temps de l'image réellement affichée ; null tant qu'aucune image n'a été présentée depuis le dernier seek. */
  const frameTimeRef = useRef<number | null>(null);
  const overlaysRef = useRef<readonly Overlay[]>([]);
  const interpRef = useRef<Interpolation>('smooth');
  const fpsRef = useRef(30);
  const gestureRef = useRef<Gesture>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());

  // Source : la vidéo importée sélectionnée (prête), sinon la démo synthétique du J0.
  const imported = useVideoImports(selectedReadyVideo);
  const importState = { busy: useVideoImports((s) => s.busy), error: useVideoImports((s) => s.error) };
  const pending = useVideoImports((s) => s.items.find((i) => i.id === s.selectedId && i.metadata.status === 'processing') ?? null);
  const source = useMemo<{ src?: string; mp4?: string; webm?: string; name: string; fps?: number }>(
    () =>
      imported?.metadata.url
        ? { src: imported.metadata.url, name: imported.metadata.name, ...(imported.metadata.fps ? { fps: imported.metadata.fps } : {}) }
        : { ...DEMO_SRC, name: 'Séquence de test' },
    [imported?.metadata.url, imported?.metadata.name, imported?.metadata.fps],
  );
  const [exportMsg, setExportMsg] = useState<string | null>(null);
  // Message d'export lié à la vidéo affichée : effacé quand la source change.
  useEffect(() => setExportMsg(null), [source]);
  const [rate, setRate] = useState(1);
  const [interp, setInterp] = useState<Interpolation>('smooth');
  const [rectMode, setRectMode] = useState(false);
  const [rectPreview, setRectPreview] = useState<Rect | null>(null);
  const [hud, setHud] = useState<Hud>({ t: 0, duration: 0, playing: false, zoom: 1, renderFps: 0, dropped: 0, frame: 0 });

  interpRef.current = interp;

  // Chargement des surimpressions de démonstration
  useEffect(() => {
    if (source.name !== 'Séquence de test') {
      overlaysRef.current = [];
      fpsRef.current = source.fps ?? 30;
      return;
    }
    let cancelled = false;
    fetch(DEMO_SRC.overlays)
      .then((r) => r.json() as Promise<OverlayDocument>)
      .then((doc) => {
        if (cancelled) return;
        overlaysRef.current = doc.overlays;
        fpsRef.current = doc.fps ?? 30;
      })
      .catch((e: unknown) => console.error('[video] surimpressions indisponibles', e));
    return () => {
      cancelled = true;
    };
  }, [source.name]);

  const setViewport = useCallback((next: Viewport) => {
    vpRef.current = clampViewport(next, stageSize.current, contentRef.current);
  }, []);

  const resetView = useCallback(() => setViewport(IDENTITY), [setViewport]);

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
    measure();
    return () => {
      ro.disconnect();
      video.removeEventListener('loadedmetadata', measure);
    };
  }, [source]);

  // Horloge unique + boucle de rendu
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
    let frames = 0;
    let lastFpsAt = performance.now();
    let renderFps = 0;
    let lastHudAt = 0;
    let lastT = -1;

    /**
     * Horloge unique : l'image vidéo et ses surimpressions sont dessinées dans le MÊME canvas,
     * avec pour temps l'horodatage de l'image elle-même. Si le compositeur affichait la vidéo
     * dans une couche séparée, il pourrait la présenter une image avant le canvas (mesuré au J0).
     */
    const loop = (now: number) => {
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
      renderOverlays(ctx, overlaysRef.current, t, vp, content, interpRef.current, 0.5 / fpsRef.current);
      lastT = t;

      frames++;
      if (now - lastFpsAt >= 1000) {
        renderFps = Math.round((frames * 1000) / (now - lastFpsAt));
        frames = 0;
        lastFpsAt = now;
      }
      if (now - lastHudAt > 100) {
        lastHudAt = now;
        const q = video.getVideoPlaybackQuality?.();
        setHud({
          t,
          duration: Number.isFinite(video.duration) ? video.duration : 0,
          playing: !video.paused,
          zoom: vp.scale,
          renderFps,
          dropped: q?.droppedVideoFrames ?? 0,
          frame: Math.round(t * fpsRef.current),
        });
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    // Point d'observation pour les tests de synchronisation automatisés (prototype uniquement)
    (window as unknown as Record<string, unknown>).__bvVideo = {
      state: () => ({ t: lastT, vp: vpRef.current, content: contentRef.current, stage: stageSize.current }),
      setViewport: (v: Viewport) => setViewport(v),
      video,
    };

    return () => {
      cancelAnimationFrame(raf);
      if (hasVfc) video.cancelVideoFrameCallback(vfc);
      video.removeEventListener('seeking', onSeeking);
    };
  }, [source, setViewport]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = rate;
  }, [rate]);

  // ---- Commandes de lecture ----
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
    const fps = fpsRef.current;
    const current = Math.round((frameTimeRef.current ?? v.currentTime) * fps);
    // Viser le milieu de l'image cible évite d'atterrir sur l'image précédente par arrondi.
    v.currentTime = Math.min(v.duration || Infinity, Math.max(0, (current + dir + 0.5) / fps));
  }, []);

  const seek = useCallback((t: number) => {
    const v = videoRef.current;
    if (v) v.currentTime = t;
  }, []);

  const zoomCenter = useCallback(
    (factor: number) => {
      const { width, height } = stageSize.current;
      setViewport(zoomAt(vpRef.current, width / 2, height / 2, factor));
    },
    [setViewport],
  );

  // ---- Gestes : molette, panoramique, rectangle, pincement ----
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
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
      gestureRef.current = { kind: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), vp0: vpRef.current, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
      setRectPreview(null);
    } else if (rectMode || e.shiftKey) {
      gestureRef.current = { kind: 'rect', x0: p.x, y0: p.y, x1: p.x, y1: p.y };
    } else {
      gestureRef.current = { kind: 'pan', lastX: p.x, lastY: p.y };
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    const g = gestureRef.current;
    if (!g) return;
    if (g.kind === 'pan') {
      setViewport(panBy(vpRef.current, p.x - g.lastX, p.y - g.lastY));
      gestureRef.current = { kind: 'pan', lastX: p.x, lastY: p.y };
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
    setRectPreview(null);
    gestureRef.current = pointers.current.size > 0 && g?.kind === 'pinch'
      ? (() => {
          const [rest] = [...pointers.current.values()];
          return rest ? ({ kind: 'pan', lastX: rest.x, lastY: rest.y } as const) : null;
        })()
      : null;
  };

  // ---- Clavier (relayé plus tard par JavaFX, §12) ----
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
      ArrowLeft: () => (e.shiftKey ? setViewport(panBy(vpRef.current, PAN, 0)) : seek(Math.max(0, hud.t - 1))),
      ArrowRight: () => (e.shiftKey ? setViewport(panBy(vpRef.current, -PAN, 0)) : seek(hud.t + 1)),
      ArrowUp: () => setViewport(panBy(vpRef.current, 0, PAN)),
      ArrowDown: () => setViewport(panBy(vpRef.current, 0, -PAN)),
    };
    const action = actions[e.key];
    if (action) {
      e.preventDefault();
      action();
    }
  };

  // Raccourcis des menus natifs JavaFX relayés par le pont (§12)
  useEffect(
    () =>
      bridge.onEvent((e) => {
        if (e.type !== 'system.event') return;
        // Fenêtre réduite : la lecture s'arrête (événement « suspend » envoyé par JavaFX).
        if (e.payload.type === 'suspend') videoRef.current?.pause();
        if (e.payload.type !== 'shortcut') return;
        const actions: Record<string, () => void> = {
          'video-reset-zoom': resetView,
          'video-play-pause': togglePlay,
          'video-prev-frame': () => stepFrame(-1),
          'video-next-frame': () => stepFrame(1),
          'video-slower': () => setRate((r) => SPEEDS[Math.max(0, SPEEDS.indexOf(r as (typeof SPEEDS)[number]) - 1)] ?? r),
          'video-faster': () => setRate((r) => SPEEDS[Math.min(SPEEDS.length - 1, SPEEDS.indexOf(r as (typeof SPEEDS)[number]) + 1)] ?? r),
          'export-png': () => void exportsRef.current.png(),
          'export-pdf': () => void exportsRef.current.pdf(),
        };
        actions[e.payload.shortcut ?? '']?.();
      }),
    [resetView, togglePlay, stepFrame],
  );

  // ---- Exports (F-VID-10 : capture d'image ; fiche PDF) ----
  const runExport = async (kind: 'png' | 'pdf') => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;
    video.pause();
    const base = source.name.replace(/\.[a-z0-9]+$/i, '');
    const at = fmt(frameTimeRef.current ?? video.currentTime).replace(':', 'm').replace('.', 's');
    try {
      const saved =
        kind === 'png'
          ? await exportCanvasPng(canvas, `${base} - ${at}`)
          : await exportPdf(
              {
                title: 'Fiche d\'analyse vidéo',
                subtitle: source.name,
                pages: [{
                  title: `${base} · ${fmt(frameTimeRef.current ?? video.currentTime)}`,
                  details: [
                    `Vidéo : ${source.name}`,
                    `Position : ${fmt(frameTimeRef.current ?? video.currentTime)} (image ${hud.frame}) · zoom ${vpRef.current.scale.toFixed(2)}×`,
                  ],
                  image: canvas,
                }],
              },
              `${base} - fiche ${at}`,
            );
      setExportMsg(saved ? `Enregistré : ${saved}` : null);
    } catch (e) {
      setExportMsg(e instanceof BridgeError ? `Export impossible : ${e.message}` : 'Export impossible');
    }
  };
  const exportsRef = useRef({ png: () => runExport('png'), pdf: () => runExport('pdf') });
  exportsRef.current = { png: () => runExport('png'), pdf: () => runExport('pdf') };

  const fmt = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`;

  return (
    <section className="proto" aria-label="Prototype vidéo annotée">
      <header className="proto__head">
        <div>
          <h2>{title}</h2>
          <p className="muted">Source : {source.name}. Molette ou pincement pour zoomer, glisser pour déplacer, Maj + glisser pour zoomer sur une zone, double-clic pour revenir au plan général.</p>
        </div>
        <div className="proto__actions">
          {showImport && (
            <button type="button" className="btn" disabled={importState.busy} onClick={() => void startVideoImport()}>
              {importState.busy ? 'Analyse…' : 'Importer une vidéo…'}
            </button>
          )}
          <button type="button" className="btn" onClick={() => void runExport('png')}>Capture PNG</button>
          <button type="button" className="btn" onClick={() => void runExport('pdf')}>Fiche PDF</button>
        </div>
      </header>

      {(importState.error || pending || exportMsg) && (
        <p className="proto__status" role="status">
          {importState.error ?? (pending ? `Conversion de « ${pending.metadata.name} » : ${Math.round(pending.progress * 100)} %` : exportMsg)}
        </p>
      )}

      <div
        ref={stageRef}
        className={`stage ${rectMode ? 'stage--rect' : ''}`}
        tabIndex={0}
        role="application"
        aria-label="Lecteur vidéo. Espace : lecture ou pause. Virgule et point : image par image. Plus et moins : zoom. Zéro : plan général."
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={resetView}
      >
        <video ref={videoRef} key={source.src ?? source.mp4 ?? source.webm} className="stage__video" muted playsInline preload="auto" loop crossOrigin="anonymous" {...(source.src ? { src: source.src } : {})}>
          {source.webm && <source src={source.webm} type="video/webm" />}
          {source.mp4 && <source src={source.mp4} type="video/mp4" />}
        </video>
        <canvas ref={canvasRef} className="stage__overlay" aria-hidden="true" />
        {rectPreview && (
          <div className="stage__rect" style={{ left: rectPreview.x, top: rectPreview.y, width: rectPreview.width, height: rectPreview.height }} />
        )}
        <div className="stage__hud" aria-live="off">
          <span>{hud.zoom.toFixed(2)}×</span>
          <span>{hud.renderFps} i/s</span>
          <span>image {hud.frame}</span>
          <span title="Images vidéo perdues par le décodeur">perdues : {hud.dropped}</span>
        </div>
      </div>

      <div className="toolbar" role="toolbar" aria-label="Commandes de lecture">
        <button type="button" className="btn btn--icon" onClick={() => stepFrame(-1)} aria-label="Image précédente">⏮</button>
        <button type="button" className="btn btn--primary" onClick={togglePlay}>{hud.playing ? 'Pause' : 'Lecture'}</button>
        <button type="button" className="btn btn--icon" onClick={() => stepFrame(1)} aria-label="Image suivante">⏭</button>
        <input
          className="seek"
          type="range"
          min={0}
          max={hud.duration || 0}
          step={0.001}
          value={Math.min(hud.t, hud.duration || 0)}
          onChange={(e) => seek(Number(e.target.value))}
          aria-label="Position"
        />
        <span className="mono">{fmt(hud.t)} / {fmt(hud.duration)}</span>
        <label className="field">
          Vitesse
          <select value={rate} onChange={(e) => setRate(Number(e.target.value))}>
            {SPEEDS.map((s) => <option key={s} value={s}>{s}×</option>)}
          </select>
        </label>
        <span className="sep" />
        <button type="button" className="btn btn--icon" onClick={() => zoomCenter(0.8)} aria-label="Dézoomer">−</button>
        <button type="button" className="btn btn--icon" onClick={() => zoomCenter(1.25)} aria-label="Zoomer">+</button>
        <button type="button" className={`btn ${rectMode ? 'btn--active' : ''}`} aria-pressed={rectMode} onClick={() => setRectMode((m) => !m)}>Zone</button>
        <button type="button" className="btn" onClick={resetView} disabled={hud.zoom === 1}>Plan général</button>
        <label className="field" title="Repli prévu au §17 si la synchronisation lissée dérive">
          Interpolation
          <select value={interp} onChange={(e) => setInterp(e.target.value as Interpolation)}>
            <option value="smooth">Lissée</option>
            <option value="linear">Linéaire</option>
          </select>
        </label>
        <span className="muted small">max {MAX_ZOOM}×</span>
      </div>
    </section>
  );
}
