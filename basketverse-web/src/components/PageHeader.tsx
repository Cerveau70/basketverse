import type { ReactNode } from 'react';

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4 bv-enter">
      <div>
        <h1 className="flex items-center gap-3 text-2xl font-black uppercase tracking-tight sm:text-3xl">
          <span aria-hidden="true" className="h-7 w-1.5 shrink-0 -skew-x-12 rounded-sm bg-gradient-to-b from-nba-blue from-50% to-nba-red to-50%" />{title}
        </h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}
