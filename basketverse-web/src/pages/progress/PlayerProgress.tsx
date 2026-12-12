/**
 * Progression d'un joueur (F-SUI-01 à 05) : niveau global, radar par famille (actuel / précédent), courbe,
 * compétences, points à améliorer, exercices recommandés, objectifs et historique des évaluations.
 */
import { AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, Dumbbell, Flag, Loader2, Minus, Pencil, Plus, Send, Target, Trash2, Undo2, XCircle } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { describeError } from '@/api/client';
import { useCurrentTeam } from '@/auth/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { trainingApi } from '../training/trainingApi';
import { EvaluationDialog } from './EvaluationDialog';
import { ObjectiveDialog } from './ObjectiveDialog';
import { ProgressLines, SkillRadar } from './ProgressCharts';
import { fr1, frDate, progressApi, signed, type EvaluationView, type ObjectiveView, type ProgressReport } from './progressApi';

function Delta({ v }: { v: number | null | undefined }) {
  if (v == null) return null;
  if (v === 0) return <span className="inline-flex items-center text-xs text-muted-foreground"><Minus className="size-3" /></span>;
  return v > 0
    ? <span className="inline-flex items-center text-xs text-success"><ArrowUp className="size-3" />{Math.abs(v)}</span>
    : <span className="inline-flex items-center text-xs text-destructive"><ArrowDown className="size-3" />{Math.abs(v)}</span>;
}

