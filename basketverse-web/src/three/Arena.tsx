/**
 * Salle 3D (F-IMM-02) : parquet vernis (reflets de l'éclairage), paniers réglementaires, tribunes garnies,
 * rampes d'éclairage et ombres portées. Dimensions et tracés viennent du profil de sport ; les paniers
 * n'apparaissent que pour un sport qui en a (marquages de basket).
 */
import { useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { FieldSpec } from '@/engine/tactic/model';
import { hasHoops } from './scene3d';
import { APRON_M, floorTextures } from './textures';

export type Detail = 'high' | 'low';

/** Reflets réalistes sans fichier HDR : environnement procédural de three.js. */
export function Environment() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    scene.background = new THREE.Color('#0b0d12');
    scene.fog = new THREE.Fog('#0b0d12', 38, 90);
    return () => { scene.environment = null; env.dispose(); pmrem.dispose(); };
  }, [gl, scene]);
  return null;
}

function Floor({ field, detail, paint }: { field: FieldSpec; detail: Detail; paint: string }) {
  const { map, bump } = useMemo(() => floorTextures(field, detail === 'high' ? 72 : 36, paint), [field, detail, paint]);
  useEffect(() => () => { map.dispose(); bump.dispose(); }, [map, bump]);
  const L = field.lengthM + 2 * APRON_M;
  const W = field.widthM + 2 * APRON_M;
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[L, W]} />
        <meshStandardMaterial map={map} bumpMap={bump} bumpScale={0.6} roughness={0.3} metalness={0} envMapIntensity={0.35} />
      </mesh>
      {/* Sol de la salle autour du parquet */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]} receiveShadow>
        <planeGeometry args={[L + 60, W + 60]} />
        <meshStandardMaterial color="#1a1c22" roughness={0.9} />
      </mesh>
    </>
  );
}

