/**
 * Basketteur 3D procédural (three.js pur, aucun fichier à télécharger) : bassin, cuisses, genoux, chevilles,
 * chaussures, short, maillot numéroté, épaules, coudes, mains, tête, bandeau. Les angles viennent de
 * poses.ts ; un changement d'action est fondu sur 0,25 s.
 *
 * Les articulations portent un nom (`ANCHORS`) : l'inspecteur biomécanique et les hotspots s'y accrochent
 * avec getObjectByName, sans connaître la construction du modèle.
 */
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { inkFor } from '@/lib/crest';
import { skinTone } from '../scene3d';
import { jerseyTexture } from '../textures';
import { ballAt, mixPose, poseAt, type PlayerAction, type Pose, type PoseOptions } from './poses';

/** Noms des points d'ancrage (repère du joueur). */
export const ANCHORS = {
  head: 'bv-head',
  chest: 'bv-chest',
  hips: 'bv-hips',
  shoulderL: 'bv-shoulder-l',
  shoulderR: 'bv-shoulder-r',
  handL: 'bv-hand-l',
  handR: 'bv-hand-r',
  kneeL: 'bv-knee-l',
  kneeR: 'bv-knee-r',
  ankleL: 'bv-ankle-l',
  ankleR: 'bv-ankle-r',
} as const;

const THIGH = 0.47;
const SHIN = 0.47;
const HIP_Y = THIGH + SHIN + 0.08;
const BLEND_S = 0.25;

function shade(hex: string, k: number): string {
  const c = new THREE.Color(hex);
  c.multiplyScalar(k);
  return `#${c.getHexString()}`;
}

let ballTex: THREE.CanvasTexture | null = null;
/** Texture du ballon (cuir orange et coutures noires), partagée par tous les joueurs. */
export function basketballTexture(): THREE.CanvasTexture {
  if (ballTex) return ballTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#d9621c';
  g.fillRect(0, 0, 256, 128);
  // Grain du cuir
  g.globalAlpha = 0.18;
  for (let i = 0; i < 1400; i++) {
    g.fillStyle = i % 2 ? '#7a2f08' : '#ffb27a';
    g.fillRect((i * 97) % 256, (i * 57) % 128, 1, 1);
  }
  g.globalAlpha = 1;
  g.strokeStyle = '#1d0c04';
  g.lineWidth = 3;
  g.beginPath(); g.moveTo(0, 64); g.lineTo(256, 64); g.stroke();
  for (const x of [64, 192]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 128); g.stroke(); }
  g.beginPath(); g.ellipse(128, 64, 42, 64, 0, 0, Math.PI * 2); g.stroke();
  ballTex = new THREE.CanvasTexture(c);
  ballTex.colorSpace = THREE.SRGBColorSpace;
  return ballTex;
}

export interface PlayerLook {
  /** Identifiant stable : teinte de peau */
  id: string;
  /** Couleur du maillot */
  color: string;
  /** Numéro (ou libellé court) imprimé sur le maillot */
  number: string;
  /** Couleur des chaussures */
  shoe?: string | undefined;
}

export interface ProceduralPlayerProps extends PlayerLook {
  action: PlayerAction;
  /** Décalage dans le cycle (s) : deux joueurs ne bougent pas à l'unisson */
  timeOffset?: number | undefined;
  /** false : pose figée (mode réduit, image unique) */
  animate?: boolean | undefined;
  /** Ballon tenu ou dribblé par le joueur (le tir parti est rendu par la scène) */
  withBall?: boolean | undefined;
  castShadow?: boolean | undefined;
  detail?: 'high' | 'low' | undefined;
  poseOptions?: PoseOptions | undefined;
}

