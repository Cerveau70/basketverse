/** Barre d'outils du tableau (F-TAC-02 à 04) : éléments, tracés, gomme, annuler/rétablir. */
import { memo } from 'react';
import {
  ArrowRight, Circle, CircleDot, Eraser, MousePointer2, Redo2, Spline, Square, Triangle, Type, Undo2, Waves, X as XIcon,
  type LucideIcon, MoveRight, Minus, Target, ShieldHalf,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import type { Tool } from './editorStore';

interface ToolDef { tool: Tool; icon: LucideIcon; label: string; key?: string }

export const TOOL_GROUPS: ToolDef[][] = [
  [
    { tool: 'select', icon: MousePointer2, label: 'Sélection et déplacement', key: 'V' },
    { tool: 'erase', icon: Eraser, label: 'Gomme', key: 'E' },
  ],
  [
    { tool: 'PLAYER', icon: Circle, label: 'Joueur de l\'équipe', key: 'J' },
    { tool: 'OPPONENT', icon: XIcon, label: 'Adversaire', key: 'A' },
    { tool: 'BALL', icon: CircleDot, label: 'Ballon', key: 'B' },
    { tool: 'CONE', icon: Triangle, label: 'Cône', key: 'C' },
    { tool: 'ZONE_POSITION', icon: Square, label: 'Zone de positionnement' },
    { tool: 'ZONE_SHOT', icon: Target, label: 'Zone de tir' },
    { tool: 'ZONE_SCREEN', icon: ShieldHalf, label: 'Zone de blocage' },
  ],
  [
    { tool: 'MOVE', icon: ArrowRight, label: 'Déplacement', key: 'D' },
    { tool: 'PASS', icon: MoveRight, label: 'Passe (pointillés)', key: 'P' },
    { tool: 'DRIBBLE', icon: Waves, label: 'Dribble (zigzag)', key: 'R' },
    { tool: 'RUN', icon: Spline, label: 'Ligne de course', key: 'L' },
    { tool: 'SCREEN', icon: Minus, label: 'Écran', key: 'S' },
    { tool: 'TEXT', icon: Type, label: 'Annotation', key: 'T' },
  ],
];

export const BoardToolbar = memo(function BoardToolbar({ tool, onTool, canUndo, canRedo, onUndo, onRedo, disabled }: {
  tool: Tool;
  onTool: (t: Tool) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  disabled: boolean;
}) {
  const btn = (t: ToolDef) => (
    <Tooltip key={t.tool}>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t.label} aria-pressed={tool === t.tool} disabled={disabled}
          className={cn('size-10 sm:size-9 lg:size-8', tool === t.tool && 'bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground')}
          onClick={() => onTool(t.tool)}>
          <t.icon />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="right">{t.label}{t.key && <span className="ml-2 text-muted-foreground">{t.key}</span>}</TooltipContent>
    </Tooltip>
  );
  return (
    <div role="toolbar" aria-label="Outils du tableau tactique" aria-orientation="vertical"
      className="flex flex-row flex-wrap gap-1 rounded-lg border bg-popover/95 p-1 shadow-lg lg:flex-col lg:flex-nowrap lg:gap-0.5">
      {TOOL_GROUPS.map((g, i) => (
        <div key={i} className="flex flex-row flex-wrap gap-1 border-border lg:flex-col lg:gap-0.5 lg:border-b lg:pb-0.5">{g.map(btn)}</div>
      ))}
      <div className="flex flex-row gap-1 lg:flex-col">
        <Tooltip>
          <TooltipTrigger asChild><Button variant="ghost" size="icon" className="size-10 sm:size-9 lg:size-8" aria-label="Annuler" disabled={disabled || !canUndo} onClick={onUndo}><Undo2 /></Button></TooltipTrigger>
          <TooltipContent side="right">Annuler <span className="ml-2 text-muted-foreground">Ctrl+Z</span></TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild><Button variant="ghost" size="icon" className="size-10 sm:size-9 lg:size-8" aria-label="Rétablir" disabled={disabled || !canRedo} onClick={onRedo}><Redo2 /></Button></TooltipTrigger>
          <TooltipContent side="right">Rétablir <span className="ml-2 text-muted-foreground">Ctrl+Y</span></TooltipContent>
        </Tooltip>
      </div>
    </div>
  );
});
