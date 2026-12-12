/**
 * Lecture d'un parcours d'auto-entraînement (F-GEN-03, F-GEN-07) : étapes multimédia dans l'ordre,
 * temps passé envoyé régulièrement, validation des étapes et quiz corrigés par le serveur.
 */
import { ArrowLeft, ArrowRight, CheckCircle2, Clock, Loader2, Target } from 'lucide-react';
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
import { JourneyArc } from './JourneyArc';
import { STAGE } from './stages';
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
      <Button asChild variant="ghost" size="sm" className="mb-3"><Link to="/parcours"><ArrowLeft />Parcours</Link></Button>
      <section data-theme="dark" aria-label={view.title} className="mb-5 grid overflow-hidden rounded-xl bg-[#071226] text-white shadow-lg lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="flex flex-col justify-center gap-3 p-5 sm:p-7">
          <p className="text-xs font-bold uppercase tracking-widest text-white/75">{asPlayer ? 'Parcours d\'auto-entraînement' : 'Aperçu de l\'encadrement'}</p>
          <h1 className="text-3xl font-black uppercase leading-none tracking-tight sm:text-4xl">{view.title}</h1>
          {view.description && <p className="text-white/85">{view.description}</p>}
          {view.objective && <p className="flex gap-2 text-sm font-medium"><Target className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{view.objective}</p>}
          {asPlayer && (
            <div className="grid gap-1.5">
              <div className="h-2 overflow-hidden rounded-full bg-white/15" role="progressbar" aria-label="Progression" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}><div className="h-2 rounded-full bg-[#f0445c] transition-[width] duration-700" style={{ width: `${percent}%` }} /></div>
              <p className="text-sm text-white/85"><b className="text-white">{percent} %</b> · {view.stepsDone} étape{view.stepsDone > 1 ? 's' : ''} sur {view.total} · {formatDuration(view.secondsSpent + local)} de travail</p>
            </div>
          )}
        </div>
        <div className="flex items-end bg-gradient-to-br from-[#071226] to-nba-blue pt-6"><JourneyArc total={view.total} done={asPlayer ? view.stepsDone : null} current={index} /></div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[19rem_minmax(0,1fr)]">
        <Card className="h-fit min-w-0">
          <CardContent className="p-3">
            <ol className="space-y-1">
              {view.steps.map((s, i) => {
                const ok = s.progress?.status === 'DONE';
                return (
                  <li key={s.id}>
                    <button type="button" onClick={() => setIndex(i)} aria-current={i === index ? 'step' : undefined}
                      className={cn('flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm transition-colors', i === index ? 'bg-primary/10' : 'hover:bg-muted')}>
                      <span aria-hidden="true" className={cn('grid size-10 shrink-0 place-items-center rounded-full text-white', i === index && 'ring-2 ring-nba-red ring-offset-2 ring-offset-card')} style={{ background: ok ? '#047857' : STAGE[s.kind].color }}>{ok ? <CheckCircle2 className="size-5" /> : <span className="font-black">{i + 1}</span>}</span>
                      <span className="min-w-0 flex-1"><span className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">{STAGE[s.kind].verb}</span><span className={cn('block leading-tight', i === index && 'font-bold')}>{s.title}</span></span>
                      {ok && <span className="sr-only">Terminée</span>}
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
              <div className="mr-auto"><p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Étape {index + 1} sur {view.total} · {STAGE[step.kind].verb} · {KIND_LABELS[step.kind]}</p>
              <h2 className="text-2xl font-black uppercase leading-tight tracking-tight">{step.title}</h2></div>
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
