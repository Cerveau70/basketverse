/** Blocs du tableau de bord tirés de la saison : bande des scores, meneurs de l'équipe, écart par match. */
import { Link } from 'react-router';
import { Bar, BarChart, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { PlayerView } from '@/api/types';
import { CountUp } from '@/components/nba/CountUp';
import { Tilt3D } from '@/components/nba/Tilt3D';
import { TeamCrest } from '@/components/sport/TeamCrest';
import { cn } from '@/lib/utils';
import { useAnimationLevel } from '@/theme/motion';
import type { TeamIdentity } from '../games/MatchCard';
import type { Season } from '../games/matchApi';
import { leaders } from '../games/matchInsights';
import { PlayerPhoto } from '../roster/PlayerPhoto';
import { frDay } from '../training/trainingApi';

const played = (season: Season) => season.games.filter((g) => g.outcome !== null && g.ourScore !== null && g.theirScore !== null).sort((a, b) => a.date.localeCompare(b.date));

/** Bande horizontale des derniers scores, le plus récent en premier. */
export function ScoreStrip({ season, team }: { season: Season; team: TeamIdentity }) {
  const games = played(season).reverse().slice(0, 12);
  if (games.length === 0) return null;
  return (
    <ul aria-label="Derniers scores" tabIndex={0} className="mb-6 flex snap-x gap-2.5 overflow-x-auto pb-2">
      {games.map((g, i) => {
        const won = g.outcome === 'WIN';
        return (
          <li key={g.gameId} className="bv-enter shrink-0 snap-start" style={{ animationDelay: `${i * 45}ms` }}>
            <Link to={`/matchs/${g.gameId}`} className="block w-44 rounded-lg border bg-card p-3 shadow-sm transition-transform hover:-translate-y-0.5 hover:border-primary">
              <span className="mb-2 flex justify-between text-[11px] font-semibold text-muted-foreground"><span>{frDay(g.date, { day: 'numeric', month: 'short' })}</span><span className={won ? 'text-success' : 'text-destructive'}>{won ? 'Victoire' : g.outcome === 'LOSS' ? 'Défaite' : 'Nul'}</span></span>
              <span className={cn('flex items-center gap-2 text-sm', won && 'font-black')}><TeamCrest name={team.name} accent={team.accent} logoUrl={team.logoUrl} className="size-5" /><span className="min-w-0 flex-1 truncate">{team.name}</span><span className="tabular-nums">{g.ourScore}</span></span>
              <span className={cn('mt-1 flex items-center gap-2 text-sm', g.outcome === 'LOSS' && 'font-black')}><TeamCrest name={g.opponent} className="size-5" /><span className="min-w-0 flex-1 truncate">{g.opponent}</span><span className="tabular-nums">{g.theirScore}</span></span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

const CATEGORIES = [['pts', 'Points'], ['reb', 'Rebonds'], ['ast', 'Passes décisives'], ['stl', 'Interceptions']] as const;

/** Meneurs par statistique : photo détourée, numéro géant, carte inclinable. */
export function TeamLeaders({ season, roster }: { season: Season; roster: Map<string, PlayerView> }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {CATEGORIES.map(([code, label], i) => {
        const top = leaders(season.players, code, 1)[0];
        if (!top) return null;
        const p = top.player.player;
        return (
          <li key={code}>
            <Tilt3D className="rounded-xl">
              <Link data-theme="dark" to={`/effectif/${p.id}`} className={cn('relative block h-48 overflow-hidden rounded-xl text-white shadow-lg', i % 2 ? 'bg-gradient-to-br from-[#c9082a] to-[#6d0418]' : 'bg-gradient-to-br from-[#1d4fa8] to-[#0a1a38]')}>
                <span aria-hidden="true" className="absolute -left-2 -top-5 text-[8rem] font-black leading-none tracking-tighter text-white/10">{p.jerseyNumber}</span>
                <PlayerPhoto playerId={p.id} hasPhoto={roster.get(p.id)?.hasPhoto ?? false} name={`${p.firstName} ${p.lastName}`} number={p.jerseyNumber} square className="absolute -right-6 bottom-0 h-40 w-48 bg-transparent transition-transform duration-300 group-hover/tilt:scale-105" />
                <span className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/60 to-transparent" aria-hidden="true" />
                <span className="absolute left-4 top-4 [transform:translateZ(30px)]">
                  <span className="block text-xs font-bold uppercase tracking-widest text-white/80">{label}</span>
                  <span className="block text-5xl font-black tracking-tight"><CountUp value={top.value} decimals={1} /></span>
                </span>
                <span className="absolute bottom-3 left-4 max-w-[70%] text-sm font-bold leading-tight drop-shadow">{p.firstName}<br /><span className="text-base font-black uppercase">{p.lastName}</span></span>
              </Link>
            </Tilt3D>
          </li>
        );
      })}
    </ul>
  );
}

/** Écart de points de chaque match : victoires en bleu vers le haut, défaites en rouge vers le bas. */
export function MarginChart({ season }: { season: Season }) {
  const animate = useAnimationLevel() === 'full';
  const data = played(season).map((g) => ({ id: g.gameId, name: frDay(g.date, { day: 'numeric', month: 'short' }), margin: g.ourScore! - g.theirScore!, label: `${g.home ? 'Reçoit' : 'Chez'} ${g.opponent} · ${g.ourScore} à ${g.theirScore}` }));
  if (data.length === 0) return <p className="text-sm text-muted-foreground">Aucun match joué.</p>;
  return (
    <>
      <div className="h-60">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: -24 }} barCategoryGap="18%" title="Écart de points par match (flèches gauche et droite pour parcourir les valeurs)">
            <XAxis dataKey="name" tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={24} />
            <YAxis tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }} tickLine={false} axisLine={false} />
            <ReferenceLine y={0} stroke="var(--input)" />
            <Tooltip cursor={{ fill: 'var(--muted)', opacity: 0.6 }} contentStyle={{ background: 'var(--popover)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 }}
              itemStyle={{ color: 'var(--foreground)' }} labelFormatter={(_, p) => String((p[0]?.payload as { label?: string } | undefined)?.label ?? '')} formatter={(v) => [`${Number(v) > 0 ? '+' : ''}${String(v)}`, 'Écart']} />
            <Bar dataKey="margin" radius={3} isAnimationActive={animate}>{data.map((d) => <Cell key={d.id} fill={d.margin >= 0 ? 'var(--chart-1)' : 'var(--chart-2)'} />)}</Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="sr-only"><table><caption>Écart de points par match</caption><tbody>{data.map((d) => <tr key={d.id}><td>{d.name}</td><td>{d.label}</td><td>{d.margin}</td></tr>)}</tbody></table></div>
    </>
  );
}
