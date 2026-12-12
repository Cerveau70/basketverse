/**
 * Carte de chaleur des tirs en 3D (F-IMM-02) : la densité des tirs est projetée sur le parquet de la salle 3D,
 * chaque tir est marqué au sol (disque pour un tir réussi, anneau sombre pour un tir manqué).
 */
import { Canvas, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { FieldSpec } from '@/engine/tactic/model';
import { useSceneQuality } from '@/theme/motion';
import { Arena } from './Arena';
import { heatGrid, paintHeat, toAttackingHalf, type ShotPoint } from './heat';
import { toWorld } from './scene3d';

function Controls() {
  const { camera, gl, invalidate } = useThree();
  useEffect(() => {
    const c = new OrbitControls(camera, gl.domElement);
    c.target.set(6.5, 0, 0);
    c.enableDamping = true;
    c.maxPolarAngle = Math.PI / 2 - 0.05;
    c.update();
    const onChange = () => invalidate();
    c.addEventListener('change', onChange);
    let raf = 0;
    const loop = () => { c.update(); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); c.removeEventListener('change', onChange); c.dispose(); };
  }, [camera, gl, invalidate]);
  return null;
}

function HeatLayer({ field, shots }: { field: FieldSpec; shots: ShotPoint[] }) {
  const texture = useMemo(() => {
    const c = document.createElement('canvas');
    const cols = 180, rows = Math.round((180 * field.widthM) / (field.lengthM / 2));
    paintHeat(c, heatGrid(shots, cols, rows, field.lengthM, field.widthM), cols, rows);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [field, shots]);
  useEffect(() => () => texture.dispose(), [texture]);
  const L = field.lengthM, W = field.widthM;
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[L / 4, 0.02, 0]}>
      <planeGeometry args={[L / 2, W]} />
      <meshBasicMaterial map={texture} transparent depthWrite={false} polygonOffset polygonOffsetFactor={-2} />
    </mesh>
  );
}

function Markers({ field, shots }: { field: FieldSpec; shots: ShotPoint[] }) {
  return (
    <>
      {shots.map((raw, i) => {
        const s = toAttackingHalf(raw);
        const p = toWorld(field, s.x, s.y);
        return s.made ? (
          <mesh key={i} position={[p.x, 0.03, p.z]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.2, 24]} />
            <meshStandardMaterial color="#16a34a" emissive="#0c5a26" roughness={0.5} />
          </mesh>
        ) : (
          <mesh key={i} position={[p.x, 0.03, p.z]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.12, 0.2, 24]} />
            <meshStandardMaterial color="#111827" roughness={0.6} />
          </mesh>
        );
      })}
    </>
  );
}

export function ShotHeat3D({ field, shots }: { field: FieldSpec; shots: ShotPoint[] }) {
  const quality = useSceneQuality();
  const [ready] = useState(true);
  if (quality === 'off') {
    return <div className="grid h-full place-items-center p-6 text-center text-sm text-muted-foreground">La vue 3D demande WebGL, indisponible sur cette machine.</div>;
  }
  const detail = quality === 'high' ? 'high' : 'low';
  return (
    <div className="relative h-full w-full bg-[#0b0d12]" role="img" aria-label={`Carte de chaleur 3D de ${shots.length} tirs`}>
      {ready && (
        <Canvas shadows dpr={detail === 'high' ? [1, 2] : 1} frameloop="demand"
          gl={{ antialias: detail === 'high', toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 0.95 }}
          camera={{ fov: 40, near: 0.1, far: 200, position: [-1, 11, 12] }}>
          <Arena field={field} detail={detail} paint="#c95a0c" />
          <HeatLayer field={field} shots={shots} />
          <Markers field={field} shots={shots} />
          <Controls />
        </Canvas>
      )}
      <p className="pointer-events-none absolute left-3 top-3 rounded-md bg-black/55 px-2 py-1 text-xs text-white">Faites glisser pour tourner · molette pour zoomer</p>
    </div>
  );
}

export default ShotHeat3D;
