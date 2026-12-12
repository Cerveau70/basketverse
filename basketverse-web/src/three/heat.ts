/**
 * Carte de chaleur des tirs (F-IMM-02) : densité des tirs sur le demi-terrain d'attaque, lissée par un noyau
 * gaussien, et rampe de couleur séquentielle à une seule teinte (orange clair → orange brûlé), du transparent
 * (aucun tir) à l'opaque (zone la plus utilisée). Fonctions pures, partagées par la vue 2D et la vue 3D.
 */

export interface ShotPoint { x: number; y: number; made: boolean }

/** Ramène un tir dans le demi-terrain d'attaque (panier de droite) : un tir à gauche est tourné de 180°. */
export function toAttackingHalf<T extends { x: number; y: number }>(s: T): T {
  return s.x < 0.5 ? { ...s, x: 1 - s.x, y: 1 - s.y } : s;
}

/**
 * Densité sur une grille couvrant le demi-terrain droit (colonnes de x = 0,5 à 1, lignes de y = 0 à 1),
 * normalisée entre 0 et 1. `sigma` en mètres.
 */
export function heatGrid(shots: ShotPoint[], cols: number, rows: number, lengthM: number, widthM: number, sigma = 1.1): Float32Array {
  const grid = new Float32Array(cols * rows);
  const halfL = lengthM / 2;
  const two = 2 * sigma * sigma;
  const reach = sigma * 3;
  for (const raw of shots) {
    const s = toAttackingHalf(raw);
    const sx = (s.x - 0.5) * lengthM, sz = s.y * widthM;
    const c0 = Math.max(0, Math.floor(((sx - reach) / halfL) * cols)), c1 = Math.min(cols - 1, Math.ceil(((sx + reach) / halfL) * cols));
    const r0 = Math.max(0, Math.floor(((sz - reach) / widthM) * rows)), r1 = Math.min(rows - 1, Math.ceil(((sz + reach) / widthM) * rows));
    for (let r = r0; r <= r1; r++) {
      const cz = ((r + 0.5) / rows) * widthM;
      for (let c = c0; c <= c1; c++) {
        const cx = ((c + 0.5) / cols) * halfL;
        const d2 = (cx - sx) ** 2 + (cz - sz) ** 2;
        grid[r * cols + c]! += Math.exp(-d2 / two);
      }
    }
  }
  let max = 0;
  for (const v of grid) max = Math.max(max, v);
  if (max > 0) for (let i = 0; i < grid.length; i++) grid[i] = grid[i]! / max;
  return grid;
}

/** Rampe séquentielle (une teinte) : [r, g, b, a] pour une densité 0–1. */
const STOPS: [number, [number, number, number]][] = [
  [0, [254, 237, 222]],
  [0.35, [253, 174, 107]],
  [0.7, [241, 105, 19]],
  [1, [140, 45, 4]],
];
export function heatColor(v: number): [number, number, number, number] {
  if (v <= 0.03) return [0, 0, 0, 0];
  let i = 1;
  while (i < STOPS.length - 1 && v > STOPS[i]![0]) i++;
  const [a, ca] = STOPS[i - 1]!;
  const [b, cb] = STOPS[i]!;
  const k = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return [0, 1, 2].map((j) => Math.round(ca[j]! + (cb[j]! - ca[j]!) * k)).concat(Math.round(70 + 150 * Math.min(1, v))) as [number, number, number, number];
}

/** Dessine la grille dans un canvas (largeur = demi-longueur, hauteur = largeur du terrain). */
export function paintHeat(canvas: HTMLCanvasElement, grid: Float32Array, cols: number, rows: number) {
  canvas.width = cols;
  canvas.height = rows;
  const g = canvas.getContext('2d')!;
  const img = g.createImageData(cols, rows);
  for (let i = 0; i < grid.length; i++) {
    const [r, gg, b, a] = heatColor(grid[i]!);
    img.data[i * 4] = r; img.data[i * 4 + 1] = gg; img.data[i * 4 + 2] = b; img.data[i * 4 + 3] = a;
  }
  g.putImageData(img, 0, 0);
}

/** Réussite par zone (tableau équivalent à la carte, pour l'accessibilité) : raquette, mi-distance, 3 points. */
export function zoneSummary(shots: (ShotPoint & { type: string })[], lengthM: number, widthM: number) {
  const zones = { paint: { label: 'Près du panier (moins de 3 m)', made: 0, att: 0 }, mid: { label: 'Mi-distance', made: 0, att: 0 }, three: { label: 'Tirs à 3 points', made: 0, att: 0 } };
  for (const raw of shots) {
    const s = toAttackingHalf(raw);
    const d = Math.hypot(s.x * lengthM - (lengthM - 1.575), s.y * widthM - widthM / 2);
    const z = s.type === 'fg3' ? zones.three : d < 3 ? zones.paint : zones.mid;
    z.att++;
    if (s.made) z.made++;
  }
  return Object.values(zones);
}
