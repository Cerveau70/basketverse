/**
 * Statistiques des joueurs sur la saison : tableau triable (moyennes par match), recherche par nom ou numéro,
 * photo de chaque joueur et accès à sa fiche.
 */
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import type { PlayerView } from '@/api/types';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { PlayerPhoto } from '../roster/PlayerPhoto';
import { fr1, type Season } from './matchApi';
import { matchesQuery, sortPlayers, type SortDir } from './matchInsights';

interface Col { key: string; label: string; title: string; pct?: boolean }

export const STAT_COLUMNS: Col[] = [
  { key: 'games', label: 'MJ', title: 'Matchs joués' },
  { key: 'min', label: 'MIN', title: 'Minutes par match' },
  { key: 'pts', label: 'PTS', title: 'Points par match' },
  { key: 'reb', label: 'REB', title: 'Rebonds par match' },
  { key: 'oreb', label: 'RO', title: 'Rebonds offensifs par match' },
  { key: 'ast', label: 'PD', title: 'Passes décisives par match' },
  { key: 'stl', label: 'INT', title: 'Interceptions par match' },
  { key: 'blk', label: 'CT', title: 'Contres par match' },
  { key: 'tov', label: 'BP', title: 'Balles perdues par match' },
  { key: 'fg_pct', label: 'TIRS %', title: 'Réussite aux tirs', pct: true },
  { key: 'fg3_pct', label: '3 PTS %', title: 'Réussite à 3 points', pct: true },
  { key: 'ft_pct', label: 'LF %', title: 'Réussite aux lancers francs', pct: true },
];

const PAGE = 15;

export function PlayersStats({ season, roster, positionOf }: {
  season: Season | null;
  roster: Map<string, PlayerView>;
  positionOf: (p: PlayerView | undefined) => string;
}) {
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<{ key: string; dir: SortDir }>({ key: 'pts', dir: 'desc' });
  const [page, setPage] = useState(0);
  const rows = useMemo(
    () => sortPlayers((season?.players ?? []).filter((p) => matchesQuery(p, q)), sort.key, sort.dir),
    [season, q, sort]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const current = Math.min(page, pages - 1);
  const shown = rows.slice(current * PAGE, current * PAGE + PAGE);

  const header = (key: string, label: string, title: string, className?: string) => {
    const active = sort.key === key;
    return (
      <th key={key} scope="col" title={title} aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
        className={cn('whitespace-nowrap px-2 py-2.5 text-[11px] font-bold uppercase tracking-wider', className)}>
        <button type="button" className={cn('inline-flex items-center gap-0.5 hover:text-foreground', active ? 'text-primary' : 'text-muted-foreground')}
          onClick={() => { setPage(0); setSort((s) => ({ key, dir: s.key === key && s.dir === 'desc' ? 'asc' : key === 'name' ? 'asc' : 'desc' })); }}>
          {label}{active && (sort.dir === 'asc' ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
        </button>
      </th>
    );
  };

  return (
    <Card className="gap-0 p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
        <h2 className="text-lg font-black uppercase tracking-tight">Statistiques des joueurs</h2>
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative">
            <span className="sr-only">Rechercher un joueur</span>
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Nom ou numéro" className="h-9 w-52 pl-8" />
          </label>
          <span className="text-sm text-muted-foreground tabular-nums">{rows.length} joueur{rows.length > 1 ? 's' : ''} · Page {current + 1} sur {pages}</span>
          <div className="flex">
            <Button size="icon" variant="outline" className="size-9 rounded-r-none" aria-label="Page précédente" disabled={current === 0} onClick={() => setPage(current - 1)}><ChevronLeft /></Button>
            <Button size="icon" variant="outline" className="size-9 rounded-l-none border-l-0" aria-label="Page suivante" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}><ChevronRight /></Button>
          </div>
        </div>
      </div>
      {!season ? <p className="p-6 text-sm text-muted-foreground">Chargement des statistiques…</p> : rows.length === 0 ? (
        <p className="p-6 text-sm text-muted-foreground">{q ? 'Aucun joueur ne correspond à la recherche.' : 'Aucune statistique : remplissez une feuille de match.'}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-sm">
            <caption className="sr-only">Moyennes par match de la saison, triables par colonne</caption>
            <thead className="bg-muted/60">
              <tr>
                {header('name', 'Joueur', 'Nom du joueur', 'pl-4 text-left')}
                {header('number', 'N°', 'Numéro de maillot', 'text-right')}
                <th scope="col" className="px-2 py-2.5 text-left text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Poste</th>
                {STAT_COLUMNS.map((c) => header(c.key, c.label, c.title, 'text-right'))}
              </tr>
            </thead>
            <tbody>
              {shown.map((p, i) => {
                const view = roster.get(p.player.id);
                return (
                  <tr key={p.player.id} className={cn('border-t transition-colors hover:bg-primary/5', i % 2 === 1 && 'bg-muted/25')}>
                    <th scope="row" className="py-2 pl-4 pr-2 text-left font-normal">
                      <Link to={`/matchs/joueurs/${p.player.id}`} className="flex items-center gap-3 font-medium text-primary hover:underline">
                        <PlayerPhoto playerId={p.player.id} hasPhoto={view?.hasPhoto ?? false} name={`${p.player.firstName} ${p.player.lastName}`} number={p.player.jerseyNumber} className="size-10 shrink-0" />
                        <span className="whitespace-nowrap">{p.player.firstName} {p.player.lastName}</span>
                      </Link>
                    </th>
                    <td className="px-2 text-right tabular-nums">{p.player.jerseyNumber ?? '—'}</td>
                    <td className="px-2 text-muted-foreground">{positionOf(view)}</td>
                    {STAT_COLUMNS.map((c) => (
                      <td key={c.key} className={cn('px-2 text-right tabular-nums', sort.key === c.key && 'font-semibold text-foreground')}>
                        {c.key === 'games' ? p.games : fr1(p.averages[c.key])}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
