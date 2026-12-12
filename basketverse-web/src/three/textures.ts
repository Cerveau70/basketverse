/**
 * Textures procédurales de la vue 3D, dessinées une fois dans des canvas (aucun fichier à télécharger) :
 * parquet en lames avec veinage et vernis, tracés et raquettes peintes lus dans le profil de sport,
 * ballon à grain et coutures, maillots numérotés.
 */
import * as THREE from 'three';
import { courtShapes } from '@/engine/tactic/court';
import type { FieldSpec } from '@/engine/tactic/model';
import { floorShapes } from './scene3d';

/** Marge de parquet autour du terrain (m), teintée plus foncée comme dans une salle. */
export const APRON_M = 2.5;

/** Générateur pseudo-aléatoire déterministe : même parquet à chaque ouverture. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Parquet du terrain + marge. Lames dans la longueur (comme sur un vrai terrain), teintes variées,
 * joints décalés et veinage ; raquettes peintes et lignes blanches de 5 cm d'après le profil.
 * Renvoie aussi une carte de relief (joints et veinage) pour accrocher la lumière.
 */
export function floorTextures(f: FieldSpec, pxPerM: number, paint: string): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const totalL = f.lengthM + 2 * APRON_M;
  const totalW = f.widthM + 2 * APRON_M;
  const W = Math.round(totalL * pxPerM);
  const H = Math.round(totalW * pxPerM);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const b = document.createElement('canvas');
  b.width = W;
  b.height = H;
  const bg = b.getContext('2d')!;
  bg.fillStyle = '#808080';
  bg.fillRect(0, 0, W, H);

  const rand = rng(20261211);
  const plankW = Math.max(3, Math.round(0.07 * pxPerM));
  for (let y = 0; y < H; y += plankW) {
    let x = -Math.floor(rand() * pxPerM * 2);
    while (x < W) {
      const len = Math.round((1.2 + rand() * 2.4) * pxPerM);
      // Érable clair, légères variations de teinte d'une lame à l'autre
      const l = 50 + rand() * 9;
      const s = 50 + rand() * 14;
      const h = 27 + rand() * 6;
      g.fillStyle = `hsl(${h} ${s}% ${l}%)`;
      g.fillRect(x, y, len, plankW);
      // Veinage
      g.globalAlpha = 0.08 + rand() * 0.06;
      g.strokeStyle = '#7a4a22';
      g.lineWidth = 1;
      for (let k = 0; k < 3; k++) {
        const yy = y + rand() * plankW;
        g.beginPath();
        g.moveTo(x, yy);
        for (let xx = x; xx < x + len; xx += pxPerM * 0.3) g.lineTo(xx, yy + Math.sin(xx * 0.05 + k) * plankW * 0.25);
        g.stroke();
      }
      g.globalAlpha = 1;
      // Joints (couleur + relief)
      g.fillStyle = 'rgba(60,30,10,0.35)';
      g.fillRect(x, y, 1, plankW);
      bg.fillStyle = '#5a5a5a';
      bg.fillRect(x, y, 1, plankW);
      x += len;
    }
    g.fillStyle = 'rgba(60,30,10,0.25)';
    g.fillRect(0, y, W, 1);
    bg.fillStyle = '#666666';
    bg.fillRect(0, y, W, 1);
  }

  const m = (v: number) => (v + APRON_M) * pxPerM;
  // Marge teintée (hors du terrain)
  g.fillStyle = 'rgba(70,30,8,0.62)';
  g.fillRect(0, 0, W, m(0));
  g.fillRect(0, m(f.widthM), W, H - m(f.widthM));
  g.fillRect(0, m(0), m(0), m(f.widthM) - m(0));
  g.fillRect(m(f.lengthM), m(0), W - m(f.lengthM), m(f.widthM) - m(0));

  const shapes = floorShapes(courtShapes(f), f);
  // Peinture des raquettes et du cercle central (couleur de l'équipe, vernis par-dessus)
  g.fillStyle = paint;
  g.globalAlpha = 0.9;
  for (const s of shapes) {
    if (s.kind === 'rect' && s.fill) g.fillRect(m(s.x), m(s.y), s.w * pxPerM, s.h * pxPerM);
    if (s.kind === 'circle') {
      g.beginPath();
      g.arc(m(s.x), m(s.y), s.r * pxPerM, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.globalAlpha = 1;
  // Logo central discret
  g.save();
  g.translate(m(f.lengthM / 2), m(f.widthM / 2));
  g.fillStyle = 'rgba(255,255,255,0.9)';
  g.font = `900 ${Math.round(0.42 * pxPerM)}px "Inter", system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('BASKETVERSE', 0, 0);
  g.restore();

  // Lignes blanches de 5 cm
  g.strokeStyle = '#f8f8f4';
  g.lineWidth = Math.max(2, 0.05 * pxPerM);
  g.lineJoin = 'round';
  for (const s of shapes) {
    g.setLineDash(s.kind === 'line' && s.dash ? [0.3 * pxPerM, 0.3 * pxPerM] : []);
    g.beginPath();
    if (s.kind === 'rect') g.rect(m(s.x), m(s.y), s.w * pxPerM, s.h * pxPerM);
    else if (s.kind === 'circle') g.arc(m(s.x), m(s.y), s.r * pxPerM, 0, Math.PI * 2);
    else {
      g.moveTo(m(s.points[0]!), m(s.points[1]!));
      for (let i = 2; i < s.points.length; i += 2) g.lineTo(m(s.points[i]!), m(s.points[i + 1]!));
    }
    g.stroke();
  }
  g.setLineDash([]);

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const bump = new THREE.CanvasTexture(b);
  return { map, bump };
}

/** Ballon : orange à grain, huit coutures noires. */
export function ballTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#d4581b';
  g.fillRect(0, 0, 512, 256);
  const rand = rng(7);
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = rand() > 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,190,140,0.10)';
    g.fillRect(rand() * 512, rand() * 256, 1.5, 1.5);
  }
  g.strokeStyle = '#1b1b1b';
  g.lineWidth = 5;
  // Équateur et méridien
  g.beginPath(); g.moveTo(0, 128); g.lineTo(512, 128); g.stroke();
  for (const x of [128, 384]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 256); g.stroke(); }
  // Coutures courbes
  for (const x0 of [0, 256]) {
    g.beginPath();
    for (let y = 0; y <= 256; y += 4) g.lineTo(x0 + 128 + Math.sin((y / 256) * Math.PI) * 90 - 90, y);
    g.stroke();
    g.beginPath();
    for (let y = 0; y <= 256; y += 4) g.lineTo(x0 + 128 - Math.sin((y / 256) * Math.PI) * 90 + 90, y);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const jerseyCache = new Map<string, THREE.CanvasTexture>();

/** Maillot : couleur de l'équipe, numéro (ou libellé) au dos et sur la poitrine, liserés. */
export function jerseyTexture(color: string, ink: string, label: string): THREE.CanvasTexture {
  const key = `${color}|${ink}|${label}`;
  const hit = jerseyCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = color;
  g.fillRect(0, 0, 512, 256);
  // Tissu : légère trame
  g.globalAlpha = 0.06;
  g.fillStyle = ink;
  for (let y = 0; y < 256; y += 3) g.fillRect(0, y, 512, 1);
  g.globalAlpha = 1;
  // Liserés d'encolure et d'emmanchure
  g.fillStyle = ink;
  g.globalAlpha = 0.85;
  g.fillRect(0, 0, 512, 10);
  g.globalAlpha = 1;
  g.fillStyle = ink;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const text = label.slice(0, 3);
  // Dos (centre de la texture) et poitrine (bord, enroulé sur le cylindre)
  g.font = `900 ${text.length > 2 ? 92 : 120}px "Inter", system-ui, sans-serif`;
  g.fillText(text, 384, 132);
  g.font = `900 ${text.length > 2 ? 52 : 64}px "Inter", system-ui, sans-serif`;
  g.fillText(text, 128, 110);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  jerseyCache.set(key, t);
  return t;
}
