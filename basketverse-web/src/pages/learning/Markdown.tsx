import { Fragment } from 'react';
import { inlineSegments, parseMarkdown } from './learningApi';

function Inline({ text }: { text: string }) {
  return (
    <>
      {inlineSegments(text).map((s, i) =>
        s.bold ? <strong key={i}>{s.text}</strong> : s.italic ? <em key={i}>{s.text}</em> : <Fragment key={i}>{s.text}</Fragment>)}
    </>
  );
}

/** Contenu texte d'un parcours : markdown simple rendu en éléments React (aucun HTML brut). */
export function Markdown({ source }: { source: string }) {
  return (
    <div className="grid gap-3 leading-relaxed">
      {parseMarkdown(source).map((b, i) => {
        switch (b.type) {
          case 'h':
            return b.level === 1 ? <h2 key={i} className="text-xl font-bold"><Inline text={b.text} /></h2>
              : b.level === 2 ? <h3 key={i} className="mt-2 text-lg font-semibold"><Inline text={b.text} /></h3>
                : <h4 key={i} className="font-semibold"><Inline text={b.text} /></h4>;
          case 'ul':
            return <ul key={i} className="ml-5 list-disc space-y-1">{b.items.map((t, j) => <li key={j}><Inline text={t} /></li>)}</ul>;
          case 'ol':
            return <ol key={i} className="ml-5 list-decimal space-y-1">{b.items.map((t, j) => <li key={j}><Inline text={t} /></li>)}</ol>;
          case 'quote':
            return <blockquote key={i} className="border-l-4 border-primary bg-primary/5 px-3 py-2 text-sm"><Inline text={b.text} /></blockquote>;
          default:
            return <p key={i}><Inline text={b.text} /></p>;
        }
      })}
    </div>
  );
}
