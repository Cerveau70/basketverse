import { MapPin } from 'lucide-react';
import { MockNotice } from '@/components/MockNotice';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { MOCK_GAMES } from './mock';

/** Maquette des matchs (F-MAT-01 à 05). */
export function MatchesPage() {
  return (
    <>
      <PageHeader title="Matchs" description="Préparation, saisie et statistiques calculées" />
      <MockNotice phase="phase 6b (S21–S24)">Tous les pourcentages et cumuls seront calculés par le serveur à partir des données saisies (F-MAT-04).</MockNotice>
      <div className="grid gap-3 md:grid-cols-2">
        {MOCK_GAMES.map((g) => (
          <Card key={g.date} className="flex items-center justify-between gap-4 p-4">
            <div>
              <p className="text-sm text-muted-foreground">{g.date}</p>
              <p className="font-semibold">{g.opponent}</p>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground"><MapPin className="size-3.5" />{g.home ? 'Domicile' : 'Extérieur'}</p>
            </div>
            {g.status === 'joué'
              ? <Badge variant={g.win ? 'success' : 'destructive'} className="px-3 py-1 text-sm">{g.win ? 'Victoire' : 'Défaite'} {g.score}</Badge>
              : <Badge variant="outline">À venir</Badge>}
          </Card>
        ))}
      </div>
    </>
  );
}
