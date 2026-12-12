/**
 * Habillages du tableau tactique : tableau blanc magnétique, tableau noir (craie) et parquet. Seul le rendu
 * change ; le modèle (positions, tracés, couleurs choisies) reste le même et s'exporte tel qu'affiché.
 * Données pures, testées.
 */

export type BoardSkin = 'whiteboard' | 'chalkboard' | 'parquet';

export const BOARD_SKINS: readonly BoardSkin[] = ['whiteboard', 'chalkboard', 'parquet'];

export const SKIN_LABELS: Record<BoardSkin, string> = {
  whiteboard: 'Tableau blanc',
  chalkboard: 'Tableau noir',
  parquet: 'Parquet',
};

export interface SkinPalette {
  /** Surface du terrain */
  floor: string;
  /** Zone autour du terrain (dans le cadre) */
  surround: string;
  lines: string;
  /** Raquettes */
  paint: string;
  /** Encre par défaut des tracés (feutre, craie) */
  ink: string;
  /** Aimants : équipe et adversaire */
  team: string;
  opponent: string;
  /** Contour des aimants (lisibilité sur la surface) */
  rim: string;
  /** Ombre portée des aimants */
  shadow: number;
}

export const SKINS: Record<BoardSkin, SkinPalette> = {
  whiteboard: {
    floor: '#fbfbf9', surround: '#eceae4', lines: '#1a1a1a', paint: 'rgba(249, 115, 22, 0.10)', ink: '#151515',
    team: '#f97316', opponent: '#1f2228', rim: '#3b1a05', shadow: 0.3,
  },
  chalkboard: {
    floor: '#1f2a26', surround: '#18201d', lines: 'rgba(240, 240, 232, 0.85)', paint: 'rgba(255, 255, 255, 0.06)', ink: '#f2f2ea',
    team: '#f97316', opponent: '#e8e8e8', rim: '#0b0b0c', shadow: 0.45,
  },
  parquet: {
    floor: '#d9a066', surround: '#2a2018', lines: '#ffffff', paint: 'rgba(150, 62, 18, 0.28)', ink: '#111111',
    team: '#f97316', opponent: '#1f2937', rim: '#111111', shadow: 0.3,
  },
};

/** Feutres proposés : « auto » suit l'encre de l'habillage (noir au feutre, blanc à la craie). */
export const PENS: readonly { id: string; color: string | null; label: string }[] = [
  { id: 'auto', color: null, label: 'Feutre de l\'habillage' },
  { id: 'red', color: '#dc2626', label: 'Rouge' },
  { id: 'blue', color: '#2563eb', label: 'Bleu' },
  { id: 'green', color: '#16a34a', label: 'Vert' },
  { id: 'orange', color: '#f97316', label: 'Orange' },
];

/** Teintes claire et sombre d'une couleur d'aimant, pour le relief (dégradé radial). */
export function magnetShades(hex: string): { light: string; base: string; dark: string } {
  const n = parseInt(hex.replace('#', ''), 16);
  if (Number.isNaN(n) || hex.length !== 7) return { light: hex, base: hex, dark: hex };
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const mix = (t: number, k: number) => ch.map((c) => Math.round(c + (t - c) * k));
  const css = (c: number[]) => `#${c.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('')}`;
  return { light: css(mix(255, 0.45)), base: hex.toLowerCase(), dark: css(mix(0, 0.45)) };
}

const KEY = 'bv.boardSkin';

export function readSkin(): BoardSkin {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'whiteboard' || v === 'chalkboard' || v === 'parquet' ? v : 'whiteboard';
  } catch {
    return 'whiteboard';
  }
}

export function storeSkin(skin: BoardSkin): void {
  try {
    localStorage.setItem(KEY, skin);
  } catch {
    // stockage indisponible : choix valable pour la session
  }
}
