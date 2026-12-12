import { describe, expect, it } from 'vitest';
import { looksLikeModel, pickClip } from './modelSource';

describe('modèles .glb facultatifs', () => {
  it('refuse la page HTML de repli et les fichiers vides', () => {
    expect(looksLikeModel(200, 'model/gltf-binary', '120000')).toBe(true);
    expect(looksLikeModel(200, 'application/octet-stream', null)).toBe(true);
    expect(looksLikeModel(200, 'text/html; charset=utf-8', '800')).toBe(false);
    expect(looksLikeModel(404, 'model/gltf-binary', null)).toBe(false);
    expect(looksLikeModel(200, 'model/gltf-binary', '0')).toBe(false);
  });

  it('choisit le clip par nom, sinon le premier', () => {
    const clips = ['Armature|Idle', 'Armature|Dribble_Loop', 'Armature|JumpShot'];
    expect(pickClip(clips, 'dribble')).toBe(1);
    expect(pickClip(clips, 'shoot')).toBe(2);
    expect(pickClip(clips, 'defend')).toBe(0);
    expect(pickClip([], 'idle')).toBe(-1);
  });
});
