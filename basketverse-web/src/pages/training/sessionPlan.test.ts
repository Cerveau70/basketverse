import { describe, expect, it } from 'vitest';
import { totalDuration } from '@/engine/tactic/playback';
import { drillSteps, loadLevel, matchAdvice, sessionGaps, sessionLoad } from './sessionPlan';

const full = [{ phaseCode: 'warmup', minutes: 15 }, { phaseCode: 'defensive_drills', minutes: 40 }, { phaseCode: 'game_situations', minutes: 30 }, { phaseCode: 'cooldown', minutes: 10 }];

describe('lecture d\'une séance', () => {
  it('pondère les minutes par l\'intensité', () => {
    expect(sessionLoad(full)).toBe(71);
    expect(loadLevel(sessionLoad(full))).toBe('high');
    expect(loadLevel(sessionLoad([{ phaseCode: 'cooldown', minutes: 30 }]))).toBe('light');
  });

  it('alerte pour une grosse séance la veille d\'un match', () => {
    expect(matchAdvice('2026-12-12', 71, [{ date: '2026-12-13' }])?.warn).toBe(true);
    expect(matchAdvice('2026-12-12', 30, [{ date: '2026-12-13' }])?.warn).toBe(false);
    expect(matchAdvice('2026-12-14', 71, [{ date: '2026-12-13' }])?.label).toContain('Lendemain');
    expect(matchAdvice('2026-12-10', 71, [{ date: '2026-12-13' }])).toBeNull();
  });

  it('signale les étapes manquantes', () => {
    expect(sessionGaps(full)).toEqual([]);
    expect(sessionGaps([{ phaseCode: 'team_tactics', minutes: 70 }])).toHaveLength(3);
    expect(sessionGaps([])).toEqual([]);
  });

  it('donne un schéma cohérent à chaque famille de compétences', () => {
    for (const s of ['free_throw', 'three_point', 'layup', 'passing', 'block', 'steal', 'dribble', 'endurance']) {
      const steps = drillSteps([s]);
      expect(totalDuration(steps)).toBeGreaterThan(1000);
      for (const st of steps) {
        const ids = new Set(st.elements.map((e) => e.id));
        expect(ids.size).toBe(st.elements.length);
        for (const d of st.drawings) expect(ids.has(d.elementId!)).toBe(true);
        for (const e of st.elements) expect(e.x >= 0.5 && e.x <= 1 && e.y >= 0 && e.y <= 1).toBe(true);
      }
    }
  });
});
