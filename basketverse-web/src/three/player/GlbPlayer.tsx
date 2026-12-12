/**
 * Basketteur chargé depuis un fichier .glb (modèle riggé fourni dans public/models/). Le modèle est cloné
 * avec son squelette (plusieurs joueurs partagent le même fichier), mis à l'échelle sur la taille voulue,
 * posé au sol, et le maillot prend la couleur de l'équipe (matériaux nommés « jersey », « maillot »,
 * « shirt » ou « uniform »). L'animation est choisie par nom de clip selon l'action.
 */
import { useFrame, useLoader } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { pickClip } from './modelSource';
import type { PlayerAction } from './poses';

const JERSEY = /jersey|maillot|shirt|uniform|kit/i;

export function GlbPlayer({ url, color, action, heightM = 2, animate = true, castShadow = false, timeOffset = 0 }: {
  url: string; color: string; action: PlayerAction; heightM?: number | undefined; animate?: boolean | undefined;
  castShadow?: boolean | undefined; timeOffset?: number | undefined;
}) {
  const gltf = useLoader(GLTFLoader, url);
  const owned = useRef<THREE.Material[]>([]);

  const model = useMemo(() => {
    const root = cloneSkinned(gltf.scene);
    const mats: THREE.Material[] = [];
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = castShadow;
      const tint = (m: THREE.Material) => {
        if (!JERSEY.test(m.name) || !(m instanceof THREE.MeshStandardMaterial)) return m;
        const c = m.clone();
        c.color = new THREE.Color(color);
        mats.push(c);
        return c;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(tint) : tint(mesh.material);
    });
    // Échelle sur la taille voulue, pieds posés au sol, centré
    const box = new THREE.Box3().setFromObject(root);
    const h = box.max.y - box.min.y;
    const k = h > 0 ? heightM / h : 1;
    root.scale.setScalar(k);
    const center = box.getCenter(new THREE.Vector3());
    root.position.set(-center.x * k, -box.min.y * k, -center.z * k);
    owned.current = mats;
    return root;
  }, [gltf, color, heightM, castShadow]);
  useEffect(() => () => { for (const m of owned.current) m.dispose(); }, [model]);

  const mixer = useMemo(() => new THREE.AnimationMixer(model), [model]);
  useEffect(() => {
    const i = pickClip(gltf.animations.map((a) => a.name), action);
    if (i < 0) return;
    const clip = gltf.animations[i]!;
    const act = mixer.clipAction(clip);
    act.reset().fadeIn(0.25).play();
    act.time = timeOffset % Math.max(clip.duration, 1e-3);
    if (!animate) mixer.update(0);
    return () => { act.fadeOut(0.25); };
  }, [mixer, gltf, action, animate, timeOffset]);
  useEffect(() => () => { mixer.stopAllAction(); mixer.uncacheRoot(model); }, [mixer, model]);

  useFrame((_, dt) => {
    if (animate) mixer.update(Math.min(dt, 0.1));
  });

  return <primitive object={model} />;
}
