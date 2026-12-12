import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, onMutation } from './client';

const reply = (status: number, body: unknown = {}) =>
  vi.fn(async () => new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

describe('écritures signalées pour les retours sonores (F-IMM-04)', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('succès et refus des écritures ; lectures et calculs silencieux', async () => {
    const heard: [boolean, string][] = [];
    const off = onMutation((ok, path) => heard.push([ok, path]));
    vi.stubGlobal('fetch', reply(200, { id: 1 }));
    await api('/teams/t/players', { method: 'POST', body: '{}' });
    await api('/teams/t/players');
    await api('/games/g/rotation/analysis', { method: 'POST', body: '{}' });
    await api('/me/tours/PLAYER-1', { method: 'PUT', body: '{}' });
    vi.stubGlobal('fetch', reply(403, { code: 'FORBIDDEN', status: 403 }));
    await expect(api('/players/p', { method: 'PUT', body: '{}' })).rejects.toBeTruthy();
    off();
    expect(heard).toEqual([[true, '/teams/t/players'], [false, '/players/p']]);
  });
});
