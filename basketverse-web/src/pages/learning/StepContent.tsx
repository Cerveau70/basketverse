/** Affichage d'un contenu de parcours selon sa nature : texte, vidéo annotée, son, image, quiz, exercice, schéma. */
import { CheckCircle2, Clock, Dumbbell, Loader2, Users, XCircle } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api, describeError } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { AnnotatedPlayer, type PlayerController } from '../video/AnnotatedPlayer';
import { docOf, toOverlays } from '../video/annotationModel';
import { canPlay, videoApi, type AnnotationView, type VideoView } from '../video/videoApi';
import type { ExerciseView } from '../training/trainingApi';
import { Markdown } from './Markdown';
import { TacticViewer } from './TacticViewer';
import type { ContentBody, PlayStep, QuizResult } from './learningApi';

function useStream(mediaId: string | undefined) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!mediaId) return;
    let alive = true;
    videoApi.streamUrl(mediaId).then((r) => alive && setUrl(r.url)).catch((e) => alive && setError(describeError(e)));
    return () => {
      alive = false;
    };
  }, [mediaId]);
  return { url, error };
}

function VideoStep({ body }: { body: ContentBody }) {
  const { url, error } = useStream(body.mediaId);
  const [video, setVideo] = useState<VideoView | null>(null);
  const [annotation, setAnnotation] = useState<AnnotationView | null>(null);
  const player = useRef<PlayerController | null>(null);
  useEffect(() => {
    if (!body.mediaId) return;
    void videoApi.get(body.mediaId).then(setVideo).catch(() => undefined);
    if (body.annotationId) void videoApi.annotations(body.mediaId).then((l) => setAnnotation(l.find((a) => a.id === body.annotationId) ?? null)).catch(() => undefined);
  }, [body.mediaId, body.annotationId]);
  const doc = useMemo(() => (annotation ? docOf(annotation) : null), [annotation]);
  const commentary = useStream(doc?.commentary.mediaId ?? undefined);

  if (error) return <p role="alert" className="text-sm text-destructive">{error}</p>;
  if (video && !canPlay(video.contentType)) return <p className="text-sm text-muted-foreground">Cette vidéo MP4 (H.264) se lit dans le navigateur ; l'application desktop lit le WebM.</p>;
  if (!url || (body.annotationId && !doc)) return <div className="grid aspect-video place-items-center rounded-lg border"><Loader2 className="animate-spin text-muted-foreground" aria-label="Chargement de la vidéo" /></div>;
  return (
    <AnnotatedPlayer src={url} fps={video?.fps ?? 30} overlays={doc ? toOverlays(doc) : []} interpolation={doc?.interpolation ?? 'smooth'}
      markers={doc?.markers ?? []} captions={doc?.captions ?? []} commentarySrc={commentary.url} commentaryOffset={doc?.commentary.offset ?? 0}
      controllerRef={player} />
  );
}

function AudioStep({ body }: { body: ContentBody }) {
  const { url, error } = useStream(body.mediaId);
  if (error) return <p role="alert" className="text-sm text-destructive">{error}</p>;
  return (
    <div className="grid gap-3">
      {url ? <audio controls src={url} className="w-full" crossOrigin="anonymous" /> : <Loader2 className="animate-spin text-muted-foreground" />}
      {body.transcript && (
        <div className="rounded-md bg-muted p-3 text-sm">
          <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Transcription</p>
          <p className="whitespace-pre-line">{body.transcript}</p>
        </div>
      )}
    </div>
  );
}

function ImageStep({ body }: { body: ContentBody }) {
  const { url, error } = useStream(body.mediaId);
  if (error) return <p role="alert" className="text-sm text-destructive">{error}</p>;
  return (
    <figure className="grid gap-2">
      {url ? <img src={url} alt={body.caption ?? 'Illustration'} className="max-h-[28rem] w-full rounded-lg border object-contain" /> : <Loader2 className="animate-spin" />}
      {body.caption && <figcaption className="text-sm text-muted-foreground">{body.caption}</figcaption>}
    </figure>
  );
}

