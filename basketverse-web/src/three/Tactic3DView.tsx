/**
 * Vue 3D réaliste d'un système de jeu (F-IMM-02 : terrain 3D et replay 3D d'une séquence tactique).
 * Mêmes données et même moteur d'animation que la vue de dessus (F-TAC-07) : les positions viennent de
 * frameAt ; la 3D ajoute la hauteur du ballon, l'orientation et la foulée des joueurs. Lecture seule :
 * l'édition reste dans la vue 2D (F-TAC-01). Qualité selon le mode dégradé (F-IMM-05).
 */
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { CourtMode } from '@/engine/tactic/court';
import type { FieldSpec, TacticDrawing, TacticElement, TacticStep } from '@/engine/tactic/model';
import { isLine, isZone } from '@/engine/tactic/model';
import { denseOf, frameAt } from '@/engine/tactic/playback';
import { partialPath, screenBar, zigzag } from '@/engine/tactic/paths';
import { cn } from '@/lib/utils';
import { useSceneQuality } from '@/theme/motion';
import { Arena, type Detail } from './Arena';
import { Athlete, type Target } from './Athlete';
import { BALL_RADIUS, ballHeight, ballState, toWorld, type BallState } from './scene3d';
import { ballTexture } from './textures';
import { radioGroup } from '@/lib/radioGroup';

const TEAM = '#ff7a00';
const OPPONENT = '#1f2937';

export type CameraPreset = 'tribune' | 'panier' | 'dessus' | 'terrain' | 'ballon';
const PRESETS: { id: CameraPreset; label: string }[] = [
  { id: 'tribune', label: 'Tribune' },
  { id: 'panier', label: 'Derrière le panier' },
  { id: 'dessus', label: 'Vue du dessus' },
  { id: 'terrain', label: 'Hauteur joueur' },
  { id: 'ballon', label: 'Suivre le ballon' },
];

interface Props {
  field: FieldSpec;
  mode: CourtMode;
  step: TacticStep;
  next?: TacticStep | undefined;
  u: number;
  animating: boolean;
}

/** Position de caméra et point visé pour un préréglage ; le demi-terrain vise le panier de droite. */
function presetPose(p: CameraPreset, f: FieldSpec, mode: CourtMode): { pos: THREE.Vector3; target: THREE.Vector3 } {
  const L = f.lengthM, W = f.widthM;
  const cx = mode === 'HALF' ? L / 4 : 0;
  switch (p) {
    case 'panier': return { pos: new THREE.Vector3(L / 2 + 6.5, 6.5, 0), target: new THREE.Vector3(L / 4, 0.5, 0) };
    case 'dessus': return { pos: new THREE.Vector3(cx, mode === 'HALF' ? 19 : 30, 0.01), target: new THREE.Vector3(cx, 0, 0) };
    case 'terrain': return { pos: new THREE.Vector3(cx - (mode === 'HALF' ? 3 : 9), 1.8, W / 2 + 1.5), target: new THREE.Vector3(cx + 2, 1.2, 0) };
    default: return { pos: new THREE.Vector3(cx, mode === 'HALF' ? 9 : 12, W / 2 + (mode === 'HALF' ? 9 : 15)), target: new THREE.Vector3(cx, 0, 0) };
  }
}

