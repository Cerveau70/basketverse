/**
 * Scène 3D d'accroche de la page d'accueil (F-IMM-01) : terrain de basket, panier, dix basketteurs articulés
 * (BasketballPlayer3D : modèle .glb s'il est fourni, sinon joueur procédural) et un tir en boucle. Qualité adaptée au mode dégradé (F-IMM-05) :
 *   high  : résolution native jusqu'à 2×, anticrénelage, animation continue ;
 *   low   : résolution 1×, géométries allégées, sans anticrénelage ;
 *   static: une seule image, aucune animation (option « Réduire les animations »).
 * progressRef (0 → 1) est piloté par le défilement (GSAP ScrollTrigger) : la caméra plonge vers le panier.
 */
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import type { SceneQuality } from '@/theme/motionRules';
import { BasketballPlayer3D, type PlayerAction } from '@/three/player/BasketballPlayer3D';
import { SHOOT_PERIOD } from '@/three/player/poses';

/** Attaque en bleu, défense en rouge, cercle orange réglementaire. */
const ORANGE = '#f26522';
const BLUE = '#17408b';
const RED = '#c9082a';
const COURT_W = 28;
const COURT_H = 15;
/** Panier de droite : l'action se joue du côté opposé au texte du héros. */
const HOOP = new THREE.Vector3(COURT_W / 2 - 1.575, 3.05, 0);

/** Parquet et tracés dessinés une fois dans une texture (pas de géométrie par ligne). */
function courtTexture(low: boolean): THREE.CanvasTexture {
  const px = low ? 40 : 80;
  const c = document.createElement('canvas');
  c.width = COURT_W * px;
  c.height = COURT_H * px;
  const g = c.getContext('2d')!;
  const wood = g.createLinearGradient(0, 0, c.width, 0);
  wood.addColorStop(0, '#b97a45');
  wood.addColorStop(1, '#c98c55');
  g.fillStyle = wood;
  g.fillRect(0, 0, c.width, c.height);
  // Lames du parquet
  g.globalAlpha = 0.12;
  for (let y = 0; y < c.height; y += px * 0.25) {
    g.fillStyle = (y / (px * 0.25)) % 2 === 0 ? '#5a3417' : '#f3c999';
    g.fillRect(0, y, c.width, px * 0.25);
  }
  g.globalAlpha = 1;
  const m = (v: number) => v * px;
  // Raquettes peintes
  g.fillStyle = 'rgba(23,64,139,0.9)';
  g.fillRect(0, m(COURT_H / 2 - 2.45), m(5.8), m(4.9));
  g.fillRect(c.width - m(5.8), m(COURT_H / 2 - 2.45), m(5.8), m(4.9));
  g.strokeStyle = '#f7f3ea';
  g.lineWidth = Math.max(2, px * 0.06);
  g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, c.width - g.lineWidth, c.height - g.lineWidth);
  g.beginPath(); g.moveTo(c.width / 2, 0); g.lineTo(c.width / 2, c.height); g.stroke();
  g.beginPath(); g.arc(c.width / 2, c.height / 2, m(1.8), 0, Math.PI * 2); g.stroke();
  for (const side of [0, 1]) {
    const x0 = side ? c.width : 0;
    const dir = side ? -1 : 1;
    g.strokeRect(side ? c.width - m(5.8) : 0, m(COURT_H / 2 - 2.45), m(5.8), m(4.9));
    g.beginPath(); g.arc(x0 + dir * m(5.8), c.height / 2, m(1.8), 0, Math.PI * 2); g.stroke();
    // Ligne à 3 points : segments droits depuis la ligne de fond, puis arc de 6,75 m autour du panier
    const hx = x0 + dir * m(1.575);
    const a = Math.asin(6.6 / 6.75);
    const arcX = hx + dir * m(Math.cos(a) * 6.75);
    g.beginPath();
    g.moveTo(x0, m(COURT_H / 2 - 6.6));
    g.lineTo(arcX, m(COURT_H / 2 - 6.6));
    if (side) g.arc(hx, c.height / 2, m(6.75), Math.PI + a, Math.PI - a, true);
    else g.arc(hx, c.height / 2, m(6.75), -a, a, false);
    g.lineTo(x0, m(COURT_H / 2 + 6.6));
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = low ? 1 : 8;
  return t;
}

function ballTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#e8661a'; g.fillRect(0, 0, 256, 128);
  g.strokeStyle = '#2a1206'; g.lineWidth = 4;
  g.beginPath(); g.moveTo(0, 64); g.lineTo(256, 64); g.stroke();
  for (const x of [64, 192]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 128); g.stroke(); }
  g.beginPath(); g.ellipse(128, 64, 40, 64, 0, 0, Math.PI * 2); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Positions de départ (mètres, origine au centre du terrain) : attaque bleue vers le panier de droite. */
const ATTACK: [number, number][] = [[5, 0.5], [8.5, -5], [8.5, 5], [11, -2.5], [11.5, 2.2]];
const SHOOTER: [number, number] = [5, 0.5];
const DEFENSE: [number, number][] = [[6.2, 0.3], [9.4, -4], [9.4, 4.2], [11.8, -1.6], [12.2, 1.4]];

/** Rôle de chaque attaquant dans la boucle : le tireur, un porteur qui dribble, les autres se démarquent. */
const ATTACK_ACTIONS: PlayerAction[] = ['shoot', 'dribble', 'run', 'idle', 'pass'];

/** Basketteur de la scène : léger va-et-vient autour de son poste, orienté vers le jeu. */
function Player({ index, x, z, color, defender, phase, low, animate }: {
  index: number; x: number; z: number; color: string; defender: boolean; phase: number; low: boolean; animate: boolean;
}) {
  const ref = useRef<THREE.Group>(null);
  const action: PlayerAction = defender ? 'defend' : ATTACK_ACTIONS[index] ?? 'idle';
  // Le tireur et le porteur restent sur place (tir synchronisé avec le ballon, dribble au poste)
  const roams = !defender && (action === 'run' || action === 'idle');
  useFrame(({ clock }) => {
    if (!animate || !ref.current || !roams) return;
    const t = clock.elapsedTime + phase;
    ref.current.position.set(x + Math.sin(t * 0.7) * 0.6, 0, z + Math.cos(t * 0.5) * 0.5);
  });
  return (
    // Attaquants tournés vers le panier de droite (+X), défenseurs face à eux
    <group ref={ref} position={[x, 0, z]} rotation={[0, defender ? -Math.PI / 2 : Math.PI / 2, 0]}>
      <BasketballPlayer3D id={`landing-${defender ? 'd' : 'a'}${index}`} number={defender ? [4, 9, 12, 15, 21][index] ?? index : [7, 3, 11, 23, 5][index] ?? index}
        color={color} action={action} withBall={action === 'dribble'} animate={animate} detail={low ? 'low' : 'high'}
        // Le tir part au début du cycle, comme le ballon de la scène
        timeOffset={action === 'shoot' ? 0 : phase} shootPeriod={SHOOT_PERIOD}
        shoe={defender ? '#f5f5f5' : '#111111'} />
    </group>
  );
}

function Hoop({ seg }: { seg: number }) {
  return (
    <group>
      <mesh position={[HOOP.x + 0.4, 3.4, 0]}>
        <boxGeometry args={[0.05, 1.05, 1.8]} />
        <meshStandardMaterial color="#f5f5f5" transparent opacity={0.85} />
      </mesh>
      <mesh position={[HOOP.x + 0.38, 3.3, 0]}>
        <boxGeometry args={[0.06, 0.45, 0.59]} />
        <meshBasicMaterial color={ORANGE} wireframe />
      </mesh>
      <mesh position={[HOOP.x, HOOP.y, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.23, 0.02, seg / 2, seg * 2]} />
        <meshStandardMaterial color={ORANGE} metalness={0.4} roughness={0.3} />
      </mesh>
      <mesh position={[HOOP.x + 1.2, 1.8, 0]}>
        <cylinderGeometry args={[0.08, 0.08, 3.6, seg]} />
        <meshStandardMaterial color="#2a2a2e" />
      </mesh>
    </group>
  );
}

