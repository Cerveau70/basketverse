import { describe, expect, it } from 'vitest';
import { formBefore, headToHead, leaders, matchesQuery, recordOf, recordText, sortPlayers, type SeasonGame, type SeasonPlayer } from './matchInsights';

const g = (id: string, date: string, opponent: string, outcome: SeasonGame['outcome']): SeasonGame => ({
  gameId: id, date, opponent, home: true, ourScore: outcome ? 70 : null, theirScore: outcome ? 60 : null, outcome, computedPoints: null, fgPct: null, events: 0,
});
const p = (id: string, last: string, num: number | null, games: number, averages: Record<string, number>): SeasonPlayer => ({
  player: { id, label: `#${num} ${last}`, firstName: 'A', lastName: last, jerseyNumber: num, available: true, unavailableReason: null },
  games, totals: { playerId: id, minutes: null, values: {}, pct: {} }, averages,
});

const GAMES = [g('1', '2026-11-01', 'Aigles', 'WIN'), g('3', '2026-11-15', 'Lions', 'LOSS'), g('2', '2026-11-08', 'Aigles de Daloa', 'WIN'),
  g('4', '2026-11-22', 'aigles', 'DRAW'), g('5', '2026-12-20', 'Lions', null)];

describe('matchInsights', () => {
  it('forme : résultats connus avant la date, dans l’ordre chronologique', () => {
    expect(formBefore(GAMES, null)).toEqual(['WIN', 'WIN', 'LOSS', 'DRAW']);
    expect(formBefore(GAMES, '2026-11-15')).toEqual(['WIN', 'WIN']);
    expect(formBefore(GAMES, null, 2)).toEqual(['LOSS', 'DRAW']);
  });
  it('bilan', () => {
    expect(recordText(recordOf(GAMES))).toBe('2 - 1 - 1');
    expect(recordText({ wins: 3, losses: 0, draws: 0 })).toBe('3 - 0');
  });
  it('confrontations : nom sans casse, plus récente d’abord, match courant exclu', () => {
    expect(headToHead(GAMES, 'AIGLES').map((x) => x.gameId)).toEqual(['4', '1']);
    expect(headToHead(GAMES, 'Aigles', '4').map((x) => x.gameId)).toEqual(['1']);
    expect(headToHead(GAMES, 'Lions').map((x) => x.gameId)).toEqual(['3']);
  });
  const PLAYERS = [p('a', 'Kone', 4, 3, { pts: 14, reb: 3 }), p('b', 'Aka', 6, 3, { pts: 18 }), p('c', 'Diallo', 9, 0, { pts: 30 })];
  it('meneurs : joueurs ayant joué, valeur décroissante', () => {
    expect(leaders(PLAYERS, 'pts').map((x) => x.player.player.id)).toEqual(['b', 'a']);
    expect(leaders(PLAYERS, 'reb').map((x) => x.value)).toEqual([3]);
  });
  it('tri : nombres, noms, valeurs manquantes en fin', () => {
    expect(sortPlayers(PLAYERS, 'reb', 'desc').map((x) => x.player.id)).toEqual(['a', 'b', 'c']);
    expect(sortPlayers(PLAYERS, 'reb', 'asc').map((x) => x.player.id)).toEqual(['a', 'b', 'c']);
    expect(sortPlayers(PLAYERS, 'name', 'asc').map((x) => x.player.id)).toEqual(['b', 'c', 'a']);
    expect(sortPlayers(PLAYERS, 'pts', 'asc').map((x) => x.player.id)).toEqual(['a', 'b', 'c']);
  });
  it('recherche : nom ou numéro', () => {
    expect(matchesQuery(PLAYERS[0]!, 'koné')).toBe(true);
    expect(matchesQuery(PLAYERS[0]!, '#4')).toBe(true);
    expect(matchesQuery(PLAYERS[0]!, '4')).toBe(true);
    expect(matchesQuery(PLAYERS[0]!, '6')).toBe(false);
  });
});
