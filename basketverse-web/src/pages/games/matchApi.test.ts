import { describe, expect, it } from 'vitest';
import { eventLabel, lastEvent, metricOf, objectiveMetrics, pct, type Catalog } from './matchApi';

const c: Catalog = {
  sport: 'basketball', version: 1,
  scoring: [{ code: 'fg2', label: 'Tir à 2 points', shortLabel: '2 pts', points: 2, fieldGoal: true }, { code: 'ft', label: 'Lancer franc', shortLabel: 'LF', points: 1, fieldGoal: false }],
  fieldGoal: { code: 'fg', label: 'Tirs', shortLabel: 'Tirs' },
  counters: [{ code: 'tov', label: 'Perte de balle', shortLabel: 'BP', lowerIsBetter: true }],
  totals: [{ code: 'reb', label: 'Rebonds', shortLabel: 'REB', sum: ['oreb', 'dreb'] }], shotZones: null, benchmarks: [],
};

describe('matchs — affichage', () => {
  it('libelle les événements et les métriques depuis le catalogue', () => {
    expect(eventLabel(c, 'fg2', true)).toBe('Tir à 2 points réussi');
    expect(eventLabel(c, 'tov', null)).toBe('Perte de balle');
    expect(objectiveMetrics(c).map((m) => m.code)).toEqual(['pts', 'fg2_pct', 'ft_pct', 'fg_pct', 'tov', 'reb']);
  });

  it('lit une métrique et retrouve la dernière saisie', () => {
    const line = { playerId: null, minutes: null, values: { pts: 12 }, pct: { fg_pct: 50 } };
    expect(metricOf(line, 'pts')).toBe(12);
    expect(metricOf(line, 'fg_pct')).toBe(50);
    const ev = [
      { id: 'a', playerId: 'p', type: 'fg2', made: true, period: null, videoT: null, x: null, y: null },
      { id: 'b', playerId: 'p', type: 'fg2', made: false, period: null, videoT: null, x: null, y: null },
      { id: 'c', playerId: 'p', type: 'fg2', made: true, period: null, videoT: null, x: null, y: null },
    ];
    expect(lastEvent(ev, 'p', 'fg2', false)?.id).toBe('b');
    expect(lastEvent(ev, 'p', 'fg2', true)?.id).toBe('c');
    expect(pct(null)).toBe('—');
  });
});