/** Panier : embase rembourrée, potence, panneau en verre trempé, arceau orange et filet. */
function Hoop({ x, facing }: { x: number; facing: 1 | -1 }) {
  const net = useMemo(() => {
    const pts: number[] = [];
    const n = 12;
    const top = 0.225, bottom = 0.13, h = 0.42;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2;
      const a1 = ((i + 1.5) / n) * Math.PI * 2;
      const a2 = ((i - 1.5) / n) * Math.PI * 2;
      // Mailles en losanges : deux brins croisés par maille
      pts.push(Math.cos(a0) * top, 0, Math.sin(a0) * top, Math.cos(a1) * bottom, -h, Math.sin(a1) * bottom);
      pts.push(Math.cos(a0) * top, 0, Math.sin(a0) * top, Math.cos(a2) * bottom, -h, Math.sin(a2) * bottom);
    }
    for (const [r, y] of [[0.19, -0.14], [0.155, -0.28], [bottom, -h]] as const) {
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
        pts.push(Math.cos(a0) * r, y, Math.sin(a0) * r, Math.cos(a1) * r, y, Math.sin(a1) * r);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, []);
  // facing : +1 = panier à gauche (regarde vers +X), -1 = à droite
  const board = x + facing * 1.2;
  const rim = x + facing * 1.575;
  const base = x - facing * 1.4;
  return (
    <group>
      {/* Embase et poteau */}
      <mesh position={[base, 0.55, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.6, 1.1, 1.3]} />
        <meshStandardMaterial color="#1c3d8f" roughness={0.6} />
      </mesh>
      <mesh position={[base, 2.25, 0]} castShadow>
        <boxGeometry args={[0.22, 2.3, 0.22]} />
        <meshStandardMaterial color="#202833" roughness={0.4} metalness={0.6} />
      </mesh>
      <mesh position={[(base + board) / 2, 3.3, 0]} castShadow>
        <boxGeometry args={[Math.abs(board - base), 0.16, 0.16]} />
        <meshStandardMaterial color="#202833" roughness={0.4} metalness={0.6} />
      </mesh>
      {/* Panneau : verre, cadre, carré de visée */}
      <mesh position={[board, 3.45, 0]}>
        <boxGeometry args={[0.03, 1.05, 1.8]} />
        <meshPhysicalMaterial color="#dfefff" roughness={0.05} transmission={0.9} thickness={0.03} transparent opacity={0.35} />
      </mesh>
      {([[3.45 + 0.5, 0, 0.05, 1.8], [3.45 - 0.5, 0, 0.05, 1.8], [3.45, 0.875, 1.05, 0.05], [3.45, -0.875, 1.05, 0.05]] as const).map(([y, z, h, w], i) => (
        <mesh key={`b${i}`} position={[board + facing * 0.018, y, z]}>
          <boxGeometry args={[0.02, h, w]} />
          <meshStandardMaterial color="#e9edf2" roughness={0.3} metalness={0.5} />
        </mesh>
      ))}
      {([[3.2, 0.59, 0.05], [3.64, 0.59, 0.05]] as const).map(([y, w, h], i) => (
        <mesh key={i} position={[board + facing * 0.018, y, 0]}>
          <boxGeometry args={[0.004, h, w]} />
          <meshBasicMaterial color="#ffffff" />
        </mesh>
      ))}
      {[-0.295, 0.295].map((z) => (
        <mesh key={z} position={[board + facing * 0.018, 3.42, z]}>
          <boxGeometry args={[0.004, 0.45, 0.05]} />
          <meshBasicMaterial color="#ffffff" />
        </mesh>
      ))}
      {/* Arceau */}
      <mesh position={[rim, 3.05, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <torusGeometry args={[0.225, 0.011, 8, 40]} />
        <meshStandardMaterial color="#ff5a1f" roughness={0.35} metalness={0.4} />
      </mesh>
      <mesh position={[(board + rim) / 2 - facing * 0.11, 3.05, 0]}>
        <boxGeometry args={[0.15, 0.03, 0.12]} />
        <meshStandardMaterial color="#ff5a1f" roughness={0.35} metalness={0.4} />
      </mesh>
      <lineSegments geometry={net} position={[rim, 3.05, 0]}>
        <lineBasicMaterial color="#f4f4f4" transparent opacity={0.9} />
      </lineSegments>
    </group>
  );
}

/** Tribunes en gradins sur un grand côté et derrière les paniers, garnies de spectateurs (instanciés). */
function Stands({ field, detail }: { field: FieldSpec; detail: Detail }) {
  const rows = detail === 'high' ? 12 : 8;
  const { crowd, heads, count } = useMemo(() => {
    const rand = (() => { let s = 99; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); })();
    const mesh = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.17, 0.3, 3, 6), new THREE.MeshStandardMaterial({ roughness: 0.9 }), 4000);
    const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshStandardMaterial({ roughness: 0.7 }), 4000);
    const m = new THREE.Matrix4();
    // Supporters : beaucoup de tenues sombres, du blanc et l'orange du club
    const shirts = ['#ff7a00', '#ff7a00', '#e8e8e8', '#1f2937', '#111827', '#0f172a', '#374151', '#4b5563', '#7c2d12', '#1e3a8a', '#e5e7eb', '#292524'];
    const skins = ['#3b2219', '#5c3a26', '#6f4630', '#8a5a3c', '#a26b47', '#c28a63', '#d9a77f', '#e8bfa0'];
    let n = 0;
    const place = (x: number, y: number, z: number) => {
      if (n >= 4000 || rand() < 0.18) return;
      const xx = x + (rand() - 0.5) * 0.15;
      m.makeTranslation(xx, y + 0.42, z);
      mesh.setMatrixAt(n, m);
      mesh.setColorAt(n, new THREE.Color(shirts[Math.floor(rand() * shirts.length)]!).multiplyScalar(0.8));
      m.makeTranslation(xx, y + 0.8, z);
      heads.setMatrixAt(n, m);
      heads.setColorAt(n, new THREE.Color(skins[Math.floor(rand() * skins.length)]!));
      n++;
    };
    const L = field.lengthM, W = field.widthM;
    const step = detail === 'high' ? 0.6 : 0.9;
    for (let r = 0; r < rows; r++) {
      const z = -(W / 2 + APRON_M + 2 + r * 0.85);
      for (let x = -L / 2 - 3; x <= L / 2 + 3; x += step) place(x, 0.45 + r * 0.45, z);
      for (const side of [-1, 1]) {
        const x = side * (L / 2 + APRON_M + 3 + r * 0.85);
        for (let zz = -W / 2; zz <= W / 2; zz += step) place(x, 0.45 + r * 0.45, zz);
      }
    }
    for (const im of [mesh, heads]) {
      im.count = n;
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
    return { crowd: mesh, heads, count: n };
  }, [field, detail, rows]);
  useEffect(() => () => { for (const im of [crowd, heads]) { im.geometry.dispose(); (im.material as THREE.Material).dispose(); } }, [crowd, heads]);

  const L = field.lengthM, W = field.widthM;
  const tiers = Array.from({ length: rows }, (_, r) => r);
  return (
    <group>
      {tiers.map((r) => (
        <group key={r}>
          <mesh position={[0, 0.225 + r * 0.45 / 2, -(W / 2 + APRON_M + 2 + r * 0.85)]} receiveShadow>
            <boxGeometry args={[L + 7, 0.45 + r * 0.45, 0.85]} />
            <meshStandardMaterial color={r % 2 ? '#2a2f3a' : '#323846'} roughness={0.8} />
          </mesh>
          {[-1, 1].map((side) => (
            <mesh key={side} position={[side * (L / 2 + APRON_M + 3 + r * 0.85), 0.225 + r * 0.45 / 2, 0]} receiveShadow>
              <boxGeometry args={[0.85, 0.45 + r * 0.45, W + 2]} />
              <meshStandardMaterial color={r % 2 ? '#2a2f3a' : '#323846'} roughness={0.8} />
            </mesh>
          ))}
        </group>
      ))}
      {count > 0 && <><primitive object={crowd} /><primitive object={heads} /></>}
      {/* Panneaux publicitaires le long du terrain */}
      <mesh position={[0, 0.45, -(W / 2 + APRON_M - 0.4)]}>
        <boxGeometry args={[L + 2, 0.9, 0.1]} />
        <meshStandardMaterial color="#111318" emissive="#ff7a00" emissiveIntensity={0.25} roughness={0.5} />
      </mesh>
    </group>
  );
}

