/**
 * Lecture d'un parcours d'auto-entraînement (F-GEN-03, F-GEN-07) : étapes multimédia dans l'ordre,
 * temps passé envoyé régulièrement, validation des étapes et quiz corrigés par le serveur.
 */
import { ArrowLeft, ArrowRight, CheckCircle2, Circle, Clock, Loader2, Target } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { describeError } from '@/api/client';
import { useCurrentTeam } from '@/auth/session';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { formatDuration, KIND_LABELS, learningApi, type PlayView, type StepProgress } from './learningApi';
import { StepContent } from './StepContent';

/** Fréquence d'envoi du temps passé (le serveur plafonne chaque envoi). */
const TICK_S = 10;

export function PathPlayerPage() {
  const { pathId = '' } = useParams();
  const { team } = useCurrentTeam();
  const [view, setView] = useState<PlayView | null>(null);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [local, setLocal] = useState(0);
  const [busy, setBusy] = useState(false);
  const pending = useRef(0);

  useEffect(() => {
    learningApi.play(pathId).then((v) => {
      setView(v);
      // reprise à la première étape non terminée
      const first = v.steps.findIndex((s) => s.progress?.status !== 'DONE');
      setIndex(first < 0 ? 0 : first);
    }).catch((e) => setError(describeError(e)));
  }, [pathId]);

  const step = view?.steps[index];
  const asPlayer = view?.asPlayer ?? false;

  const patchProgress = useCallback((stepId: string, p: StepProgress) => {
    setView((v) => {
      if (!v) return v;
      const steps = v.steps.map((s) => (s.id === stepId ? { ...s, progress: p } : s));
      return { ...v, steps, stepsDone: steps.filter((s) => s.progress?.status === 'DONE').length, secondsSpent: steps.reduce((n, s) => n + (s.progress?.secondsSpent ?? 0), 0) };
    });
  }, []);

  // Temps passé : compté quand la page est visible, envoyé toutes les 10 s et au changement d'étape
  const flush = useCallback(async (stepId: string) => {
    const s = Math.round(pending.current);
    if (!asPlayer || s < 1) return;
    pending.current = 0;
    try {
      patchProgress(stepId, await learningApi.time(pathId, stepId, s));
      setLocal(0);
    } catch { /* hors ligne : renvoyé au prochain envoi */ pending.current += s; }
  }, [asPlayer, pathId, patchProgress]);

  useEffect(() => {
    if (!step || !asPlayer) return;
    setLocal(0);
    pending.current = 0;
    let n = 0;
    const id = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      pending.current += 1;
      setLocal((l) => l + 1);
      if (++n % TICK_S === 0) void flush(step.id);
    }, 1000);
    return () => {
      clearInterval(id);
      void flush(step.id);
    };
  }, [step?.id, asPlayer, flush]);

  if (error && !view) {
    return <><PageHeader title="Parcours" /><p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p></>;
  }
  if (!view || !step) return <Card className="grid h-64 place-items-center"><Loader2 className="animate-spin text-muted-foreground" aria-label="Chargement" /></Card>;

  const spent = (step.progress?.secondsSpent ?? 0) + local;
  const done = step.progress?.status === 'DONE';
  const percent = view.total ? Math.round((view.stepsDone / view.total) * 100) : 0;

  const complete = async () => {
    setBusy(true);
    setError(null);
    try {
      await flush(step.id);
      patchProgress(step.id, await learningApi.complete(pathId, step.id));
      if (index < view.steps.length - 1) setIndex(index + 1);
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title={view.title} description={view.description ?? undefined}
        actions={<Button asChild variant="ghost" size="sm"><Link to="/parcours"><ArrowLeft />Parcours</Link></Button>} />

      <div className="grid gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <Card className="h-fit min-w-0">
          <CardContent className="grid grid-cols-[minmax(0,1fr)] gap-4 p-4">
            {view.objective && <p className="flex gap-2 text-sm"><Target className="mt-0.5 size-4 shrink-0 text-primary" />{view.objective}</p>}
            {asPlayer ? (
              <div className="grid gap-1.5">
                <div className="flex justify-between text-sm"><span className="font-medium">Progression</span><span className="tabular-nums">{percent} %</span></div>
                <div className="h-2 rounded-full bg-muted" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-2 rounded-full bg-primary transition-[width]" style={{ width: `${percent}%` }} />
                </div>
                <p className="text-xs text-muted-foreground">{view.stepsDone}/{view.total} étapes · {formatDuration(view.secondsSpent + local)} passées</p>
              </div>
            ) : <Badge variant="secondary" className="justify-self-start">Aperçu de l'encadrement</Badge>}
            <ol className="space-y-1">
              {view.steps.map((s, i) => {
                const ok = s.progress?.status === 'DONE';
                return (
                  <li key={s.id}>
                    <button type="button" onClick={() => setIndex(i)} aria-current={i === index ? 'step' : undefined}
                      className={cn('flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm', i === index ? 'bg-primary/10 font-medium text-primary' : 'hover:bg-muted')}>
                      {ok ? <CheckCircle2 className="size-4 shrink-0 text-green-600" /> : <Circle className="size-4 shrink-0 text-muted-foreground" />}
                      <span className="min-w-0 flex-1 truncate">{i + 1}. {s.title}</span>
                      <span className="text-xs text-muted-foreground">{KIND_LABELS[s.kind]}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardContent className="grid grid-cols-[minmax(0,1fr)] gap-5 p-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">Étape {index + 1}/{view.total} · {KIND_LABELS[step.kind]}</Badge>
              <h2 className="text-lg font-semibold">{step.title}</h2>
              {done && <Badge variant="success"><CheckCircle2 className="size-3" />Terminée</Badge>}
              {step.progress?.quizTotal != null && <Badge variant="secondary">Meilleur score {step.progress.quizScore}/{step.progress.quizTotal} · {step.progress.attempts} essai{step.progress.attempts > 1 ? 's' : ''}</Badge>}
            </div>

            <StepContent step={step} sportCode={team?.sport.code}
              onQuiz={asPlayer ? async (answers) => {
                await flush(step.id);
                const r = await learningApi.quiz(pathId, step.id, answers);
                const p = await learningApi.play(pathId);
                setView((v) => (v ? { ...p } : v));
                return r;
              } : undefined} />

            {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

            <div className="flex flex-wrap items-center gap-2 border-t pt-4">
              <Button variant="outline" disabled={index === 0} onClick={() => setIndex(index - 1)}><ArrowLeft />Précédente</Button>
              {asPlayer && step.kind !== 'QUIZ' && !done && (
                <Button disabled={busy || spent < step.minSeconds} onClick={() => void complete()}>
                  {busy ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}J'ai terminé cette étape
                </Button>
              )}
              {asPlayer && step.minSeconds > 0 && !done && step.kind !== 'QUIZ' && (
                <span className="flex items-center gap-1 text-xs text-muted-foreground"><Clock className="size-3.5" />{Math.min(spent, step.minSeconds)}/{step.minSeconds} s minimum</span>
              )}
              <Button variant="outline" className="ml-auto" disabled={index >= view.steps.length - 1} onClick={() => setIndex(index + 1)}>Suivante<ArrowRight /></Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
