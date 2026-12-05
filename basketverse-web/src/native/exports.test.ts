import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { buildPdf, safeFileName } from './exports';

describe('exports', () => {
  it('nom de fichier conforme au contrat du pont (aucun chemin)', () => {
    const pattern = /^[^/\\:*?"<>|]{1,120}$/;
    for (const raw of ['../../evil', 'C:\\Windows\\x', 'Horns – étape 1', '   ', 'a'.repeat(300), '...cachée', 'match: 12/03']) {
      const name = safeFileName(raw);
      expect(name).toMatch(pattern);
      expect(name.startsWith('.')).toBe(false);
    }
    expect(safeFileName('Horns – étape 1')).toBe('Horns – étape 1');
  });

  it('PDF A4 paysage lisible, métadonnées et caractères hors WinAnsi remplacés', async () => {
    const bytes = await buildPdf(
      { title: 'Fiche d’analyse vidéo', subtitle: 'match.mp4', pages: [
        { title: 'Pick and roll — 1:02.40', details: ['Zoom ≤ 8× · défense « drop »'] },
        { title: 'Étape 2' },
      ] },
      new Date('2026-12-05T12:00:00Z'),
    );
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(2);
    expect(doc.getTitle()).toBe('Fiche d’analyse vidéo');
    const { width, height } = doc.getPage(0).getSize();
    expect(Math.round(width)).toBe(842);
    expect(Math.round(height)).toBe(595);
  });
});
