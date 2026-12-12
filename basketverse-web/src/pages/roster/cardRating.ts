/** Note sur 100 à partir d'une moyenne sur l'échelle du profil (ex. 7,4 / 10 → 74). */
export function cardRating(overall: number | null | undefined, max: number): number | null {
  if (overall == null || !(max > 0)) return null;
  return Math.max(0, Math.min(99, Math.round((overall / max) * 100)));
}
