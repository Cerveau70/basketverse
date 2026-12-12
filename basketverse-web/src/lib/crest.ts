/**
 * Blasons d'équipe et avatars sportifs générés (identité visuelle sans fichier à fournir) : tout est déduit,
 * de façon stable, du nom de l'équipe ou de l'identifiant du joueur. Fonctions pures, testées.
 */

/** Hachage FNV-1a 32 bits : même entrée, même blason, sur toutes les machines. */
export function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** Mots vides ignorés pour le monogramme (« Étoiles d'Abidjan » → « EA »). */
const STOP = new Set(['de', 'des', 'du', 'la', 'le', 'les', 'et', 'the', 'of', 'fc', 'bc', 'club']);

export function monogram(teamName: string): string {
  const words = teamName
    .replace(/[’']/g, ' ')
    .split(/[\s-]+/)
    .filter((w) => /\p{L}|\d/u.test(w) && !STOP.has(w.toLocaleLowerCase('fr-FR')) && w.length > 1);
  if (words.length === 0) return (teamName.trim()[0] ?? '?').toLocaleUpperCase('fr-FR');
  if (words.length === 1) return words[0]!.slice(0, 2).toLocaleUpperCase('fr-FR');
  return words.slice(0, 3).map((w) => w[0]!).join('').toLocaleUpperCase('fr-FR');
}

export type CrestShape = 'shield' | 'round' | 'hex';
export type CrestEmblem = 'ball' | 'star' | 'hoop' | 'flame';

export interface CrestSpec {
  shape: CrestShape;
  emblem: CrestEmblem;
  /** Couleur principale (fond du blason) */
  primary: string;
  /** Couleur de bordure et du monogramme */
  secondary: string;
  monogram: string;
}

/** Palette bleu / blanc / rouge : fonds bleus ou rouges, contour et monogramme blancs. */
const PRIMARIES = ['#17408b', '#0a1a38', '#c9082a', '#1d428a', '#8a0a22'];
const SECONDARIES = ['#ffffff', '#f4f7fc', '#dfe7f5', '#ffffff'];
const SHAPES: CrestShape[] = ['shield', 'round', 'hex'];
const EMBLEMS: CrestEmblem[] = ['ball', 'star', 'hoop', 'flame'];

/** Blason stable d'une équipe ; `accent` (couleur de l'application générée) remplace le blanc. */
export function crestFor(teamName: string, accent?: string | null): CrestSpec {
  const h = hash(teamName.toLocaleLowerCase('fr-FR'));
  return {
    shape: SHAPES[h % SHAPES.length]!,
    emblem: EMBLEMS[(h >>> 3) % EMBLEMS.length]!,
    primary: PRIMARIES[(h >>> 6) % PRIMARIES.length]!,
    secondary: accent && /^#[0-9a-f]{6}$/i.test(accent) ? accent : SECONDARIES[(h >>> 9) % SECONDARIES.length]!,
    monogram: monogram(teamName),
  };
}

/** Couleur de texte lisible sur un fond donné (#rrggbb). */
export function inkFor(hex: string): string {
  const n = parseInt(hex.replace('#', ''), 16);
  if (Number.isNaN(n)) return '#ffffff';
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.55 ? '#111111' : '#ffffff';
}

/** Tons de peau et coupes pour les silhouettes par défaut (choisis par l'identifiant du joueur). */
const SKINS = ['#3b2219', '#5c3a26', '#6f4630', '#8a5a3c', '#a26b47', '#c28a63', '#e0b48f'];
export type HairStyle = 'short' | 'buzz' | 'afro' | 'braids';
const HAIRS: HairStyle[] = ['short', 'buzz', 'afro', 'braids'];

export interface AvatarSpec { skin: string; hair: HairStyle; jersey: string; ink: string }

export function avatarFor(playerId: string, jersey = '#17408b'): AvatarSpec {
  const h = hash(playerId);
  return { skin: SKINS[h % SKINS.length]!, hair: HAIRS[(h >>> 4) % HAIRS.length]!, jersey, ink: inkFor(jersey) };
}