/** Caméra : préréglages animés, rotation et zoom à la souris ou au doigt, suivi du ballon. */
function CameraRig({ preset, field, mode, ballRef }: { preset: CameraPreset; field: FieldSpec; mode: CourtMode; ballRef: MutableRefObject<THREE.Vector3> }) {
  const { camera, gl, invalidate } = useThree();
  const controls = useMemo(() => {
    const c = new OrbitControls(camera, gl.domElement);
    c.enableDamping = true;
    c.maxPolarAngle = Math.PI / 2 - 0.04;
    c.minDistance = 2;
    c.maxDistance = 70;
    return c;
  }, [camera, gl]);
  const anim = useRef<{ from: THREE.Vector3; to: THREE.Vector3; tFrom: THREE.Vector3; tTo: THREE.Vector3; k: number } | null>(null);

  useEffect(() => {
    const onChange = () => invalidate();
    controls.addEventListener('change', onChange);
    return () => { controls.removeEventListener('change', onChange); controls.dispose(); };
  }, [controls, invalidate]);

  useEffect(() => {
    if (preset === 'ballon') return;
    const pose = presetPose(preset, field, mode);
    anim.current = { from: camera.position.clone(), to: pose.pos, tFrom: controls.target.clone(), tTo: pose.target, k: 0 };
    invalidate();
  }, [preset, field, mode, camera, controls, invalidate]);

  useFrame((_, dt) => {
    if (preset === 'ballon') {
      const b = ballRef.current;
      const wanted = new THREE.Vector3(b.x - 7, 5.5, b.z + 7);
      camera.position.lerp(wanted, Math.min(1, dt * 2.5));
      controls.target.lerp(new THREE.Vector3(b.x, 1, b.z), Math.min(1, dt * 4));
    } else if (anim.current) {
      const a = anim.current;
      a.k = Math.min(1, a.k + dt / 0.9);
      const e = 1 - Math.pow(1 - a.k, 3);
      camera.position.lerpVectors(a.from, a.to, e);
      controls.target.lerpVectors(a.tFrom, a.tTo, e);
      if (a.k >= 1) anim.current = null;
      invalidate();
    }
    controls.update();
  });
  return null;
}

function Ball({ ballRef, stateRef, animate }: { ballRef: MutableRefObject<THREE.Vector3>; stateRef: MutableRefObject<BallState | null>; animate: boolean }) {
  const mesh = useRef<THREE.Mesh>(null);
  const texture = useMemo(() => ballTexture(), []);
  useEffect(() => () => texture.dispose(), [texture]);
  useFrame(({ clock }, dt) => {
    const m = mesh.current;
    const s = stateRef.current;
    if (!m || !s) return;
    const p = ballRef.current;
    const y = ballHeight(s, animate ? clock.elapsedTime : 0);
    const moved = Math.hypot(p.x - m.position.x, p.z - m.position.z);
    m.position.set(p.x, y, p.z);
    if (animate) m.rotation.x += (moved / BALL_RADIUS) * 0.8 + (s.mode === 'dribble' ? dt * 6 : 0);
  });
  return (
    <mesh ref={mesh} castShadow>
      <sphereGeometry args={[BALL_RADIUS, 32, 24]} />
      <meshStandardMaterial map={texture} roughness={0.75} bumpScale={0.002} />
    </mesh>
  );
}

/** Ruban posé au sol suivant une polyligne (coordonnées 0–1), pour les tracés du système. */
function ribbon(points: number[], f: FieldSpec, width: number, dashed: boolean): THREE.BufferGeometry | null {
  if (points.length < 4) return null;
  const pos: number[] = [];
  const idx: number[] = [];
  const P = [] as { x: number; z: number }[];
  for (let i = 0; i < points.length; i += 2) P.push(toWorld(f, points[i]!, points[i + 1]!));
  let dist = 0;
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i]!, b = P[i + 1]!;
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len < 1e-4) continue;
    const on = !dashed || Math.floor(dist / 0.45) % 2 === 0;
    dist += len;
    if (!on) continue;
    const nx = (-(b.z - a.z) / len) * width / 2, nz = ((b.x - a.x) / len) * width / 2;
    const k = pos.length / 3;
    pos.push(a.x + nx, 0.015, a.z + nz, a.x - nx, 0.015, a.z - nz, b.x + nx, 0.015, b.z + nz, b.x - nx, 0.015, b.z - nz);
    idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function arrowHead(points: number[], f: FieldSpec): THREE.BufferGeometry | null {
  if (points.length < 4) return null;
  const n = points.length;
  const a = toWorld(f, points[n - 4]!, points[n - 3]!), b = toWorld(f, points[n - 2]!, points[n - 1]!);
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  if (len < 1e-4) return null;
  const dx = (b.x - a.x) / len, dz = (b.z - a.z) / len;
  const s = 0.32;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([
    b.x + dx * s * 0.6, 0.016, b.z + dz * s * 0.6,
    b.x - dz * s * 0.55, 0.016, b.z + dx * s * 0.55,
    b.x + dz * s * 0.55, 0.016, b.z - dx * s * 0.55,
  ], 3));
  g.setIndex([0, 1, 2]);
  g.computeVertexNormals();
  return g;
}

