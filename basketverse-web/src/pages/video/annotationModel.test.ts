import { describe, expect, it } from 'vitest';
import { sampleAt } from '@/engine/timeline';
import { addMarker, addOverlay, docOf, emptyDoc, placeKeyframe, problems, removeKeyframe, removeMarker, toInput, toOverlays, updateOverlay } from './annotationModel';

const HALF = 0.5 / 30;

describe('éditeur d\'annotations (F-VID-08)', () => {
  it('pose des images-clés image par image, triées, et corrige une image déjà annotée', () => {
    let { doc, id } = addOverlay(emptyDoc(), 'point');
    doc = placeKeyframe(doc, id, 0.2, 0.3, 1.0, HALF);
    doc = placeKeyframe(doc, id, 0.6, 0.7, 2.0, HALF);
    doc = placeKeyframe(doc, id, 0.4, 0.5, 1.5, HALF);
    expect(doc.overlays[0]!.keyframes.map((k) => k.t)).toEqual([1, 1.5, 2]);
    // clic sur la même image (à moins d'une demi-image) : position corrigée, pas de doublon, instant conservé
    doc = placeKeyframe(doc, id, 0.45, 0.55, 1.5 + HALF / 2, HALF);
    expect(doc.overlays[0]!.keyframes).toHaveLength(3);
    expect(doc.overlays[0]!.keyframes[1]).toEqual({ x: 0.45, y: 0.55, t: 1.5 });
    // hors de l'image : ramené au bord
    doc = placeKeyframe(doc, id, 1.4, -0.2, 3, HALF);
    expect(doc.overlays[0]!.keyframes[3]).toEqual({ x: 1, y: 0, t: 3 });
    doc = removeKeyframe(doc, id, 3);
    expect(doc.overlays[0]!.keyframes).toHaveLength(3);
  });

  it('interpole entre les images-clés posées (moteur commun)', () => {
    let { doc, id } = addOverlay(emptyDoc(), 'point');
    doc = placeKeyframe(doc, id, 0.2, 0.2, 1, HALF);
    doc = placeKeyframe(doc, id, 0.4, 0.2, 2, HALF);
    const o = toOverlays(doc)[0]!;
    expect(sampleAt(o.keyframes, 1.5, 'linear')).toEqual({ x: 0.30000000000000004, y: 0.2 });
    expect(sampleAt(o.keyframes, 0.5, 'linear')).toBeNull();
  });

  it('courbes : style selon le type, au moins deux images-clés pour enregistrer', () => {
    let { doc, id } = addOverlay(emptyDoc(), 'curve');
    expect(doc.overlays[0]).toMatchObject({ kind: 'movement', style: 'arrow', reveal: 'progressive' });
    doc = placeKeyframe(doc, id, 0.1, 0.1, 0, HALF);
    expect(problems(doc)).toHaveLength(1);
    doc = placeKeyframe(doc, id, 0.2, 0.2, 1, HALF);
    expect(problems(doc)).toEqual([]);
    doc = updateOverlay(doc, id, { kind: 'pass', style: 'dashed', label: 'Passe' });
    const input = toInput(doc, 3);
    expect(input.version).toBe(3);
    expect(input.overlays[0]).toMatchObject({ type: 'curve', kind: 'pass', style: 'dashed', label: 'Passe' });
    expect(input.overlays[0]).not.toHaveProperty('id');
  });

  it('marqueurs triés ; surimpression sans image-clé non envoyée ; aller-retour avec le serveur', () => {
    let doc = addMarker(emptyDoc(), 4, 'Tir');
    doc = addMarker(doc, 1, ' ');
    expect(doc.markers.map((m) => m.label)).toEqual(['Repère', 'Tir']);
    doc = removeMarker(doc, 0);
    doc = addOverlay(doc, 'point').doc;
    const input = toInput(doc);
    expect(input.overlays).toEqual([]);
    expect(input).not.toHaveProperty('version');
    const back = docOf({
      id: 'a', mediaId: 'm', authorId: null, title: 'T', interpolation: 'linear', version: 1, updatedAt: '', editable: true,
      overlays: [{ id: 'x', type: 'point', color: '#ff7a00', size: 22, label: null, style: null, kind: null, reveal: null, keyframes: [{ x: 0, y: 0, t: 0 }] }],
      markers: [], commentaryMediaId: null, commentaryOffset: 0, captions: [],
    });
    expect(toOverlays(back)[0]).toEqual({ id: 'x', type: 'point', color: '#ff7a00', size: 22, keyframes: [{ x: 0, y: 0, t: 0 }] });
  });
});

describe('piste de commentaire et sous-titres (F-VID-09)', () => {
  it('ajoute des sous-titres triés, retrouve ceux visibles et les envoie arrondis', async () => {
    const { addCaption, captionsAt, removeCaption, updateCaption } = await import('./annotationModel');
    let doc = addCaption(emptyDoc(), 4, 'Le pivot monte');
    doc = addCaption(doc, 1.23456, 'Écran');
    expect(doc.captions.map((c) => c.text)).toEqual(['Écran', 'Le pivot monte']);
    expect(captionsAt(doc.captions, 2).map((c) => c.text)).toEqual(['Écran']);
    expect(captionsAt(doc.captions, 4.2 + 3)).toEqual([]);
    doc = updateCaption(doc, 0, { start: 5 });
    expect(problems(doc)).toEqual(['Sous-titre « Écran » : la fin doit suivre le début.']);
    doc = updateCaption(doc, 1, { end: 6 });
    expect(problems(doc)).toEqual([]);
    expect(toInput(doc).captions?.[0]).toEqual({ start: 4, end: 7, text: 'Le pivot monte' });
    expect(removeCaption(doc, 0).captions).toHaveLength(1);
  });

  it('synchronise le commentaire avec son décalage et ne joue rien hors du son', async () => {
    const { commentaryTime } = await import('./annotationModel');
    expect(commentaryTime(1, 2, 10)).toBeNull();
    expect(commentaryTime(3.5, 2, 10)).toBe(1.5);
    expect(commentaryTime(12.5, 2, 10)).toBeNull();
    expect(commentaryTime(3, 0, Number.NaN)).toBe(3);
    // sans piste : rien n'est envoyé ; avec : identifiant et décalage
    expect(toInput(emptyDoc()).commentaryMediaId).toBeUndefined();
    const doc = { ...emptyDoc(), commentary: { mediaId: 'a1', offset: 0.5004 } };
    expect(toInput(doc)).toMatchObject({ commentaryMediaId: 'a1', commentaryOffset: 0.5 });
  });
});
