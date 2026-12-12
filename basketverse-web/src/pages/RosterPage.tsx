/**
 * Effectif (F-EFF-01 à F-EFF-04) : liste, vue par poste avec couverture et polyvalence calculées par
 * le serveur, ajout d'un joueur (droit ROSTER_WRITE). Chaque ligne ouvre la fiche du joueur.
 */
import { CircleAlert, Plus, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import type { PlayerView } from '@/api/types';
import { useCurrentTeam } from '@/auth/session';
import { PageHeader } from '@/components/PageHeader';
import { TeamCrest } from '@/components/sport/TeamCrest';
import { useTeamLogo } from '@/components/sport/useTeamLogo';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { positionLabel, useSportProfile } from '@/sport/useSportProfile';
import { PlayerFormDialog } from './roster/PlayerFormDialog';
import { cardRating } from './roster/cardRating';
import { PlayerCard } from './roster/PlayerCard';
import { PlayerPhoto } from './roster/PlayerPhoto';
import { progressApi } from './progress/progressApi';
import { frDate } from './roster/rosterApi';
import { useDashboard } from './useDashboard';
import { HAND_LABELS, STATUS_LABELS, useRoster } from './useRoster';

const STATUS_VARIANT = { STARTER: 'success', SUBSTITUTE: 'secondary', UNAVAILABLE: 'warning' } as const;
type StatusFilter = 'ALL' | PlayerView['status'];

export function RosterPage() {
  const { team, can } = useCurrentTeam();
  const logoUrl = useTeamLogo(team);
  const [reload, setReload] = useState(0);
  const { players, error } = useRoster(team?.id, reload);
  const { data: dashboard } = useDashboard(team?.id, reload);
  const profile = useSportProfile(team?.sport.code);
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<StatusFilter>('ALL');
  const [creating, setCreating] = useState(false);
  const ratings = useTeamRatings(team?.id, reload);
  const jersey = team?.app?.accentColor ?? '#17408b';

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (players ?? []).filter((p) =>
      (status === 'ALL' || p.status === status) && (!q || `${p.firstName} ${p.lastName} ${p.jerseyNumber ?? ''}`.toLowerCase().includes(q)));
  }, [players, query, status]);

  const coverage = new Map((dashboard?.roster?.positions ?? []).map((c) => [c.code, c]));

  return (
    <>
      <PageHeader
        title="Effectif"
        description={players ? <span className="inline-flex flex-wrap items-center gap-2">{team && <TeamCrest name={team.app?.name ?? team.name} accent={team.app?.accentColor} logoUrl={logoUrl} className="size-6" />}{`${players.length} joueurs · ${players.filter((p) => p.versatile).length} polyvalents · postes du profil ${profile?.name ?? team?.sport.name ?? ''}`}</span> : 'Chargement de l\'effectif…'}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input aria-label="Rechercher un joueur" placeholder="Rechercher…" className="w-56 pl-9" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            <select aria-label="Filtrer par statut" className="h-10 rounded-md border border-input bg-background px-3 text-sm" value={status}
              onChange={(e) => setStatus(e.target.value as StatusFilter)}>
              <option value="ALL">Tous les statuts</option>
              <option value="STARTER">Titulaires</option>
              <option value="SUBSTITUTE">Remplaçants</option>
              <option value="UNAVAILABLE">Indisponibles</option>
            </select>
            {can('ROSTER_WRITE') && <Button onClick={() => setCreating(true)}><Plus />Ajouter un joueur</Button>}
          </div>
        }
      />
      {error && <p role="alert" className="mb-4 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

      <Tabs defaultValue="cartes">
        <TabsList>
          <TabsTrigger value="cartes">Cartes</TabsTrigger>
          <TabsTrigger value="liste">Liste</TabsTrigger>
          <TabsTrigger value="postes">Par poste</TabsTrigger>
        </TabsList>

        <TabsContent value="cartes">
          <div className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-4">
            {!players && !error && Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="aspect-[5/7] w-full rounded-xl" />)}
            {filtered.map((p) => (
              <PlayerCard key={p.id} player={p} jersey={jersey} teamName={team?.name ?? ''}
                rating={ratings?.get(p.id) ?? null}
                positions={[...p.positions].sort((a, b) => Number(b.main) - Number(a.main)).map((x) => positionLabel(profile, x.code, true))} />
            ))}
          </div>
          {players && filtered.length === 0 && <p className="py-8 text-center text-muted-foreground">Aucun joueur ne correspond à ces critères.</p>}
          {players && ratings instanceof Map && (
            <p className="mt-3 text-xs text-muted-foreground">Note globale : moyenne de la dernière évaluation, ramenée sur 100.</p>
          )}
        </TabsContent>

        <TabsContent value="liste">
          <Card>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-16">N°</TableHead>
                  <TableHead>Joueur</TableHead>
                  <TableHead>Postes</TableHead>
                  <TableHead className="hidden md:table-cell">Taille</TableHead>
                  <TableHead className="hidden lg:table-cell">Main</TableHead>
                  <TableHead>Statut</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {!players && !error && Array.from({ length: 6 }, (_, i) => (
                  <TableRow key={i}><TableCell colSpan={6}><Skeleton className="h-5 w-full" /></TableCell></TableRow>
                ))}
                {filtered.map((p) => (
                  <TableRow key={p.id} className="cursor-pointer" onClick={() => void navigate(`/effectif/${p.id}`)}>
                    <TableCell className="font-mono text-base font-bold text-primary">{p.jerseyNumber}</TableCell>
                    <TableCell>
                      <Link to={`/effectif/${p.id}`} className="flex items-center gap-3 font-medium hover:underline" onClick={(e) => e.stopPropagation()}>
                        <PlayerPhoto playerId={p.id} hasPhoto={p.hasPhoto} name={`${p.firstName} ${p.lastName}`} number={p.jerseyNumber} jersey={jersey} className="size-8 text-xs" />
                        {p.firstName} {p.lastName}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {p.positions.map((pos) => (
                          <Badge key={pos.code} variant={pos.main ? 'default' : 'outline'} title={pos.main ? 'Poste principal' : 'Poste secondaire'}>
                            {positionLabel(profile, pos.code, true)}
                          </Badge>
                        ))}
                        {p.versatile && <Badge variant="secondary" title="Joue à plusieurs postes">Polyvalent</Badge>}
                      </div>
                    </TableCell>
                    <TableCell className="hidden tabular-nums md:table-cell">{p.heightCm ? `${p.heightCm} cm` : '—'}</TableCell>
                    <TableCell className="hidden lg:table-cell">{p.dominantHand ? HAND_LABELS[p.dominantHand] : 'Non précisée'}</TableCell>
                    <TableCell>
                      <Badge variant={STATUS_VARIANT[p.status]}>{STATUS_LABELS[p.status]}</Badge>
                      {p.currentUnavailability?.expectedReturn && (
                        <span className="mt-0.5 block text-xs text-muted-foreground">retour {frDate(p.currentUnavailability.expectedReturn)}</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
                {players && filtered.length === 0 && (
                  <TableRow><TableCell colSpan={6} className="py-8 text-center text-muted-foreground">Aucun joueur ne correspond à ces critères.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>

        <TabsContent value="postes">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
            {(profile?.positions ?? []).map((pos) => {
              const atPos: PlayerView[] = filtered
                .filter((p) => p.positions.some((x) => x.code === pos.code))
                .sort((a, b) => Number(b.positions.find((x) => x.code === pos.code)?.main) - Number(a.positions.find((x) => x.code === pos.code)?.main));
              const c = coverage.get(pos.code);
              return (
                <Card key={pos.code} className={c?.understaffed ? 'border-warning/60 p-4' : 'p-4'}>
                  <div className="mb-1 flex items-center justify-between">
                    <p className="font-semibold">{pos.label}</p>
                    <Badge>{pos.shortLabel ?? pos.code}</Badge>
                  </div>
                  {c && (
                    <p className={c.understaffed ? 'mb-3 flex items-center gap-1 text-xs text-warning' : 'mb-3 text-xs text-muted-foreground'}>
                      {c.understaffed && <CircleAlert className="size-3.5" aria-hidden="true" />}
                      {c.main} disponible{c.main > 1 ? 's' : ''} au poste{c.versatile > 0 ? ` + ${c.versatile} polyvalent${c.versatile > 1 ? 's' : ''}` : ''}
                      {c.understaffed && ' · sous-effectif'}
                    </p>
                  )}
                  <ul className="space-y-1.5 text-sm">
                    {atPos.map((p) => {
                      const main = p.positions.find((x) => x.code === pos.code)?.main;
                      return (
                        <li key={p.id} className="flex items-center justify-between gap-2">
                          <Link to={`/effectif/${p.id}`} className={main ? 'hover:underline' : 'text-muted-foreground hover:underline'}>
                            #{p.jerseyNumber} {p.lastName}{!main && <span className="text-xs"> (secondaire)</span>}
                          </Link>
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
          <p className="mt-3 text-xs text-muted-foreground">
            Couverture calculée par le serveur : un poste est en sous-effectif sous {dashboard?.roster?.minPerPosition ?? 2} joueurs disponibles à ce poste principal.
          </p>
        </TabsContent>
      </Tabs>

      {team && (
        <PlayerFormDialog open={creating} onOpenChange={setCreating} teamId={team.id} profile={profile}
          onSaved={(p) => { setReload((r) => r + 1); void navigate(`/effectif/${p.id}`); }} />
      )}
    </>
  );
}

/**
 * Notes des cartes joueurs (dernière évaluation de chacun, calculée par le serveur). Rôle sans accès au
 * suivi de l'équipe : pas de note affichée, la carte reste utilisable.
 */
function useTeamRatings(teamId: string | undefined, reload: number): Map<string, number> | null | undefined {
  const [ratings, setRatings] = useState<Map<string, number> | null | undefined>(undefined);
  useEffect(() => {
    if (!teamId) return;
    let alive = true;
    progressApi.team(teamId)
      .then((t) => {
        if (!alive) return;
        const m = new Map<string, number>();
        for (const p of t.players) {
          const r = cardRating(p.overall, t.rating.max);
          if (r != null) m.set(p.playerId, r);
        }
        setRatings(m);
      })
      .catch(() => alive && setRatings(null));
    return () => {
      alive = false;
    };
  }, [teamId, reload]);
  return ratings;
}