function Drawing({ d, f, reveal }: { d: TacticDrawing; f: FieldSpec; reveal: number }) {
  const geos = useMemo(() => {
    if (!isLine(d.type) || reveal <= 0) return [];
    const dense = denseOf(d.points, f);
    const part = reveal >= 1 ? dense : partialPath(dense, reveal, f);
    const line = d.type === 'DRIBBLE' ? zigzag(part, f) : part;
    const out = [ribbon(line, f, d.type === 'RUN' ? 0.05 : 0.08, d.type === 'PASS' || d.type === 'RUN')];
    if (d.type === 'SCREEN') out.push(ribbon(screenBar(part, f), f, 0.1, false));
    else out.push(arrowHead(part, f));
    return out.filter((g): g is THREE.BufferGeometry => g !== null);
  }, [d, f, reveal]);
  useEffect(() => () => geos.forEach((g) => g.dispose()), [geos]);
  const color = d.color ?? (d.type === 'PASS' ? '#ffffff' : '#111111');
  return (
    <>
      {geos.map((g, i) => (
        <mesh key={i} geometry={g}>
          <meshBasicMaterial color={color} transparent opacity={0.9} side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={-2} />
        </mesh>
      ))}
    </>
  );
}

function StaticElement({ e, f }: { e: TacticElement; f: FieldSpec }) {
  const p = toWorld(f, e.x, e.y);
  if (e.type === 'CONE') {
    return (
      <mesh position={[p.x, 0.16, p.z]} castShadow>
        <coneGeometry args={[0.14, 0.32, 20]} />
        <meshStandardMaterial color={e.color ?? '#facc15'} roughness={0.5} />
      </mesh>
    );
  }
  if (isZone(e.type)) {
    const color = e.color ?? (e.type === 'ZONE_SHOT' ? '#16a34a' : e.type === 'ZONE_SCREEN' ? '#dc2626' : '#ffffff');
    const w = (e.w ?? 0.07) * f.lengthM, h = (e.h ?? 0.12) * f.widthM;
    return (
      <mesh position={[p.x, 0.012, p.z]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[w, h]} />
        <meshBasicMaterial color={color} transparent opacity={0.28} polygonOffset polygonOffsetFactor={-1} />
      </mesh>
    );
  }
  return null;
}