export function ProceduralPlayer({
  id, color, number, shoe, action, timeOffset = 0, animate = true, withBall = false, castShadow = false, detail = 'high', poseOptions,
}: ProceduralPlayerProps) {
  const seg = detail === 'high' ? 1 : 0.5;
  const s = (n: number) => Math.max(4, Math.round(n * seg));

  const body = useRef<THREE.Group>(null);
  const hips = useRef<THREE.Group>(null);
  const torso = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const thighs = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)] as const;
  const knees = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)] as const;
  const shoulders = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)] as const;
  const elbows = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)] as const;
  const ball = useRef<THREE.Mesh>(null);
  const blend = useRef<{ from: Pose | null; action: PlayerAction; at: number; last: Pose | null }>({ from: null, action, at: 0, last: null });

  const mats = useMemo(() => {
    const ink = inkFor(color);
    return {
      skin: new THREE.MeshStandardMaterial({ color: skinTone(id), roughness: 0.5 }),
      jersey: new THREE.MeshStandardMaterial({ map: jerseyTexture(color, ink, number), roughness: 0.72 }),
      trim: new THREE.MeshStandardMaterial({ color: ink, roughness: 0.6 }),
      shorts: new THREE.MeshStandardMaterial({ color: shade(color, 0.82), roughness: 0.65 }),
      sock: new THREE.MeshStandardMaterial({ color: '#f2f2f2', roughness: 0.9 }),
      shoe: new THREE.MeshStandardMaterial({ color: shoe ?? '#111111', roughness: 0.35, metalness: 0.05 }),
      sole: new THREE.MeshStandardMaterial({ color: '#ececec', roughness: 0.6 }),
      hair: new THREE.MeshStandardMaterial({ color: '#141010', roughness: 0.95 }),
      band: new THREE.MeshStandardMaterial({ color: ink === '#ffffff' ? '#ffffff' : '#111111', roughness: 0.8 }),
      ball: new THREE.MeshStandardMaterial({ map: basketballTexture(), roughness: 0.75 }),
    };
  }, [id, color, number, shoe]);
  // Matériaux libérés au démontage ; les textures partagées (maillots en cache, ballon) restent
  useEffect(() => () => { for (const m of Object.values(mats)) m.dispose(); }, [mats]);

  const apply = (p: Pose) => {
    if (body.current) {
      body.current.position.set(p.shift, p.jump, 0);
    }
    if (hips.current) hips.current.position.y = HIP_Y - p.hipDrop;
    if (torso.current) torso.current.rotation.set(p.torsoPitch, p.torsoYaw, 0);
    if (head.current) head.current.rotation.x = p.headPitch;
    for (const i of [0, 1] as const) {
      const side = i === 0 ? 1 : -1;
      thighs[i].current?.rotation.set(p.thigh[i], 0, side * p.spread[i]);
      knees[i].current?.rotation.set(p.knee[i], 0, 0);
      shoulders[i].current?.rotation.set(p.shoulderPitch[i], 0, side * p.shoulderRoll[i]);
      elbows[i].current?.rotation.set(p.elbow[i], 0, 0);
    }
  };

  useFrame(({ clock }) => {
    const t = animate ? clock.elapsedTime + timeOffset : timeOffset;
    const b = blend.current;
    if (b.action !== action) {
      b.from = b.last;
      b.action = action;
      b.at = clock.elapsedTime;
    }
    let pose = poseAt(action, t, poseOptions);
    const k = (clock.elapsedTime - b.at) / BLEND_S;
    if (b.from && animate && k < 1) pose = mixPose(b.from, pose, k * k * (3 - 2 * k));
    b.last = pose;
    apply(pose);
    const m = ball.current;
    if (m) {
      const at = withBall ? ballAt(action, t, poseOptions) : null;
      m.visible = at !== null;
      if (at) {
        m.position.set(at.x + pose.shift, at.y, at.z);
        m.rotation.x = t * 6;
      }
    }
  });

  const sh = castShadow;
  return (
    <group>
      <group ref={body}>
        <group ref={hips} position={[0, HIP_Y, 0]} name={ANCHORS.hips}>
          {/* Short ample, liseré à la ceinture */}
          <mesh material={mats.shorts} position={[0, -0.06, 0]} castShadow={sh}>
            <cylinderGeometry args={[0.2, 0.24, 0.32, s(18)]} />
          </mesh>
          <mesh material={mats.trim} position={[0, 0.09, 0]}>
            <cylinderGeometry args={[0.202, 0.202, 0.035, s(18)]} />
          </mesh>

          {([0, 1] as const).map((i) => (
            <group key={i} ref={thighs[i]} position={[i === 0 ? 0.105 : -0.105, -0.05, 0]}>
              <mesh material={mats.shorts} position={[0, -0.14, 0]} castShadow={sh}>
                <cylinderGeometry args={[0.1, 0.11, 0.3, s(12)]} />
              </mesh>
              <mesh material={mats.skin} position={[0, -THIGH / 2 - 0.06, 0]} castShadow={sh}>
                <capsuleGeometry args={[0.07, THIGH - 0.22, 4, s(10)]} />
              </mesh>
              <group ref={knees[i]} position={[0, -THIGH, 0]} name={i === 0 ? ANCHORS.kneeL : ANCHORS.kneeR}>
                <mesh material={mats.skin} position={[0, -SHIN / 2 + 0.06, 0]} castShadow={sh}>
                  <capsuleGeometry args={[0.056, SHIN - 0.26, 4, s(10)]} />
                </mesh>
                {/* Chaussette haute */}
                <mesh material={mats.sock} position={[0, -SHIN + 0.15, 0]}>
                  <cylinderGeometry args={[0.058, 0.055, 0.2, s(10)]} />
                </mesh>
                <group position={[0, -SHIN + 0.03, 0.045]} name={i === 0 ? ANCHORS.ankleL : ANCHORS.ankleR}>
                  {/* Chaussure montante : tige, bout arrondi, semelle */}
                  <mesh material={mats.shoe} position={[0, 0.03, -0.02]} castShadow={sh}>
                    <boxGeometry args={[0.12, 0.13, 0.22]} />
                  </mesh>
                  <mesh material={mats.shoe} position={[0, -0.005, 0.1]} castShadow={sh}>
                    <sphereGeometry args={[0.062, s(10), s(8), 0, Math.PI * 2, 0, Math.PI / 2]} />
                  </mesh>
                  <mesh material={mats.sole} position={[0, -0.045, 0.02]}>
                    <boxGeometry args={[0.13, 0.03, 0.32]} />
                  </mesh>
                </group>
              </group>
            </group>
          ))}

          {/* Buste : maillot sans manches numéroté, encolure et emmanchures */}
          <group ref={torso} position={[0, 0.1, 0]} name={ANCHORS.chest}>
            <mesh material={mats.jersey} position={[0, 0.27, 0]} rotation={[0, -Math.PI / 2, 0]} castShadow={sh}>
              <cylinderGeometry args={[0.21, 0.19, 0.58, s(28), 1, true]} />
            </mesh>
            <mesh material={mats.jersey} position={[0, 0.555, 0]} castShadow={sh}>
              <sphereGeometry args={[0.21, s(24), s(8), 0, Math.PI * 2, 0, Math.PI / 2.4]} />
            </mesh>
            <mesh material={mats.trim} position={[0, 0.635, 0.02]} rotation={[Math.PI / 2 - 0.25, 0, 0]}>
              <torusGeometry args={[0.075, 0.012, 6, s(18)]} />
            </mesh>

            <group ref={head} position={[0, 0.66, 0]} name={ANCHORS.head}>
              <mesh material={mats.skin}>
                <cylinderGeometry args={[0.055, 0.066, 0.13, s(10)]} />
              </mesh>
              <mesh material={mats.skin} position={[0, 0.15, 0.01]} scale={[0.9, 1.08, 1]} castShadow={sh}>
                <sphereGeometry args={[0.113, s(22), s(16)]} />
              </mesh>
              {/* Oreilles et nez : silhouette lisible de profil */}
              {[1, -1].map((x) => (
                <mesh key={x} material={mats.skin} position={[x * 0.1, 0.15, 0]} scale={[0.4, 1, 0.7]}>
                  <sphereGeometry args={[0.03, 8, 6]} />
                </mesh>
              ))}
              <mesh material={mats.skin} position={[0, 0.14, 0.115]}>
                <sphereGeometry args={[0.02, 8, 6]} />
              </mesh>
              <mesh material={mats.hair} position={[0, 0.19, -0.005]} scale={[0.96, 0.9, 1]}>
                <sphereGeometry args={[0.116, s(20), s(10), 0, Math.PI * 2, 0, Math.PI / 2.1]} />
              </mesh>
              <mesh material={mats.band} position={[0, 0.2, 0]} rotation={[0.08, 0, 0]}>
                <cylinderGeometry args={[0.108, 0.108, 0.03, s(18), 1, true]} />
              </mesh>
            </group>

            {([0, 1] as const).map((i) => (
              <group key={i} ref={shoulders[i]} position={[i === 0 ? 0.255 : -0.255, 0.5, 0]} name={i === 0 ? ANCHORS.shoulderL : ANCHORS.shoulderR}>
                <mesh material={mats.skin}>
                  <sphereGeometry args={[0.072, s(12), s(10)]} />
                </mesh>
                <mesh material={mats.skin} position={[0, -0.16, 0]} castShadow={sh}>
                  <capsuleGeometry args={[0.054, 0.2, 4, s(8)]} />
                </mesh>
                <group ref={elbows[i]} position={[0, -0.31, 0]}>
                  <mesh material={mats.skin} position={[0, -0.13, 0]} castShadow={sh}>
                    <capsuleGeometry args={[0.046, 0.19, 4, s(8)]} />
                  </mesh>
                  {/* Manchette au poignet, main */}
                  <mesh material={mats.band} position={[0, -0.22, 0]}>
                    <cylinderGeometry args={[0.05, 0.05, 0.05, s(10)]} />
                  </mesh>
                  <mesh material={mats.skin} position={[0, -0.29, 0.01]} scale={[0.8, 1.15, 0.55]} name={i === 0 ? ANCHORS.handL : ANCHORS.handR}>
                    <sphereGeometry args={[0.055, s(10), s(8)]} />
                  </mesh>
                </group>
              </group>
            ))}
          </group>
        </group>
      </group>
      {withBall && (
        <mesh ref={ball} material={mats.ball} castShadow={sh}>
          <sphereGeometry args={[0.12, s(24), s(16)]} />
        </mesh>
      )}
    </group>
  );
}
