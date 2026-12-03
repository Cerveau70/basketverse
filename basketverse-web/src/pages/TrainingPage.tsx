import { Clock, Dumbbell } from 'lucide-react';
import { useCurrentTeam } from '@/auth/session';
import { MockNotice } from '@/components/MockNotice';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { useSportProfile } from '@/sport/useSportProfile';
import { MOCK_PHASE_MINUTES } from './mock';

/** Maquette de création de séance (F-ENT-01 à 04) : les phases viennent du profil de sport. */
export function TrainingPage() {
  const { team } = useCurrentTeam();
  const profile = useSportProfile(team?.sport.code);
  const phases = (profile?.sessionPhases ?? []).filter((p) => (MOCK_PHASE_MINUTES[p.code] ?? 0) > 0);
  return (
    <>
      <PageHeader title="Entraînements" description="Séance du mardi 12 janvier · Défense en zone 2-3 et transition" actions={<Badge className="gap-1.5 px-3 py-1 text-sm"><Clock className="size-3.5" />105 min</Badge>} />
      <MockNotice phase="phase 6a (S13–S15)">Les phases de séance sont lues dans le profil de sport ; la durée totale sera calculée par le serveur (F-ENT-03).</MockNotice>
      <ol className="space-y-3">
        {phases.map((p, i) => (
          <li key={p.code}>
            <Card className="flex items-center gap-4 p-4">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/15 font-bold text-primary">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{p.label}</p>
                <p className="text-sm text-muted-foreground">Exercices de la bibliothèque à glisser ici</p>
              </div>
              <Badge variant="secondary"><Dumbbell className="size-3" />2 exercices</Badge>
              <span className="w-16 text-right font-mono tabular-nums text-muted-foreground">{MOCK_PHASE_MINUTES[p.code]} min</span>
            </Card>
          </li>
        ))}
      </ol>
    </>
  );
}