function Scene({ field, step, next, u, animating, detail, preset, mode }: Props & { detail: Detail; preset: CameraPreset }) {
  const targets = useRef(new Map<string, Target>());
  const ballPos = useRef(new THREE.Vector3());
  const ballInfo = useRef<BallState | null>(null);
  const invalidate = useThree((s) => s.invalidate);

  const frame = useMemo(() => (animating ? frameAt(step, next, u, field) : { elements: step.elements, reveal: {} as Record<string, number> }),
    [animating, step, next, u, field]);
  const ball = frame.elements.find((e) => e.type === 'BALL');

  // Cibles des joueurs et du ballon pour l'image en cours
  const ballWorld = ball ? toWorld(field, ball.x, ball.y) : { x: 0, z: 0 };
  ballPos.current.set(ballWorld.x, 0, ballWorld.z);
  ballInfo.current = ball ? ballState(step, step.elements.find((e) => e.id === ball.id) ?? ball, animating ? u : 0, field) : null;
  const hoopX = (x: number) => (x >= 0.5 ? field.lengthM / 2 - 1.575 : -field.lengthM / 2 + 1.575);
  for (const e of frame.elements) {
    if (e.type !== 'PLAYER' && e.type !== 'OPPONENT') continue;
    const p = toWorld(field, e.x, e.y);
    const look = ball ? ballWorld : { x: hoopX(e.x), z: 0 };
    targets.current.set(e.id, { x: p.x, z: p.z, lookX: look.x, lookZ: look.z });
  }
  useEffect(() => { invalidate(); });

  const players = step.elements.filter((e) => e.type === 'PLAYER' || e.type === 'OPPONENT');
  return (
    <>
      <Arena field={field} detail={detail} paint="#c95a0c" />
      {players.map((e) => (
        <Athlete key={e.id} id={e.id} color={e.color ?? (e.type === 'PLAYER' ? TEAM : OPPONENT)} label={e.label ?? ''}
          defender={e.type === 'OPPONENT'} targets={targets} animate={detail === 'high' || animating} castShadow={detail === 'high'} />
      ))}
      {ball && <Ball ballRef={ballPos} stateRef={ballInfo} animate={animating} />}
      {step.elements.filter((e) => e.type === 'CONE' || isZone(e.type)).map((e) => {
        const at = frame.elements.find((x) => x.id === e.id) ?? e;
        return <StaticElement key={e.id} e={at} f={field} />;
      })}
      {step.drawings.map((d) => <Drawing key={d.id} d={d} f={field} reveal={animating ? frame.reveal[d.id] ?? 0 : 1} />)}
      <CameraRig preset={preset} field={field} mode={mode} ballRef={ballPos} />
    </>
  );
}

/** Vue 3D avec ses préréglages de caméra ; sans WebGL, un message renvoie vers la vue de dessus. */
export function Tactic3DView(props: Props) {
  const quality = useSceneQuality();
  const [preset, setPreset] = useState<CameraPreset>('tribune');
  if (quality === 'off') {
    return (
      <div className="grid h-full place-items-center p-6 text-center text-sm text-muted-foreground">
        La vue 3D demande WebGL, indisponible sur cette machine. Utilisez la vue 2D.
      </div>
    );
  }
  const detail: Detail = quality === 'high' ? 'high' : 'low';
  const initial = presetPose('tribune', props.field, props.mode);
  return (
    <div className="relative h-full w-full bg-[#0b0d12]" role="img" aria-label={`Vue 3D du système, caméra ${PRESETS.find((p) => p.id === preset)?.label}`}>
      <Canvas shadows={detail === 'high' ? 'soft' : true} dpr={detail === 'high' ? [1, 2] : 1} frameloop={quality === 'static' ? 'demand' : 'always'}
        gl={{ antialias: detail === 'high', toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 0.95, preserveDrawingBuffer: true }}
        camera={{ fov: 42, near: 0.1, far: 200, position: initial.pos.toArray() }}>
        <Scene {...props} detail={detail} preset={preset} />
      </Canvas>
      <div className="absolute bottom-3 left-3 flex flex-wrap gap-1" role="radiogroup" {...radioGroup} aria-label="Caméra">
        {PRESETS.map((p) => (
          <button key={p.id} type="button" role="radio" aria-checked={preset === p.id} onClick={() => setPreset(p.id)}
            className={cn('rounded-md px-2.5 py-1 text-xs font-medium backdrop-blur transition-colors',
              preset === p.id ? 'bg-primary text-primary-foreground' : 'bg-black/55 text-white hover:bg-black/75')}>
            {p.label}
          </button>
        ))}
      </div>
      <p className="pointer-events-none absolute left-3 top-3 rounded-md bg-black/55 px-2 py-1 text-xs text-white backdrop-blur">
        Faites glisser pour tourner · molette pour zoomer
      </p>
    </div>
  );
}

export default Tactic3DView;