/** Tir en boucle : parabole du tireur vers le cercle, puis rebond. */
function Ball({ animate }: { animate: boolean }) {
  const ref = useRef<THREE.Mesh>(null);
  const tex = useMemo(ballTexture, []);
  // Lâcher au-dessus de la tête du tireur, au sommet de son saut (poses.ts : tir au début du cycle)
  const start = useMemo(() => new THREE.Vector3(SHOOTER[0] + 0.2, 2.75, SHOOTER[1] + 0.1), []);
  const place = (t: number) => {
    const m = ref.current;
    if (!m) return;
    const cycle = SHOOT_PERIOD;
    const u = (t % cycle) / cycle;
    if (u < 0.55) {
      const k = u / 0.55;
      m.position.lerpVectors(start, HOOP, k);
      m.position.y = THREE.MathUtils.lerp(start.y, HOOP.y + 0.1, k) + Math.sin(Math.PI * k) * 3.2;
    } else {
      const k = (u - 0.55) / 0.45;
      m.position.set(HOOP.x - k * 2.5, Math.max(0.12, HOOP.y - 0.2 - k * 3 + Math.abs(Math.sin(k * Math.PI * 2.2)) * (1 - k) * 1.6), k * 1.2);
    }
    m.rotation.z = t * 4;
  };
  useEffect(() => place(1.1), []);
  useFrame(({ clock }) => {
    if (animate) place(clock.elapsedTime);
  });
  return (
    <mesh ref={ref} castShadow={false}>
      <sphereGeometry args={[0.12, 24, 16]} />
      <meshStandardMaterial map={tex} roughness={0.7} />
    </mesh>
  );
}

/** Caméra : lente orbite, puis plongée vers le panier selon le défilement. */
function CameraRig({ progressRef, animate, cinematic }: { progressRef: MutableRefObject<number>; animate: boolean; cinematic: boolean }) {
  const { camera, invalidate } = useThree();
  const look = useMemo(() => new THREE.Vector3(), []);
  const place = (t: number) => {
    // Bandeau du tableau de bord : travelling lent vers le panier, sans défilement
    const p = cinematic ? 0.5 - 0.4 * Math.cos(t * 0.16) : THREE.MathUtils.clamp(progressRef.current, 0, 1);
    const angle = 0.35 + Math.sin(t * 0.08) * 0.2 - p * 0.7;
    const radius = THREE.MathUtils.lerp(15, 7.5, p);
    const height = THREE.MathUtils.lerp(7.5, 3.6, p);
    camera.position.set(1 + Math.sin(angle) * radius * 0.5 + p * 5, height, Math.cos(angle) * radius);
    look.set(THREE.MathUtils.lerp(4.5, HOOP.x - 1, p), THREE.MathUtils.lerp(1, 2.7, p), 0);
    camera.lookAt(look);
  };
  useEffect(() => {
    place(0);
    invalidate();
  }, []);
  useFrame(({ clock }) => place(animate ? clock.elapsedTime : 0));
  return null;
}

export function CourtScene({ quality, progressRef, cinematic = false, active = true }: {
  quality: Exclude<SceneQuality, 'off'>; progressRef: MutableRefObject<number>;
  /** Caméra autonome (bandeau du tableau de bord) au lieu du défilement */
  cinematic?: boolean;
  /** Scène hors de l'écran : rendu suspendu */
  active?: boolean;
}) {
  const low = quality !== 'high';
  const animate = quality !== 'static';
  const seg = low ? 8 : 16;
  const floor = useMemo(() => courtTexture(low), [low]);
  useEffect(() => () => floor.dispose(), [floor]);
  return (
    <Canvas
      dpr={low ? 1 : [1, 2]}
      gl={{ antialias: !low, powerPreference: low ? 'low-power' : 'high-performance' }}
      frameloop={animate && active ? 'always' : 'demand'}
      camera={{ fov: 42, near: 0.1, far: 120, position: [0, 9, 17] }}
      aria-hidden="true"
    >
      <color attach="background" args={['#071226']} />
      <fog attach="fog" args={['#071226', 22, 48]} />
      <hemisphereLight args={['#fff1e0', '#1a1a1d', 1.6]} />
      <directionalLight position={[6, 14, 8]} intensity={2.2} color="#ffe2c4" />
      <spotLight position={[HOOP.x - 2, 10, 0]} angle={0.5} penumbra={0.8} intensity={60} color="#ffffff" />
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[COURT_W, COURT_H]} />
        <meshStandardMaterial map={floor} roughness={0.55} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]}>
        <planeGeometry args={[COURT_W + 16, COURT_H + 14]} />
        <meshStandardMaterial color="#0a1a38" />
      </mesh>
      <Hoop seg={seg} />
      {ATTACK.map(([x, z], i) => <Player key={`a${i}`} index={i} x={x} z={z} color={BLUE} defender={false} phase={i * 1.3} low={low} animate={animate} />)}
      {DEFENSE.map(([x, z], i) => <Player key={`d${i}`} index={i} x={x} z={z} color={RED} defender phase={i * 0.9 + 0.4} low={low} animate={animate} />)}
      <Ball animate={animate} />
      <CameraRig progressRef={progressRef} animate={animate} cinematic={cinematic} />
    </Canvas>
  );
}

export default CourtScene;
