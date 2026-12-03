import { ArrowRight, Circle, Eraser, MousePointer2, Pause, Play, Redo2, SkipBack, SkipForward, Spline, Square, Type, Undo2 } from 'lucide-react';
import { MockNotice } from '@/components/MockNotice';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

const TOOLS = [
  { icon: MousePointer2, label: 'Sélection' }, { icon: Circle, label: 'Joueur' }, { icon: Square, label: 'Zone' },
  { icon: ArrowRight, label: 'Déplacement' }, { icon: Spline, label: 'Passe / dribble' }, { icon: Type, label: 'Annotation' },
  { icon: Eraser, label: 'Effacer' }, { icon: Undo2, label: 'Annuler' }, { icon: Redo2, label: 'Rétablir' },
];

/** Maquette du tableau tactique (F-TAC-01 à 08) — moteur Konva en phase 6a. */
export function TacticsPage() {
  return (
    <>
      <PageHeader title="Tableau tactique" description="Horns — étape 2 sur 5" />
      <MockNotice phase="phase 6a (S9–S14)">Disposition de l'espace de travail : terrain en vue de dessus, barre d'outils flottante, séquence d'étapes.</MockNotice>
      <Card className="relative overflow-hidden p-0">
        <div className="absolute left-4 top-4 z-10 flex flex-col gap-1 rounded-lg border bg-popover/95 p-1 shadow-lg" role="toolbar" aria-label="Outils (maquette)">
          {TOOLS.map((t) => (
            <Tooltip key={t.label}>
              <TooltipTrigger asChild><Button variant="ghost" size="icon" aria-label={t.label}><t.icon /></Button></TooltipTrigger>
              <TooltipContent side="right">{t.label}</TooltipContent>
            </Tooltip>
          ))}
        </div>
        <svg viewBox="0 0 940 500" className="block max-h-[62vh] w-full bg-[#b8742f]" role="img" aria-label="Demi-terrain avec cinq attaquants et un schéma Horns">
          <g fill="none" stroke="#fff" strokeWidth="3" opacity="0.9">
            <rect x="20" y="20" width="900" height="460" />
            <rect x="345" y="20" width="250" height="290" />
            <circle cx="470" cy="310" r="90" />
            <path d="M80 20 V140 A390 390 0 0 0 860 140 V20" />
            <circle cx="470" cy="75" r="12" />
            <line x1="430" y1="52" x2="510" y2="52" />
          </g>
          <g strokeWidth="4" fill="none">
            <path d="M470 420 C 470 380 400 330 380 300" stroke="#111" strokeDasharray="10 8" markerEnd="url(#arrow)" />
            <path d="M380 300 L 470 260" stroke="#111" markerEnd="url(#arrow)" />
          </g>
          <defs>
            <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="#111" /></marker>
          </defs>
          {[[470, 420, 1], [380, 300, 4], [560, 300, 5], [160, 160, 2], [780, 160, 3]].map(([x, y, n]) => (
            <g key={n}>
              <circle cx={x} cy={y} r="22" fill="#ff7a00" stroke="#111" strokeWidth="3" />
              <text x={x} y={(y ?? 0) + 7} textAnchor="middle" fontSize="20" fontWeight="800" fill="#111">{n}</text>
            </g>
          ))}
          {[[470, 360], [400, 250], [540, 250], [200, 130], [740, 130]].map(([x, y], i) => (
            <g key={i}><circle cx={x} cy={y} r="18" fill="#fff" stroke="#111" strokeWidth="3" /><text x={x} y={(y ?? 0) + 6} textAnchor="middle" fontSize="16" fontWeight="700" fill="#111">X</text></g>
          ))}
        </svg>
        <div className="flex flex-wrap items-center gap-2 border-t p-3">
          <Button variant="outline" size="icon" aria-label="Étape précédente"><SkipBack /></Button>
          <Button size="icon" aria-label="Lecture"><Play /></Button>
          <Button variant="outline" size="icon" aria-label="Pause"><Pause /></Button>
          <Button variant="outline" size="icon" aria-label="Étape suivante"><SkipForward /></Button>
          <div className="ml-3 flex gap-1.5" aria-label="Étapes">
            {[1, 2, 3, 4, 5].map((s) => <span key={s} className={`h-2 w-10 rounded-full ${s <= 2 ? 'bg-primary' : 'bg-muted'}`} />)}
          </div>
          <span className="ml-auto text-sm text-muted-foreground">Exporter : PNG · PDF (via le pont JavaFX)</span>
        </div>
      </Card>
    </>
  );
}
