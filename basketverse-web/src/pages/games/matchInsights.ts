/**
 * Lectures dérivées du calendrier et du bilan de saison : forme (5 derniers résultats), confrontations avec un
 * adversaire, meneurs statistiques, tri du tableau des joueurs. Données pures, testées ; aucun appel serveur.
 */
import type { Outcome, Season } from './matchApi';

export type SeasonGame = Season['games'][number];
export type SeasonPlayer = Season['players'][number];

/** Lettre de forme affichée dans les pastilles : V (victoire), D (défaite), N (nul). */
export const FORM_LETTER: Record<Outcome, string> = { WIN: 'V', LOSS: 'D', DRAW: 'N' };

const byDate = (a: SeasonGame, b: SeasonGame) => a.date.localeCompare(b.date);

/**
 * Forme avant une date (exclue) : les {@code n} derniers résultats connus, du plus ancien au plus récent.
 * Sans date : les derniers résultats de la saison.
 */
export function formBefore(games: SeasonGame[], before: string | null, n = 5): Outcome[] {
  return games
    .filter((g) => g.outcome !== null && (before === null || g.date < before))
    .sort(byDate)
    .slice(-n)
    .map((g) => g.outcome as Outcome);
}

/** Bilan victoires-défaites (et nuls s'il y en a) : « 3 - 1 » ou « 3 - 1 - 1 ». */
export function recordText(r: { wins: number; losses: number; draws: number }): string {
  return r.draws > 0 ? `${r.wins} - ${r.losses} - ${r.draws}` : `${r.wins} - ${r.losses}`;
}

/** Bilan calculé sur une liste de matchs joués. */
export function recordOf(games: SeasonGame[]): { wins: number; losses: number; draws: number } {
  const r = { wins: 0, losses: 0, draws: 0 };
  for (const g of games) {
    if (g.outcome === 'WIN') r.wins++;
    else if (g.outcome === 'LOSS') r.losses++;
    else if (g.outcome === 'DRAW') r.draws++;
  }
  return r;
}

const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();

/** Confrontations déjà jouées contre un adversaire (nom comparé sans accents ni casse), la plus récente d'abord. */
export function headToHead(games: SeasonGame[], opponent: string, excludeGameId?: string): SeasonGame[] {
  const key = norm(opponent);
  return games
    .filter((g) => g.gameId !== excludeGameId && g.outcome !== null && norm(g.opponent) === key)
    .sort((a, b) => byDate(b, a));
}

/** Meneurs d'une statistique (moyenne par match), parmi les joueurs ayant au moins un match. */
export function leaders(players: SeasonPlayer[], metric: string, n = 3): { player: SeasonPlayer; value: number }[] {
  return players
    .filter((p) => p.games > 0 && typeof p.averages[metric] === 'number')
    .map((p) => ({ player: p, value: p.averages[metric] as number }))
    .sort((a, b) => b.value - a.value || a.player.player.lastName.localeCompare(b.player.player.lastName, 'fr'))
    .slice(0, n);
}

export type SortDir = 'asc' | 'desc';

/** Valeur triable d'une colonne du tableau des joueurs : nom, matchs joués ou moyenne. */
export function playerSortValue(p: SeasonPlayer, key: string): string | number {
  if (key === 'name') return `${p.player.lastName} ${p.player.firstName}`;
  if (key === 'games') return p.games;
  if (key === 'number') return p.player.jerseyNumber ?? 999;
  return p.averages[key] ?? -1;
}

/** Tri stable du tableau des joueurs ; les valeurs manquantes restent en fin de liste. */
export function sortPlayers(players: SeasonPlayer[], key: string, dir: SortDir): SeasonPlayer[] {
  const sign = dir === 'asc' ? 1 : -1;
  return players
    .map((p, i) => ({ p, i }))
    .sort((a, b) => {
      const va = playerSortValue(a.p, key);
      const vb = playerSortValue(b.p, key);
      if (typeof va === 'string' && typeof vb === 'string') return sign * va.localeCompare(vb, 'fr') || a.i - b.i;
      const na = va as number;
      const nb = vb as number;
      if (na === -1 && nb !== -1) return 1;
      if (nb === -1 && na !== -1) return -1;
      return sign * (na - nb) || a.i - b.i;
    })
    .map((x) => x.p);
}

/** Recherche dans le tableau des joueurs : nom, prénom ou numéro. */
export function matchesQuery(p: SeasonPlayer, q: string): boolean {
  const k = norm(q);
  if (!k) return true;
  const { firstName, lastName, jerseyNumber } = p.player;
  return norm(`${firstName} ${lastName}`).includes(k) || norm(`${lastName} ${firstName}`).includes(k)
    || (jerseyNumber !== null && `#${jerseyNumber}`.startsWith(k.startsWith('#') ? k : `#${k}`));
}
