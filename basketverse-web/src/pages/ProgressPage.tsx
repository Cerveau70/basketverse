import { useCurrentTeam } from '@/auth/session';
import { MockNotice } from '@/components/MockNotice';
import { PageHeader } from '@/components/PageHeader';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useSportProfile } from '@/sport/useSportProfile';

/** Maquette du suivi (F-SUI-01 à 05) : familles et compétences lues dans le profil de sport. */
export function ProgressPage() {
  const { team } = useCurrentTeam();
  const profile = useSportProfile(team?.sport.code);
  const max = profile?.rating.max ?? 10;
  const threshold = profile?.rating.improvementThreshold ?? Math.round(max / 2);
  // Notes fictives déterministes, pour la maquette uniquement.
  const mock = (code: string) => 3 + ([...code].reduce((a, c) => a + c.charCodeAt(0), 0) % 7);
  return (
    <>
      <PageHeader title={team?.role === 'PLAYER' ? 'Ma progression' : 'Suivi des joueurs'} description={`Grille d'évaluation de ${profile?.rating.min ?? 1} à ${max}`} />
      <MockNotice phase="phase 6b (S19–S21)">Évaluations, graphiques radar, détection des lacunes et recommandations d'exercices seront calculés par le serveur.</MockNotice>
      <div className="grid gap-4 lg:grid-cols-2">
        {(profile?.skillCategories ?? []).map((cat) => (
          <Card key={cat.code}>
            <CardHeader><CardTitle>{cat.label}</CardTitle></CardHeader>
            <CardContent className="space-y-2.5">
              {cat.skills.map((s) => {
                const v = mock(s.code);
                return (
                  <div key={s.code} className="grid grid-cols-[140px_1fr_2rem] items-center gap-3 text-sm">
                    <span className="truncate">{s.label}</span>
                    <span className="h-2 overflow-hidden rounded-full bg-muted" role="meter" aria-valuemin={profile?.rating.min} aria-valuemax={max} aria-valuenow={v} aria-label={s.label}>
                      <span className={`block h-full rounded-full ${v < threshold ? 'bg-warning' : 'bg-primary'}`} style={{ width: `${(v / max) * 100}%` }} />
                    </span>
                    <span className="text-right font-mono tabular-nums">{v}</span>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  );
}
