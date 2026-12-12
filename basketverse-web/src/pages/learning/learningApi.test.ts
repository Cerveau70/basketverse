import { describe, expect, it } from 'vitest';
import { formatDuration, inlineSegments, parseMarkdown } from './learningApi';

describe('parcours multimédia (F-GEN-03)', () => {
  it('lit le markdown des contenus texte sans injecter de HTML', () => {
    const blocks = parseMarkdown('# Titre\n\nUn **texte** sur\ndeux lignes.\n\n- a\n- b\n1. un\n2. deux\n> astuce\n<script>x</script>');
    expect(blocks).toEqual([
      { type: 'h', level: 1, text: 'Titre' },
      { type: 'p', text: 'Un **texte** sur deux lignes.' },
      { type: 'ul', items: ['a', 'b'] },
      { type: 'ol', items: ['un', 'deux'] },
      { type: 'quote', text: 'astuce' },
      { type: 'p', text: '<script>x</script>' },
    ]);
    expect(inlineSegments('Un **texte** et *ça*')).toEqual([
      { text: 'Un ' }, { text: 'texte', bold: true }, { text: ' et ' }, { text: 'ça', italic: true },
    ]);
  });

  it('affiche les durées passées', () => {
    expect(formatDuration(45)).toBe('45 s');
    expect(formatDuration(125)).toBe('2 min 5 s');
    expect(formatDuration(3720)).toBe('1 h 02');
  });
});
