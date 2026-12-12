/**
 * Joueur 3D articulé (F-IMM-02) : hanches, cuisses, jambes, chaussures, short, maillot numéroté, bras, tête.
 * La position au sol est lue à chaque image dans `targets` (calculée par le moteur commun) ; la vitesse
 * mesurée pilote la foulée (cuisses, genoux, bras opposés) et l'orientation. Un défenseur à l'arrêt se
 * met en position fléchie.
 */
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { inkOn } from '@/pages/tactics/TacticBoard';
import { headingTo, skinTone, strideAmount, turnToward } from './scene3d';
import { jerseyTexture } from './textures';

export interface Target { x: number; z: number; lookX: number; lookZ: number }

const THIGH = 0.47;
const SHIN = 0.47;
const HIP_Y = THIGH + SHIN + 0.08;

function darker(hex: string, k: number): string {
  const c = new THREE.Color(hex);
  c.multiplyScalar(k);
  return `#${c.getHexString()}`;
}

export function Athlete({ id, color, label, defender, targets, animate, castShadow }: {
  id: string; color: string; label: string; defender: boolean; targets: MutableRefObject<Map<string, Target>>;
  animate: boolean; castShadow: boolean;
}) {
  const root = useRef<THREE.Group>(null);
  const hips = useRef<THREE.Group>(null);
  const torso = useRef<THREE.Group>(null);
  const thighs = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)] as const;
  const knees = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)] as const;
  const shoulders = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)] as const;
  const elbows = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)] as const;
  const state = useRef({ x: NaN, z: NaN, heading: 0, speed: 0, phase: 0 });

  const mats = useMemo(() => {
    const ink = inkOn(color);
    const skin = new THREE.MeshStandardMaterial({ color: skinTone(id), roughness: 0.55 });
    return {
      skin,
      jersey: new THREE.MeshStandardMaterial({ map: jerseyTexture(color, ink, label), roughness: 0.75 }),
      shorts: new THREE.MeshStandardMaterial({ color: darker(color, 0.85), roughness: 0.7 }),
      sock: new THREE.MeshStandardMaterial({ color: '#f2f2f2', roughness: 0.9 }),
      shoe: new THREE.MeshStandardMaterial({ color: defender ? '#f5f5f5' : '#111111', roughness: 0.4 }),
      sole: new THREE.MeshStandardMaterial({ color: '#e8e8e8', roughness: 0.6 }),
      hair: new THREE.MeshStandardMaterial({ color: '#141010', roughness: 0.9 }),
    };
  }, [id, color, label, defender]);

  useFrame((_, dt) => {
    const t = targets.current.get(id);
    const r = root.current;
    if (!t || !r) return;
    const s = state.current;
    const delta = Math.min(0.1, Math.max(1e-3, dt));
    if (Number.isNaN(s.x)) { s.x = t.x; s.z = t.z; s.heading = headingTo(t.x, t.z, t.lookX, t.lookZ); }
    const dx = t.x - s.x;
    const dz = t.z - s.z;
    const measured = Math.hypot(dx, dz) / delta;
    s.speed += (Math.min(measured, 9) - s.speed) * Math.min(1, delta * 8);
    s.x = t.x;
    s.z = t.z;
    const wanted = s.speed > 0.6 && measured > 0.05 ? Math.atan2(dx, dz) : headingTo(s.x, s.z, t.lookX, t.lookZ);
    s.heading = turnToward(s.heading, wanted, delta * 7);
    r.position.set(s.x, 0, s.z);
    r.rotation.y = s.heading;

    const a = animate ? strideAmount(s.speed) : 0;
    s.phase += delta * (4 + s.speed * 1.6);
    const sw = Math.sin(s.phase);
    const crouch = defender && a < 0.2 ? 0.16 : a * 0.06;
    if (hips.current) hips.current.position.y = HIP_Y - crouch + Math.abs(Math.cos(s.phase)) * 0.05 * a;
    if (torso.current) torso.current.rotation.x = 0.06 + a * 0.22 + crouch * 0.9;
    for (const i of [0, 1] as const) {
      const side = i === 0 ? 1 : -1;
      const th = thighs[i].current;
      const kn = knees[i].current;
      const sh = shoulders[i].current;
      const el = elbows[i].current;
      if (th) th.rotation.x = -side * sw * 0.75 * a - crouch * 1.6;
      if (kn) kn.rotation.x = Math.max(0, side * Math.cos(s.phase) * 1.1 * a) + 0.12 * a + crouch * 2.6;
      if (sh) {
        sh.rotation.x = side * sw * 0.7 * a;
        sh.rotation.z = side * (defender && a < 0.2 ? 0.55 : 0.08);
      }
      if (el) el.rotation.x = -0.35 - 0.6 * a - (defender && a < 0.2 ? 0.4 : 0);
    }
  });

  const shadow = castShadow;
  return (
    <group ref={root}>
      <group ref={hips} position={[0, HIP_Y, 0]}>
        {/* Short */}
        <mesh material={mats.shorts} position={[0, -0.04, 0]} castShadow={shadow}>
          <cylinderGeometry args={[0.2, 0.22, 0.3, 16]} />
        </mesh>
        {/* Jambes */}
        {([0, 1] as const).map((i) => (
          <group key={i} ref={thighs[i]} position={[i === 0 ? 0.105 : -0.105, -0.04, 0]}>
            <mesh material={mats.shorts} position={[0, -0.12, 0]} castShadow={shadow}>
              <capsuleGeometry args={[0.085, 0.16, 4, 10]} />
            </mesh>
            <mesh material={mats.skin} position={[0, -THIGH / 2 - 0.05, 0]} castShadow={shadow}>
              <capsuleGeometry args={[0.072, THIGH - 0.22, 4, 10]} />
            </mesh>
            <group ref={knees[i]} position={[0, -THIGH, 0]}>
              <mesh material={mats.skin} position={[0, -SHIN / 2 + 0.06, 0]} castShadow={shadow}>
                <capsuleGeometry args={[0.058, SHIN - 0.26, 4, 10]} />
              </mesh>
              <mesh material={mats.sock} position={[0, -SHIN + 0.13, 0]}>
                <cylinderGeometry args={[0.058, 0.055, 0.16, 10]} />
              </mesh>
              <group position={[0, -SHIN + 0.02, 0.05]}>
                <mesh material={mats.shoe} castShadow={shadow}>
                  <boxGeometry args={[0.12, 0.09, 0.29]} />
                </mesh>
                <mesh material={mats.sole} position={[0, -0.05, 0]}>
                  <boxGeometry args={[0.125, 0.025, 0.3]} />
                </mesh>
              </group>
            </group>
          </group>
        ))}
        {/* Buste */}
        <group ref={torso} position={[0, 0.1, 0]}>
          <mesh material={mats.jersey} position={[0, 0.27, 0]} rotation={[0, -Math.PI / 2, 0]} castShadow={shadow}>
            <cylinderGeometry args={[0.2, 0.19, 0.56, 24, 1, true]} />
          </mesh>
          <mesh material={mats.jersey} position={[0, 0.55, 0]} castShadow={shadow}>
            <sphereGeometry args={[0.2, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2.4]} />
          </mesh>
          {/* Cou, tête, cheveux */}
          <mesh material={mats.skin} position={[0, 0.66, 0]}>
            <cylinderGeometry args={[0.055, 0.065, 0.12, 10]} />
          </mesh>
          <mesh material={mats.skin} position={[0, 0.81, 0.01]} scale={[0.92, 1.08, 1]} castShadow={shadow}>
            <sphereGeometry args={[0.112, 20, 16]} />
          </mesh>
          <mesh material={mats.hair} position={[0, 0.85, -0.005]} scale={[0.95, 0.9, 1]}>
            <sphereGeometry args={[0.115, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2.1]} />
          </mesh>
          {/* Bras */}
          {([0, 1] as const).map((i) => (
            <group key={i} ref={shoulders[i]} position={[i === 0 ? 0.25 : -0.25, 0.5, 0]}>
              <mesh material={mats.jersey} position={[0, -0.02, 0]}>
                <sphereGeometry args={[0.075, 12, 10]} />
              </mesh>
              <mesh material={mats.skin} position={[0, -0.16, 0]} castShadow={shadow}>
                <capsuleGeometry args={[0.052, 0.2, 4, 8]} />
              </mesh>
              <group ref={elbows[i]} position={[0, -0.31, 0]}>
                <mesh material={mats.skin} position={[0, -0.13, 0]} castShadow={shadow}>
                  <capsuleGeometry args={[0.045, 0.19, 4, 8]} />
                </mesh>
                <mesh material={mats.skin} position={[0, -0.28, 0.01]}>
                  <sphereGeometry args={[0.05, 10, 8]} />
                </mesh>
              </group>
            </group>
          ))}
        </group>
      </group>
    </group>
  );
}
