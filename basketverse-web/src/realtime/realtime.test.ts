import { describe, expect, it } from 'vitest';
import { backoffDelay, parseSignal } from './realtime';

describe('canal temps réel', () => {
  it('reconnexion à délai croissant plafonné', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 20].map(backoffDelay)).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000]);
  });
  it('lit seulement les signaux de changement valides', () => {
    expect(parseSignal('{"type":"changed","teamId":"t1","topic":"games","at":"2026-12-12T10:00:00Z"}'))
      .toEqual({ teamId: 't1', topic: 'games', at: '2026-12-12T10:00:00Z' });
    expect(parseSignal('{"type":"subscribed","teamId":"t1"}')).toBeNull();
    expect(parseSignal('{"type":"changed","teamId":3}')).toBeNull();
    expect(parseSignal('pas du json')).toBeNull();
  });
});
