/** Logique d'apprentissage : comprendre le principe, l'observer, le lire sur le terrain, le pratiquer, puis le valider. */
import type { ContentKind } from './learningApi';

export const STAGE: Record<ContentKind, { verb: string; color: string }> = {
  TEXT: { verb: 'Comprendre', color: '#17408b' },
  AUDIO: { verb: 'Écouter', color: '#17408b' },
  IMAGE: { verb: 'Observer', color: '#2f6fd6' },
  VIDEO: { verb: 'Observer', color: '#2f6fd6' },
  SCHEMA: { verb: 'Lire le jeu', color: '#0d2c66' },
  EXERCISE: { verb: 'Pratiquer', color: '#c9082a' },
  QUIZ: { verb: 'Valider', color: '#8e0620' },
};
