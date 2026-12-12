import { describe, expect, it } from 'vitest';
import { clipsOf, parseMarker, summarize, tagColor, tagLabel, TAGS } from './gameTags';

const tag = (c: string) => TAGS.find((t) => t.code === c)!;
const ev = (c: string, made: boolean | null, t = 10, player: string | null = null) => parseMarker({ t, label: tagLabel(tag(c), made, player), color: tagColor(tag(c), made) }, 0);

describe('actions de jeu sur la vidéo', () => {
  it('retrouve l\'action, le résultat et le joueur depuis le marqueur', () => {
    for (const t of TAGS) expect(ev(t.code, t.shot ? true : null, 5, 'Curry')).toMatchObject({ tag: t, made: t.shot ? true : null, player: 'Curry' });
    expect(ev('three', false).made).toBe(false);
    expect(parseMarker({ t: 1, label: 'Repère 0:01' }, 0).tag).toBeNull();
    expect(parseMarker({ t: 1, label: 'Contre-attaque' }, 0).tag?.code).toBe('break');
  });

  it('a des raccourcis uniques, sans conflit avec le lecteur', () => {
    const keys = TAGS.map((t) => t.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of ['k', ' ', ',', '.', '0', '+', '-']) expect(keys).not.toContain(k);
  });

  it('résume la feuille d\'actions', () => {
    const s = summarize([ev('three', true), ev('three', false), ev('mid', true), ev('ft', true), ev('oreb', null), ev('stl', null), ev('tov', null)]);
    expect(s).toEqual({ points: 6, made: 2, attempts: 3, rebounds: 1, assists: 0, turnovers: 1, stops: 1 });
  });

  it('fusionne les séquences qui se chevauchent', () => {
    expect(clipsOf([ev('mid', true, 4), ev('mid', true, 9), ev('mid', true, 60)], 62)).toEqual([{ from: 0, to: 12, index: 0 }, { from: 55, to: 62, index: 0 }]);
  });

  it('respecte la limite de longueur du serveur', () => {
    expect(tagLabel(tag('dreb'), null, 'x'.repeat(80)).length).toBe(60);
  });
});