function ExerciseStep({ body }: { body: ContentBody }) {
  const [ex, setEx] = useState<ExerciseView | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (body.exerciseId) api<ExerciseView>(`/exercises/${body.exerciseId}`).then(setEx).catch((e) => setError(describeError(e)));
  }, [body.exerciseId]);
  if (error) return <p role="alert" className="text-sm text-destructive">{error}</p>;
  if (!ex) return <Loader2 className="animate-spin text-muted-foreground" />;
  return (
    <div className="grid gap-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Dumbbell className="size-5 text-primary" />
        <h3 className="text-lg font-semibold">{ex.name}</h3>
        <Badge variant="secondary"><Clock className="size-3" />{ex.durationMin} min</Badge>
        {(ex.playersMin || ex.playersMax) && <Badge variant="outline"><Users className="size-3" />{ex.playersMin ?? '?'} à {ex.playersMax ?? '?'} joueurs</Badge>}
        <Badge variant="outline">Difficulté {ex.difficulty}/5</Badge>
      </div>
      {ex.objective && <p><span className="font-medium">Objectif : </span>{ex.objective}</p>}
      {ex.description && <p className="text-muted-foreground">{ex.description}</p>}
      {ex.instructions && <div><p className="font-medium">Consignes</p><p className="whitespace-pre-line">{ex.instructions}</p></div>}
      {ex.successCriteria && <p className="rounded-md bg-primary/10 px-3 py-2"><span className="font-medium">Critère de réussite : </span>{ex.successCriteria}</p>}
    </div>
  );
}

function QuizStep({ step, onSubmit }: { step: PlayStep; onSubmit?: ((answers: number[]) => Promise<QuizResult>) | undefined }) {
  const questions = step.body.questions ?? [];
  const [answers, setAnswers] = useState<(number | null)[]>(() => questions.map(() => null));
  const [result, setResult] = useState<QuizResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const complete = answers.every((a) => a !== null);

  const submit = async () => {
    if (!onSubmit || !complete) return;
    setBusy(true);
    setError(null);
    try {
      setResult(await onSubmit(answers as number[]));
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4">
      {questions.map((q, i) => (
        <fieldset key={i} className="grid gap-2 rounded-lg border p-3">
          <legend className="px-1 font-medium">{i + 1}. {q.prompt}</legend>
          {q.choices.map((c, j) => {
            const chosen = answers[i] === j;
            const good = result && result.answers[i] === j;
            const bad = result && chosen && !good;
            return (
              <label key={j} className={cn('flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm',
                chosen && !result && 'border-primary bg-primary/10', good && 'border-green-600 bg-green-600/10', bad && 'border-destructive bg-destructive/10')}>
                <input type="radio" name={`q${step.id}-${i}`} checked={chosen} disabled={!!result && result.passed}
                  onChange={() => { setAnswers((a) => a.map((x, k) => (k === i ? j : x))); setResult(null); }} />
                <span className="flex-1">{c}</span>
                {good && <CheckCircle2 className="size-4 text-green-600" />}
                {bad && <XCircle className="size-4 text-destructive" />}
              </label>
            );
          })}
          {result && result.explanations[i] && <p className="text-xs text-muted-foreground">{result.explanations[i]}</p>}
        </fieldset>
      ))}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {result && (
        <p role="status" className={cn('rounded-md px-3 py-2 text-sm font-medium', result.passed ? 'bg-success/10 text-success' : 'bg-destructive/10 text-destructive')}>
          {result.score}/{result.total} bonne{result.score > 1 ? 's' : ''} réponse{result.score > 1 ? 's' : ''} : {result.passed ? 'étape validée' : 'il faut 70 % pour valider : réessayez'}
        </p>
      )}
      {onSubmit ? (
        <Button className="justify-self-start" disabled={!complete || busy || !!result?.passed} onClick={() => void submit()}>
          {busy && <Loader2 className="animate-spin" />}Valider mes réponses
        </Button>
      ) : <p className="text-xs text-muted-foreground">Aperçu de l'encadrement : la correction n'est faite que pour les joueurs.</p>}
    </div>
  );
}

export function StepContent({ step, sportCode, onQuiz }: { step: PlayStep; sportCode: string | undefined; onQuiz?: ((answers: number[]) => Promise<QuizResult>) | undefined }) {
  switch (step.kind) {
    case 'TEXT': return <Markdown source={step.body.markdown ?? ''} />;
    case 'VIDEO': return <VideoStep body={step.body} />;
    case 'AUDIO': return <AudioStep body={step.body} />;
    case 'IMAGE': return <ImageStep body={step.body} />;
    case 'EXERCISE': return <ExerciseStep body={step.body} />;
    case 'SCHEMA': return step.body.tacticSystemId ? <TacticViewer tacticId={step.body.tacticSystemId} sportCode={sportCode} /> : null;
    case 'QUIZ': return <QuizStep key={step.id} step={step} onSubmit={onQuiz} />;
  }
}
