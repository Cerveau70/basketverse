import { useCurrentTeam } from '@/auth/session';
import { MockNotice } from '@/components/MockNotice';
import { PageHeader } from '@/components/PageHeader';
import { Card } from '@/components/ui/card';
import { useSportProfile } from '@/sport/useSportProfile';
import { useRoster } from './useRoster';

/** Maquette de la chronologie des rotations (F-ROT-05) : périodes et taille du cinq viennent du profil. */
export function RotationsPage() {
  const { team } = useCurrentTeam();
  const profile = useSportProfile(team?.sport.code);
  const { players } = useRoster(team?.id);
  const periods = profile?.periods?.count ?? 4;
  const minutes = profile?.periods?.minutes ?? 10;
  const rows = (players ?? []).filter((p) => p.status !== 'UNAVAILABLE').slice(0, 10);
  // Motif fictif : purement visuel, la proposition réelle sera calculée par le moteur de contraintes (F-ROT-04).
  const onCourt = (row: number, slot: number) => ((row < 5) !== (Math.floor(slot / 3) % 2 === 1)) || (row + slot) % 7 === 0;
  const slots = periods * Math.round(minutes / 2.5);
  return (
    <>
      <PageHeader title="Rotations" description={`${periods} ${profile?.periods?.label?.toLowerCase() ?? 'périodes'} de ${minutes} min · ${profile?.lineupSize ?? 5} joueurs sur le terrain`} />
      <MockNotice phase="phase 6b (S19–S23)">Le moteur de proposition sous contraintes (temps de jeu, combinaisons, indisponibilités) sera exécuté par le serveur.</MockNotice>
      <Card className="overflow-x-auto p-4">
        <div className="grid min-w-[720px] gap-1" style={{ gridTemplateColumns: `180px repeat(${slots}, 1fr)` }}>
          <span />
          {Array.from({ length: periods }, (_, q) => (
            <span key={q} className="text-center text-xs font-medium text-muted-foreground" style={{ gridColumn: `span ${slots / periods}` }}>
              {profile?.periods?.label ?? 'Période'} {q + 1}
            </span>
          ))}
          {rows.map((p, r) => (
            <div key={p.id} className="contents">
              <span className="truncate py-1 text-sm">#{p.jerseyNumber} {p.lastName}</span>
              {Array.from({ length: slots }, (_, s) => (
                <span key={s} className={`my-1 rounded-sm ${onCourt(r, s) ? 'bg-primary' : 'bg-muted'}`} title={onCourt(r, s) ? 'Sur le terrain' : 'Sur le banc'} />
              ))}
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}