/** Éclairage de salle : ciel diffus, rampes au plafond, une lumière principale qui porte les ombres. */
function Lights({ field, detail }: { field: FieldSpec; detail: Detail }) {
  const L = field.lengthM, W = field.widthM;
  const sun = useMemo(() => {
    const d = new THREE.DirectionalLight('#fff4e5', 1.7);
    d.position.set(-9, 19, 11);
    d.castShadow = true;
    const size = detail === 'high' ? 4096 : 1024;
    d.shadow.mapSize.set(size, size);
    const cam = d.shadow.camera;
    cam.left = -L / 2 - 4; cam.right = L / 2 + 4; cam.top = W / 2 + 4; cam.bottom = -W / 2 - 4; cam.near = 1; cam.far = 60;
    d.shadow.bias = -0.0004;
    d.shadow.normalBias = 0.02;
    return d;
  }, [L, W, detail]);
  return (
    <>
      <hemisphereLight args={['#dfe8ff', '#3a2a1a', 0.32]} />
      <primitive object={sun} />
      <primitive object={sun.target} />
      {[-L / 3, 0, L / 3].map((x) => (
        <group key={x}>
          <pointLight position={[x, 13, 0]} intensity={34} distance={40} decay={1.6} color="#fff8ee" />
          <mesh position={[x, 14, 0]}>
            <boxGeometry args={[3, 0.2, 1.2]} />
            <meshBasicMaterial color="#fffdf5" />
          </mesh>
        </group>
      ))}
    </>
  );
}

export function Arena({ field, detail, paint }: { field: FieldSpec; detail: Detail; paint: string }) {
  const hoops = hasHoops(field);
  return (
    <>
      <Environment />
      <Lights field={field} detail={detail} />
      <Floor field={field} detail={detail} paint={paint} />
      {hoops && (
        <>
          <Hoop x={-field.lengthM / 2} facing={1} />
          <Hoop x={field.lengthM / 2} facing={-1} />
        </>
      )}
      <Stands field={field} detail={detail} />
    </>
  );
}
