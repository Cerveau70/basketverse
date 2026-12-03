import { Sparkles } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

/** Signale clairement une maquette alimentée par des données fictives (validation par le référent métier, phase 1). */
export function MockBadge() {
  return <Badge variant="outline" className="border-dashed text-muted-foreground">Maquette</Badge>;
}

export function MockNotice({ phase, children }: { phase: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex items-start gap-3 rounded-lg border border-dashed border-primary/40 bg-primary/5 p-4 text-sm">
      <Sparkles className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
      <p>
        <strong className="font-semibold">Maquette à valider.</strong>{' '}
        {children ?? 'Les données affichées sont fictives.'} Développement prévu en <strong>{phase}</strong> de la feuille de route.
      </p>
    </div>
  );
}
