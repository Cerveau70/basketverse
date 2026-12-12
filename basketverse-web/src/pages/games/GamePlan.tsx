/**
 * Plan de match (F-MAT-01) : stratégies offensives et défensives (systèmes du tableau tactique), objectifs
 * collectifs évalués par le serveur sur les statistiques du match, consignes.
 */
import { CheckCircle2, CircleDashed, Plus, X, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { describeError } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { tacticsApi, type TacticSummary } from '../tactics/tacticsApi';
import { fr1, matchApi, objectiveMetrics, type Comparator, type MatchStats, type Objective } from './matchApi';

const select = 'h-9 rounded-md border border-input bg-background px-2 text-sm';

export function GamePlan({ data, teamId, onChange, onError }: { data: MatchStats; teamId: string; onChange: (d: MatchStats) => void; onError: (m: string | null) => void }) {
  const [systems, setSystems] = useState<TacticSummary[]>([]);
  const [offense, setOffense] = useState<string[]>([]);
  const [defense, setDefense] = useState<string[]>([]);
  const [objectives, setObjectives] = useState<Objective[]>([]);
  const [notes, setNotes] = useState('');
  const [dirty, setDirty] = useState(false);
  const metrics = objectiveMetrics(data.catalog);
  const edit = data.canEdit;

  useEffect(() => { tacticsApi.list(teamId).then(setSystems).catch(() => setSystems([])); }, [teamId]);
  useEffect(() => {
    setOffense(data.plan.offense.map((s) => s.id));
    setDefense(data.plan.defense.map((s) => s.id));
    setObjectives(data.plan.objectives.map((o) => o.objective));
    setNotes(data.plan.notes ?? '');
    setDirty(false);
  }, [data.plan]);

  const save = () => matchApi.plan(data.gameId, { offense, defense, objectives, notes: notes || null }).then(onChange).catch((e) => onError(describeError(e)));
  const side = (title: string, category: 'OFFENSE' | 'DEFENSE', list: string[], set: (l: string[]) => void) => (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="text-base">{title}</CardTitle></CardHeader>
      <CardContent className="grid gap-2">
        <ul className="grid gap-1 text-sm">
          {list.map((id) => {
            const s = systems.find((x) => x.id === id) ?? data.plan.offense.concat(data.plan.defense).find((x) => x.id === id);
            return (
              <li key={id} className="flex items-center gap-2">
                <Link to={`/tactique/${id}`} className="min-w-0 flex-1 truncate hover:underline">{s?.name ?? '…'}</Link>
                {edit && <Button size="icon" variant="ghost" className="size-7" aria-label="Retirer le système" onClick={() => { set(list.filter((x) => x !== id)); setDirty(true); }}><X /></Button>}
              </li>
            );
          })}
          {list.length === 0 && <li className="text-muted-foreground">Aucun système choisi.</li>}
        </ul>
        {edit && (
          <select aria-label={`Ajouter un système (${title.toLowerCase()})`} className={select} value=""
            onChange={(e) => { if (e.target.value) { set([...list, e.target.value]); setDirty(true); } }}>
            <option value="">+ Ajouter un système de l'équipe</option>
            {systems.filter((s) => s.category === category && !list.includes(s.id)).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        )}
      </CardContent>
    </Card>
  );

  return (
    <div className="grid gap-4">
      <div className="grid gap-4 md:grid-cols-2">
        {side('Stratégies offensives', 'OFFENSE', offense, setOffense)}
        {side('Stratégies défensives', 'DEFENSE', defense, setDefense)}
      </div>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Objectifs collectifs</CardTitle>
          <CardDescription>Évalués automatiquement à partir des statistiques du match.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2">
          {objectives.map((o, i) => {
            const r = data.plan.objectives[i];
            const same = r && r.objective.metric === o.metric && r.objective.target === o.target && r.objective.comparator === o.comparator;
            return (
              <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
                {edit ? (
                  <>
                    <Input className="h-9 w-64" aria-label="Libellé de l'objectif" value={o.label} maxLength={120}
                      onChange={(e) => { setObjectives(objectives.map((x, j) => (j === i ? { ...x, label: e.target.value } : x))); setDirty(true); }} />
                    <select aria-label="Statistique" className={select} value={o.metric}
                      onChange={(e) => { setObjectives(objectives.map((x, j) => (j === i ? { ...x, metric: e.target.value } : x))); setDirty(true); }}>
                      {metrics.map((m) => <option key={m.code} value={m.code}>{m.label}</option>)}
                    </select>
                    <select aria-label="Sens" className={select} value={o.comparator}
                      onChange={(e) => { setObjectives(objectives.map((x, j) => (j === i ? { ...x, comparator: e.target.value as Comparator } : x))); setDirty(true); }}>
                      <option value="GTE">au moins</option>
                      <option value="LTE">au plus</option>
                    </select>
                    <Input type="number" min={0} className="h-9 w-20" aria-label="Cible" value={o.target}
                      onChange={(e) => { setObjectives(objectives.map((x, j) => (j === i ? { ...x, target: Number(e.target.value) } : x))); setDirty(true); }} />
                    <Button size="icon" variant="ghost" className="size-8" aria-label="Supprimer l'objectif" onClick={() => { setObjectives(objectives.filter((_, j) => j !== i)); setDirty(true); }}><X /></Button>
                  </>
                ) : <span className="font-medium">{o.label}</span>}
                {same && r.met === true && <Badge variant="success"><CheckCircle2 className="size-3" />Atteint · {fr1(r.actual)}</Badge>}
                {same && r.met === false && <Badge variant="destructive"><XCircle className="size-3" />Manqué · {fr1(r.actual)}</Badge>}
                {same && r.met === null && <Badge variant="outline"><CircleDashed className="size-3" />À évaluer après le match</Badge>}
              </div>
            );
          })}
          {objectives.length === 0 && <p className="text-sm text-muted-foreground">Aucun objectif.</p>}
          {edit && objectives.length < 10 && (
            <Button size="sm" variant="outline" className="w-fit" onClick={() => { setObjectives([...objectives, { label: 'Nouvel objectif', metric: metrics[0]!.code, comparator: 'GTE', target: 0 }]); setDirty(true); }}>
              <Plus />Objectif
            </Button>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">Consignes</CardTitle></CardHeader>
        <CardContent>
          {edit ? <textarea rows={3} maxLength={4000} value={notes} onChange={(e) => { setNotes(e.target.value); setDirty(true); }} aria-label="Consignes du match"
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ring" />
            : <p className="whitespace-pre-line text-sm">{notes || '—'}</p>}
        </CardContent>
      </Card>
      {edit && <div className="flex justify-end"><Button disabled={!dirty} onClick={() => void save()}>Enregistrer le plan de match</Button></div>}
    </div>
  );
}
