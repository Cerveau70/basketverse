/** Titre de section : barre bleue et rouge, capitales, lien facultatif à droite. */
import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from '@/lib/utils';

export function SectionTitle({ children, to, linkLabel, className }: { children: ReactNode; to?: string; linkLabel?: string; className?: string }) {
  return (
    <div className={cn('mb-3 flex items-center justify-between gap-3', className)}>
      <h2 className="flex items-center gap-2.5 text-lg font-black uppercase tracking-tight">
        <span aria-hidden="true" className="h-5 w-1 -skew-x-12 rounded-sm bg-gradient-to-b from-nba-blue from-50% to-nba-red to-50%" />{children}
      </h2>
      {to && linkLabel && <Link to={to} className="inline-flex shrink-0 items-center gap-0.5 text-sm font-semibold text-primary hover:underline">{linkLabel}<ChevronRight className="size-4" aria-hidden="true" /></Link>}
    </div>
  );
}