export function PlayerProgress({ playerId }: { playerId: string }) {
  const { team, can } = useCurrentTeam();
  const [report, setReport] = useState<ProgressReport | null>(null);
  const [evals, setEvals] = useState<EvaluationView[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [category, setCategory] = useState<string | null>(null);
  const [evalDialog, setEvalDialog] = useState<{ editing: EvaluationView | null } | null>(null);
  const [objDialog, setObjDialog] = useState<{ editing: ObjectiveView | null; preset?: { skill: string; title: string } | null } | null>(null);

  const reload = useCallback(() => {
    Promise.all([progressApi.report(playerId), progressApi.evaluations(playerId)])
      .then(([r, e]) => { setReport(r); setEvals(e); setCategory((c) => c ?? r.categories[0]?.code ?? null); })
      .catch((e) => setError(describeError(e)));
  }, [playerId]);
  useEffect(reload, [reload]);

  if (error && !report) return <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>;
  if (!report || !team) return <Card className="grid h-64 place-items-center"><Loader2 className="animate-spin text-muted-foreground" aria-label="Chargement" /></Card>;

  const cat = report.categories.find((c) => c.code === category) ?? report.categories[0];
  const staff = can('ROSTER_READ');
  const canAssign = can('SESSIONS_WRITE');
  const setStatus = async (o: ObjectiveView, status: ObjectiveView['status']) => {
    try {
      await progressApi.updateObjective(o.id, { title: o.title, description: o.description, skillCode: o.skillCode, targetValue: o.targetValue, dueDate: o.dueDate, status, version: o.version });
      reload();
    } catch (e) { setError(describeError(e)); }
  };
  const assign = async (exerciseId: string, name: string) => {
    try {
      await trainingApi.assign(team.id, { exerciseId, playerIds: [playerId] });
      setInfo(`« ${name} » assigné : le joueur le retrouve dans ses exercices.`);
      reload();
    } catch (e) { setError(describeError(e)); }
  };

  return (
    <div className="grid gap-4">
      {(error || info) && <p role={error ? 'alert' : 'status'} className={error ? 'rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive' : 'rounded-md bg-muted px-3 py-2 text-sm'}>{error ?? info}</p>}

      <div className="grid gap-4 md:grid-cols-4">
        <Card><CardContent className="p-4">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Niveau global</p>
          <p className="mt-1 text-3xl font-bold tabular-nums">{fr1(report.overall)}<span className="text-base font-normal text-muted-foreground"> / {report.rating.max}</span></p>
          {report.overallDelta != null && <p className={cn('text-sm', report.overallDelta >= 0 ? 'text-success' : 'text-destructive')}>{signed(report.overallDelta)} depuis l'évaluation précédente</p>}
        </CardContent></Card>
        <Card><CardContent className="p-4">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Évaluations</p>
          <p className="mt-1 text-3xl font-bold tabular-nums">{report.evaluationCount}</p>
          <p className="text-sm text-muted-foreground">dernière le {frDate(report.lastEvaluation)}</p>
        </CardContent></Card>
        <Card><CardContent className="p-4">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Points à améliorer</p>
          <p className="mt-1 text-3xl font-bold tabular-nums text-warning">{report.weaknesses.length}</p>
          <p className="text-sm text-muted-foreground">sous {report.rating.threshold} ou en baisse</p>
        </CardContent></Card>
        <Card><CardContent className="flex h-full flex-col justify-between gap-2 p-4">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Objectifs en cours</p>
          <p className="text-3xl font-bold tabular-nums">{report.objectives.filter((o) => o.status === 'OPEN').length}</p>
          {report.canEvaluate && <Button size="sm" onClick={() => setEvalDialog({ editing: null })}><Plus />Nouvelle évaluation</Button>}
        </CardContent></Card>
      </div>

      {report.evaluationCount === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">Aucune évaluation pour l'instant.</Card>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2 [&>*]:min-w-0">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Compétences : comparaison avec l'évaluation précédente</CardTitle>
              <div className="flex flex-wrap gap-1 pt-1" role="tablist" aria-label="Famille de compétences">
                {report.categories.map((c) => (
                  <button key={c.code} type="button" role="tab" aria-selected={c.code === cat?.code} onClick={() => setCategory(c.code)}
                    className={cn('rounded-full border px-3 py-1 text-xs', c.code === cat?.code ? 'border-primary bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted')}>
                    {c.label} · {fr1(c.average)}
                  </button>
                ))}
              </div>
            </CardHeader>
            <CardContent>{cat && <SkillRadar category={cat} rating={report.rating} />}</CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base">Progression par évaluation</CardTitle>
              <CardDescription>Moyenne générale et moyenne de chaque famille ; seuil de travail en pointillé.</CardDescription></CardHeader>
            <CardContent><ProgressLines series={report.series} categories={report.categories} rating={report.rating} height="h-72" /></CardContent>
          </Card>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3 [&>*]:min-w-0">
        <Card className="lg:col-span-2">
          <CardHeader className="pb-2"><CardTitle className="text-base">Grille d'évaluation</CardTitle></CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            {report.categories.map((c) => (
              <div key={c.code}>
                <p className="mb-1.5 flex items-center justify-between text-sm font-semibold">{c.label}<span className="font-normal tabular-nums text-muted-foreground">{fr1(c.average)}</span></p>
                <ul className="grid gap-1">
                  {c.skills.map((s) => {
                    const low = s.current != null && s.current < report.rating.threshold;
                    return (
                      <li key={s.code} className="grid grid-cols-[minmax(0,9rem)_1fr_1.5rem_2rem] items-center gap-2 text-sm">
                        <span className="truncate">{s.label}</span>
                        <span className="h-2 overflow-hidden rounded-full bg-muted" role="meter" aria-label={s.label} aria-valuemin={report.rating.min} aria-valuemax={report.rating.max} aria-valuenow={s.current ?? undefined}>
                          <span className={cn('block h-full rounded-full', low ? 'bg-warning' : 'bg-primary')} style={{ width: `${((s.current ?? 0) / report.rating.max) * 100}%` }} />
                        </span>
                        <span className="text-right font-mono tabular-nums">{s.current ?? '—'}</span>
                        <Delta v={s.delta} />
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </CardContent>
        </Card>

        <div className="grid content-start gap-4">
          <Card>
            <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><AlertTriangle className="size-4 text-warning" />Points à améliorer</CardTitle></CardHeader>
            <CardContent>
              {report.weaknesses.length === 0 ? <p className="text-sm text-muted-foreground">Aucune compétence sous le seuil ni en baisse.</p> : (
                <ul className="grid gap-1.5 text-sm">
                  {report.weaknesses.slice(0, 8).map((w) => (
                    <li key={w.skill} className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate">{w.label}</span>
                      {w.reasons.includes('REGRESSION') && <Badge variant="destructive" className="text-[10px]">en baisse {w.previous}→{w.current}</Badge>}
                      {w.reasons.includes('BELOW_THRESHOLD') && <Badge variant="outline" className="border-warning text-[10px] text-warning">{w.current} / {report.rating.max}</Badge>}
                      {report.canEvaluate && (
                        <button type="button" className="text-muted-foreground hover:text-primary" aria-label={`Fixer un objectif sur ${w.label}`}
                          onClick={() => setObjDialog({ editing: null, preset: { skill: w.skill, title: `Progresser en ${w.label.toLowerCase()}` } })}><Flag className="size-3.5" /></button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base"><Dumbbell className="size-4 text-primary" />Exercices recommandés</CardTitle>
              <CardDescription>Exercices de la bibliothèque qui travaillent les points à améliorer.</CardDescription>
            </CardHeader>
            <CardContent>
              {report.recommendations.length === 0 ? <p className="text-sm text-muted-foreground">Aucun exercice de la bibliothèque ne cible ces compétences.</p> : (
                <ul className="grid gap-2 text-sm">
                  {report.recommendations.map((r) => (
                    <li key={r.exerciseId} className="rounded-md border p-2">
                      <div className="flex items-start gap-2">
                        <span className="min-w-0 flex-1 font-medium">{r.name}</span>
                        <span className="text-xs text-muted-foreground">{r.durationMin} min</span>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">Travaille : {r.skillLabels.join(', ')}</p>
                      <div className="mt-1.5">
                        {r.assigned ? <Badge variant="secondary"><CheckCircle2 className="size-3" />Déjà assigné</Badge>
                          : canAssign ? <Button size="sm" variant="outline" className="h-7" onClick={() => void assign(r.exerciseId, r.name)}><Send />Assigner</Button>
                            : !staff ? <Link to="/entrainements" className="text-xs text-primary hover:underline">Voir mes exercices</Link> : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-base"><Target className="size-4 text-primary" />Objectifs</CardTitle>
              {report.canEvaluate && <Button size="sm" variant="outline" onClick={() => setObjDialog({ editing: null })}><Plus />Objectif</Button>}
            </div>
          </CardHeader>
          <CardContent>
            {report.objectives.length === 0 ? <p className="text-sm text-muted-foreground">Aucun objectif fixé.</p> : (
              <ul className="grid gap-2 text-sm">
                {report.objectives.map((o) => (
                  <li key={o.id} className={cn('rounded-md border p-2.5', o.status !== 'OPEN' && 'opacity-70')}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={cn('min-w-0 flex-1 font-medium', o.status === 'ABANDONED' && 'line-through')}>{o.title}</span>
                      {o.status === 'DONE' && <Badge variant="success"><CheckCircle2 className="size-3" />Atteint</Badge>}
                      {o.status === 'OPEN' && o.reached && <Badge variant="success">Cible atteinte</Badge>}
                      {o.overdue && <Badge variant="destructive">En retard</Badge>}
                      {o.dueDate && <span className="text-xs text-muted-foreground">échéance {frDate(o.dueDate, { day: 'numeric', month: 'short' })}</span>}
                    </div>
                    {o.description && <p className="mt-0.5 text-xs text-muted-foreground">{o.description}</p>}
                    {o.skillLabel && (
                      <div className="mt-1.5 grid grid-cols-[1fr_auto] items-center gap-2 text-xs">
                        <span className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={`Avancement de ${o.title}`} aria-valuenow={o.progressPercent ?? 0} aria-valuemin={0} aria-valuemax={100}>
                          <span className="block h-full rounded-full bg-primary" style={{ width: `${o.progressPercent ?? 0}%` }} />
                        </span>
                        <span className="tabular-nums text-muted-foreground">{o.skillLabel} : {o.currentValue ?? '—'}{o.targetValue != null ? ` / ${o.targetValue}` : ''}</span>
                      </div>
                    )}
                    {report.canEvaluate && (
                      <div className="mt-1.5 flex gap-1">
                        {o.status === 'OPEN' ? (
                          <>
                            <Button size="sm" variant="ghost" className="h-7" onClick={() => void setStatus(o, 'DONE')}><CheckCircle2 />Atteint</Button>
                            <Button size="sm" variant="ghost" className="h-7" onClick={() => void setStatus(o, 'ABANDONED')}><XCircle />Abandonner</Button>
                            <Button size="sm" variant="ghost" className="h-7" onClick={() => setObjDialog({ editing: o })}><Pencil />Modifier</Button>
                          </>
                        ) : <Button size="sm" variant="ghost" className="h-7" onClick={() => void setStatus(o, 'OPEN')}><Undo2 />Rouvrir</Button>}
                        <Button size="sm" variant="ghost" className="ml-auto h-7 text-destructive" aria-label={`Supprimer ${o.title}`}
                          onClick={() => void progressApi.removeObjective(o.id).then(reload).catch((e) => setError(describeError(e)))}><Trash2 /></Button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Historique des évaluations</CardTitle></CardHeader>
          <CardContent>
            {evals.length === 0 ? <p className="text-sm text-muted-foreground">Aucune évaluation.</p> : (
              <ul className="divide-y text-sm">
                {evals.map((e) => (
                  <li key={e.id} className="flex items-center gap-2 py-2">
                    <span className="w-28 shrink-0 tabular-nums">{frDate(e.date)}</span>
                    <span className="min-w-0 flex-1 truncate text-muted-foreground">{e.evaluatorName ?? '—'} · {Object.keys(e.scores).length} compétences{e.notes ? ` · ${e.notes}` : ''}</span>
                    <span className="font-mono tabular-nums">{fr1(e.average)}</span>
                    {e.editable && (
                      <>
                        <Button size="icon" variant="ghost" className="size-7" aria-label={`Modifier l'évaluation du ${frDate(e.date)}`} onClick={() => setEvalDialog({ editing: e })}><Pencil /></Button>
                        <Button size="icon" variant="ghost" className="size-7 text-destructive" aria-label={`Supprimer l'évaluation du ${frDate(e.date)}`}
                          onClick={() => void progressApi.removeEvaluation(e.id).then(reload).catch((x) => setError(describeError(x)))}><Trash2 /></Button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <EvaluationDialog open={evalDialog !== null} playerId={playerId} report={report} editing={evalDialog?.editing ?? null}
        onClose={() => setEvalDialog(null)} onSaved={() => { setEvalDialog(null); setInfo('Évaluation enregistrée.'); reload(); }} />
      <ObjectiveDialog open={objDialog !== null} playerId={playerId} report={report} editing={objDialog?.editing ?? null} preset={objDialog?.preset ?? null}
        onClose={() => setObjDialog(null)} onSaved={() => { setObjDialog(null); reload(); }} />
    </div>
  );
}
