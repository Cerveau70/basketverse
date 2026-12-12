/**
 * Un match (F-MAT-01 à 05) : feuille de match et statistiques calculées, carte des tirs, vidéo avec marqueurs,
 * plan de match et objectifs collectifs, accès aux rotations.
 */
import { ArrowLeft, Loader2, Repeat } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { describeError } from '@/api/client';
import { useCurrentTeam } from '@/auth/session';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { FieldSpec } from '@/engine/tactic/model';
import { useSportProfile } from '@/sport/useSportProfile';
import { BoxScore } from './games/BoxScore';
import { GamePlan } from './games/GamePlan';
import { GameShots } from './games/GameShots';
import { GameVideo } from './games/GameVideo';
import { matchApi, type MatchStats } from './games/matchApi';
import { frDay, frTime } from './training/trainingApi';
import { useLiveRefresh } from '@/realtime/useRealtime';
import { LiveBadge } from '@/realtime/LiveBadge';

export function MatchDetailPage() {
  const { gameId } = useParams();
  const [params, setParams] = useSearchParams();
  const { team, can } = useCurrentTeam();
  const profile = useSportProfile(team?.sport.code);
  const field = useMemo<FieldSpec | null>(
    () => (profile ? { lengthM: profile.field.lengthM, widthM: profile.field.widthM, markings: profile.field.markings ?? [] } : null), [profile]);
  const [data, setData] = useState<MatchStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const onError = useCallback((m: string | null) => setError(m), []);

  // Saisie à plusieurs (feuille de match, minutes, vidéo) : chaque poste voit les ajouts des autres en direct
  const live = useLiveRefresh(team?.id, ['games', 'game-events']);
  useEffect(() => {
    if (gameId) matchApi.stats(gameId).then(setData).catch((e) => setError(describeError(e)));
  }, [gameId, live]);

  if (!team || !gameId) return null;
  if (!data || !field) {
    return error ? <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>
      : <Card className="grid h-64 place-items-center"><Loader2 className="animate-spin text-muted-foreground" aria-label="Chargement" /></Card>;
  }
  const g = data.game;
  const tab = params.get('onglet') ?? (data.played ? 'feuille' : 'plan');
  return (
    <>
      <PageHeader title={`${g.home ? 'Domicile' : 'Extérieur'} · ${g.opponent.name}`}
        description={`${frDay(g.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}${g.startTime ? ` · ${frTime(g.startTime)}` : ''}${g.competition ? ` · ${g.competition}` : ''}${g.place ? ` · ${g.place}` : ''}`}
        actions={<>
          <LiveBadge />
          <Button asChild variant="ghost" size="sm"><Link to="/matchs"><ArrowLeft />Matchs</Link></Button>
          {can('ROSTER_READ') && <Button asChild variant="outline" size="sm"><Link to={`/rotations/${g.id}`}><Repeat />Rotations</Link></Button>}
        </>} />
      {error && <p role="alert" className="mb-4 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
      <Tabs value={tab} onValueChange={(v) => setParams({ onglet: v }, { replace: true })}>
        <TabsList>
          <TabsTrigger value="feuille">Feuille de match</TabsTrigger>
          <TabsTrigger value="tirs">Tirs</TabsTrigger>
          <TabsTrigger value="video">Vidéo</TabsTrigger>
          <TabsTrigger value="plan">Plan de match</TabsTrigger>
        </TabsList>
        <TabsContent value="feuille" className="mt-4"><BoxScore data={data} onChange={setData} onError={onError} /></TabsContent>
        <TabsContent value="tirs" className="mt-4"><GameShots data={data} field={field} onChange={setData} onError={onError} /></TabsContent>
        <TabsContent value="video" className="mt-4"><GameVideo data={data} teamId={team.id} onChange={setData} onError={onError} /></TabsContent>
        <TabsContent value="plan" className="mt-4"><GamePlan data={data} teamId={team.id} onChange={setData} onError={onError} /></TabsContent>
      </Tabs>
    </>
  );
}
