import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useCurrentTeam } from '@/auth/session';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { positionLabel, useSportProfile } from '@/sport/useSportProfile';
import { HAND_LABELS, STATUS_LABELS, useRoster } from './useRoster';
import type { PlayerView } from '@/api/types';

const STATUS_VARIANT = { STARTER: 'success', SUBSTITUTE: 'secondary', UNAVAILABLE: 'warning' } as const;

/** Effectif (F-EFF-01, F-EFF-03 en lecture) — création et modification en phase 6a. */
export function RosterPage() {
  const { team } = useCurrentTeam();
  const { players, error } = useRoster(team?.id);
  const profile = useSportProfile(team?.sport.code);
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (players ?? []).filter((p) => !q || `${p.firstName} ${p.lastName} ${p.jerseyNumber ?? ''}`.toLowerCase().includes(q));
  }, [players, query]);

  return (
    <>
      <PageHeader
        title="Effectif"
        description={players ? `${players.length} joueurs · postes du profil ${profile?.name ?? team?.sport.name ?? ''}` : 'Chargement de l\'effectif…'}
        actions={
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input aria-label="Rechercher un joueur" placeholder="Rechercher…" className="w-64 pl-9" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
        }
      />
      {error && <p role="alert" className="mb-4 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

      <Tabs defaultValue="liste">
        <TabsList>
          <TabsTrigger value="liste">Liste</TabsTrigger>
          <TabsTrigger value="postes">Par poste</TabsTrigger>
        </TabsList>

        <TabsContent value="liste">
          <Card>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-16">N°</TableHead>
                  <TableHead>Joueur</TableHead>
                  <TableHead>Postes</TableHead>
                  <TableHead>Taille</TableHead>
                  <TableHead>Main</TableHead>
                  <TableHead>Statut</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {!players && !error && Array.from({ length: 6 }, (_, i) => (
                  <TableRow key={i}><TableCell colSpan={6}><Skeleton className="h-5 w-full" /></TableCell></TableRow>
                ))}
                {filtered.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-mono text-base font-bold text-primary">{p.jerseyNumber}</TableCell>
                    <TableCell className="font-medium">{p.firstName} {p.lastName}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {p.positions.map((pos) => (
                          <Badge key={pos.code} variant={pos.main ? 'default' : 'outline'} title={pos.main ? 'Poste principal' : 'Poste secondaire'}>
                            {positionLabel(profile, pos.code, true)}
                          </Badge>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell className="tabular-nums">{p.heightCm ? `${p.heightCm} cm` : '—'}</TableCell>
                    <TableCell>{p.dominantHand ? HAND_LABELS[p.dominantHand] : '—'}</TableCell>
                    <TableCell><Badge variant={STATUS_VARIANT[p.status]}>{STATUS_LABELS[p.status]}</Badge></TableCell>
                  </TableRow>
                ))}
                {players && filtered.length === 0 && (
                  <TableRow><TableCell colSpan={6} className="py-8 text-center text-muted-foreground">Aucun joueur ne correspond à la recherche.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>

        <TabsContent value="postes">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
            {(profile?.positions ?? []).map((pos) => {
              const atPos: PlayerView[] = filtered.filter((p) => p.positions.some((x) => x.code === pos.code));
              return (
                <Card key={pos.code} className="p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <p className="font-semibold">{pos.label}</p>
                    <Badge>{pos.shortLabel ?? pos.code}</Badge>
                  </div>
                  <ul className="space-y-1.5 text-sm">
                    {atPos.map((p) => {
                      const main = p.positions.find((x) => x.code === pos.code)?.main;
                      return (
                        <li key={p.id} className="flex items-center justify-between gap-2">
                          <span className={main ? '' : 'text-muted-foreground'}>#{p.jerseyNumber} {p.lastName}</span>
                          {p.status === 'UNAVAILABLE' && <Badge variant="warning">indispo.</Badge>}
                        </li>
                      );
                    })}
                    {atPos.length === 0 && <li className="text-muted-foreground">Aucun joueur</li>}
                  </ul>
                </Card>
              );
            })}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Postes issus du profil de sport. La détection des postes en sous-effectif et des joueurs polyvalents (F-EFF-03) sera calculée par le serveur en phase 6a.</p>
        </TabsContent>
      </Tabs>
    </>
  );
}
