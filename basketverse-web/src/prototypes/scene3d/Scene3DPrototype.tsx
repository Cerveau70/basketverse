import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

interface GlInfo {
  webgl2: boolean;
  renderer: string;
  fps: number;
}

/**
 * Prototype J0 — vérifie que Chromium embarqué (JCEF) exécute une scène WebGL :
 * terrain, lignes, ballon animé. Respecte « réduire les animations » (F-IMM-05).
 */
export function Scene3DPrototype() {
  const hostRef = useRef<HTMLDivElement>(null);
  const [info, setInfo] = useState<GlInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: !reduced, powerPreference: 'high-performance' });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'WebGL indisponible');
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, reduced ? 1 : 2));
    renderer.shadowMap.enabled = !reduced;
    host.appendChild(renderer.domElement);

    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererName = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
    const webgl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0b0b0c');
    scene.fog = new THREE.Fog('#0b0b0c', 30, 60);
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
    camera.position.set(0, 14, 22);
    camera.lookAt(0, 0, 0);

    // Parquet (28 × 15 m) et lignes principales
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(28, 15), new THREE.MeshStandardMaterial({ color: '#b8742f', roughness: 0.55 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
    const lineMat = new THREE.LineBasicMaterial({ color: '#ffffff' });
    const addLine = (pts: THREE.Vector3[]) => scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineMat));
    const y = 0.01;
    addLine([new THREE.Vector3(-14, y, -7.5), new THREE.Vector3(14, y, -7.5), new THREE.Vector3(14, y, 7.5), new THREE.Vector3(-14, y, 7.5), new THREE.Vector3(-14, y, -7.5)]);
    addLine([new THREE.Vector3(0, y, -7.5), new THREE.Vector3(0, y, 7.5)]);
    const circle = new THREE.EllipseCurve(0, 0, 1.8, 1.8).getPoints(64).map((p) => new THREE.Vector3(p.x, y, p.y));
    addLine(circle);
    for (const side of [-1, 1]) {
      const arc = new THREE.EllipseCurve(side * 12.425, 0, 6.75, 6.75, Math.PI / 2, (3 * Math.PI) / 2, side < 0).getPoints(64).map((p) => new THREE.Vector3(p.x, y, p.y));
      addLine(arc);
    }

    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.6, 48, 32), new THREE.MeshStandardMaterial({ color: '#ff7a00', roughness: 0.6 }));
    ball.castShadow = true;
    scene.add(ball);

    scene.add(new THREE.HemisphereLight('#ffffff', '#222222', 1.2));
    const sun = new THREE.DirectionalLight('#ffffff', 2);
    sun.position.set(6, 18, 8);
    sun.castShadow = true;
    scene.add(sun);

    const resize = () => {
      const { width, height } = host.getBoundingClientRect();
      renderer.setSize(width, height, false);
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      camera.aspect = width / Math.max(1, height);
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    resize();

    let frames = 0;
    let last = performance.now();
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = (now - start) / 1000;
      if (!reduced) {
        ball.position.set(Math.cos(t * 0.6) * 9, 0.6 + Math.abs(Math.sin(t * 3)) * 3, Math.sin(t * 0.6) * 4.5);
        ball.rotation.x += 0.05;
      } else {
        ball.position.set(0, 0.6, 0);
      }
      renderer.render(scene, camera);
      frames++;
      if (now - last >= 1000) {
        setInfo({ webgl2, renderer: rendererName, fps: Math.round((frames * 1000) / (now - last)) });
        frames = 0;
        last = now;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    setInfo({ webgl2, renderer: rendererName, fps: 0 });

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return (
    <section className="proto" aria-label="Prototype scène 3D">
      <header className="proto__head">
        <div>
          <h2>Scène WebGL — compatibilité Chromium embarqué</h2>
          <p className="muted">Critère J0 : cette scène doit s'afficher dans JCEF sous Windows, macOS et Linux.</p>
        </div>
      </header>
      <div ref={hostRef} className="scene3d" />
      <dl className="facts" data-testid="gl-info">
        <div><dt>WebGL 2</dt><dd>{error ? 'Échec' : info?.webgl2 ? 'Oui' : info ? 'Non (WebGL 1)' : '…'}</dd></div>
        <div><dt>Processeur graphique</dt><dd>{error ?? info?.renderer ?? '…'}</dd></div>
        <div><dt>Fluidité</dt><dd>{info ? `${info.fps} i/s` : '…'}</dd></div>
      </dl>
    </section>
  );
}
