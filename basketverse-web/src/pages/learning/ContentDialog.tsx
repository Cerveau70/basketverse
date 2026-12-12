/** Création et modification d'un contenu réutilisable (F-GEN-06) ; chaque changement du corps crée une version. */
import { Loader2, Plus, Trash2, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { describeError } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { tacticsApi, type TacticSummary } from '../tactics/tacticsApi';
import { trainingApi, type ExerciseView } from '../training/trainingApi';
import { videoApi, type AnnotationView, type MediaView, type VideoView } from '../video/videoApi';
import { KIND_LABELS, learningApi, type ContentBody, type ContentKind, type ContentView, type QuizQuestion } from './learningApi';

const select = 'flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm';
const textarea = 'min-h-24 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ring';

interface Props {
  teamId: string;
  content: ContentView | 'new' | null;
  onClose: () => void;
  onSaved: (c: ContentView) => void;
}

export function ContentDialog({ teamId, content, onClose, onSaved }: Props) {
  const existing = content && content !== 'new' ? content : null;
  const [kind, setKind] = useState<ContentKind>(existing?.kind ?? 'TEXT');
  const [title, setTitle] = useState(existing?.title ?? '');
  const [body, setBody] = useState<ContentBody>(existing?.body ?? { markdown: '' });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [videos, setVideos] = useState<VideoView[]>([]);
  const [annotations, setAnnotations] = useState<AnnotationView[]>([]);
  const [media, setMedia] = useState<MediaView[]>([]);
  const [exercises, setExercises] = useState<ExerciseView[]>([]);
  const [tactics, setTactics] = useState<TacticSummary[]>([]);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!content) return;
    const e = content !== 'new' ? content : null;
    setKind(e?.kind ?? 'TEXT');
    setTitle(e?.title ?? '');
    setBody(e?.body ?? { markdown: '' });
    setError(null);
  }, [content]);

  useEffect(() => {
    if (!content) return;
    if (kind === 'VIDEO') void videoApi.list(teamId).then(setVideos).catch(() => undefined);
    if (kind === 'AUDIO' || kind === 'IMAGE') void videoApi.media(teamId, kind).then(setMedia).catch(() => undefined);
    if (kind === 'EXERCISE') void trainingApi.exercises(teamId).then(setExercises).catch(() => undefined);
    if (kind === 'SCHEMA') void tacticsApi.list(teamId).then(setTactics).catch(() => undefined);
  }, [kind, teamId, content]);

  useEffect(() => {
    if (kind === 'VIDEO' && body.mediaId) void videoApi.annotations(body.mediaId).then(setAnnotations).catch(() => setAnnotations([]));
  }, [kind, body.mediaId]);

  const changeKind = (k: ContentKind) => {
    setKind(k);
    setBody(k === 'TEXT' ? { markdown: '' } : k === 'QUIZ' ? { questions: [{ prompt: '', choices: ['', ''], answer: 0 }] } : {});
  };

  const questions = body.questions ?? [];
  const setQuestion = (i: number, q: QuizQuestion) => setBody({ ...body, questions: questions.map((x, j) => (j === i ? q : x)) });

  const upload = async (f: File) => {
    if (kind !== 'AUDIO' && kind !== 'IMAGE') return;
    setUploading(true);
    try {
      const m = await videoApi.uploadMedia(teamId, kind, f, f.type, { title: f.name.replace(/\.[^.]+$/, ''), fileName: f.name });
      setMedia((l) => [m, ...l]);
      setBody({ ...body, mediaId: m.id });
      if (!title) setTitle(m.title);
    } catch (e) {
      setError(describeError(e));
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const input = { kind, title: title.trim(), body };
      onSaved(existing ? await learningApi.updateContent(existing.id, input) : await learningApi.createContent(teamId, input));
    } catch (e) {
      setError(describeError(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={content !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogTitle>{existing ? `Modifier « ${existing.title} »` : 'Nouveau contenu'}</DialogTitle>
        <DialogDescription>
          {existing ? `Version ${existing.currentVersion}. Modifier le contenu crée la version ${existing.currentVersion + 1} ; les parcours épinglés gardent la leur.`
            : 'Un contenu est réutilisable dans plusieurs parcours.'}
        </DialogDescription>
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
            <div className="grid gap-1.5">
              <Label htmlFor="ct-kind">Nature</Label>
              <select id="ct-kind" className={select} value={kind} disabled={!!existing} onChange={(e) => changeKind(e.target.value as ContentKind)}>
                {(Object.keys(KIND_LABELS) as ContentKind[]).map((k) => <option key={k} value={k}>{KIND_LABELS[k]}</option>)}
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ct-title">Titre</Label>
              <Input id="ct-title" required maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
          </div>

          {kind === 'TEXT' && (
            <div className="grid gap-1.5">
              <Label htmlFor="ct-md">Texte</Label>
              <textarea id="ct-md" className={`${textarea} min-h-56 font-mono`} value={body.markdown ?? ''} onChange={(e) => setBody({ markdown: e.target.value })} />
              <p className="text-xs text-muted-foreground"># Titre, ## Sous-titre, - liste, 1. liste numérotée, **gras**, *italique*, &gt; encadré.</p>
            </div>
          )}

          {kind === 'VIDEO' && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="ct-video">Vidéo de l'équipe</Label>
                <select id="ct-video" className={select} required value={body.mediaId ?? ''} onChange={(e) => setBody({ mediaId: e.target.value })}>
                  <option value="" disabled>Choisir…</option>
                  {videos.map((v) => <option key={v.id} value={v.id}>{v.title}</option>)}
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="ct-ann">Annotation affichée</Label>
                <select id="ct-ann" className={select} value={body.annotationId ?? ''} disabled={!body.mediaId}
                  onChange={(e) => setBody({ mediaId: body.mediaId!, ...(e.target.value ? { annotationId: e.target.value } : {}) })}>
                  <option value="">Vidéo seule</option>
                  {annotations.map((a) => <option key={a.id} value={a.id}>{a.title}{a.commentaryMediaId ? ' · commentée' : ''}{a.captions.length ? ' · sous-titrée' : ''}</option>)}
                </select>
              </div>
              <p className="text-xs text-muted-foreground sm:col-span-2">Points, courbes, commentaire audio et sous-titres de l'annotation sont joués avec la vidéo.</p>
            </div>
          )}

          {(kind === 'AUDIO' || kind === 'IMAGE') && (
            <div className="grid gap-3">
              <div className="flex gap-2">
                <select aria-label={kind === 'AUDIO' ? 'Son' : 'Image'} className={select} required value={body.mediaId ?? ''} onChange={(e) => setBody({ ...body, mediaId: e.target.value })}>
                  <option value="" disabled>Choisir…</option>
                  {media.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
                </select>
                <Button type="button" variant="outline" disabled={uploading} onClick={() => fileRef.current?.click()}>
                  {uploading ? <Loader2 className="animate-spin" /> : <Upload />}Importer
                </Button>
                <input ref={fileRef} type="file" className="hidden" aria-label="Fichier" accept={kind === 'AUDIO' ? 'audio/*' : 'image/png,image/jpeg,image/webp'}
                  onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(f); }} />
              </div>
              {kind === 'AUDIO' ? (
                <div className="grid gap-1.5">
                  <Label htmlFor="ct-tr">Transcription (accessibilité)</Label>
                  <textarea id="ct-tr" className={textarea} maxLength={5000} value={body.transcript ?? ''} onChange={(e) => setBody({ ...body, transcript: e.target.value })} />
                </div>
              ) : (
                <div className="grid gap-1.5">
                  <Label htmlFor="ct-cap">Légende</Label>
                  <Input id="ct-cap" maxLength={500} value={body.caption ?? ''} onChange={(e) => setBody({ ...body, caption: e.target.value })} />
                </div>
              )}
            </div>
          )}

          {kind === 'EXERCISE' && (
            <div className="grid gap-1.5">
              <Label htmlFor="ct-ex">Exercice de la bibliothèque</Label>
              <select id="ct-ex" className={select} required value={body.exerciseId ?? ''} onChange={(e) => setBody({ exerciseId: e.target.value })}>
                <option value="" disabled>Choisir…</option>
                {exercises.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.durationMin} min)</option>)}
              </select>
            </div>
          )}

          {kind === 'SCHEMA' && (
            <div className="grid gap-1.5">
              <Label htmlFor="ct-tac">Système du tableau tactique</Label>
              <select id="ct-tac" className={select} required value={body.tacticSystemId ?? ''} onChange={(e) => setBody({ tacticSystemId: e.target.value })}>
                <option value="" disabled>Choisir…</option>
                {tactics.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.stepCount} étape{t.stepCount > 1 ? 's' : ''}</option>)}
              </select>
            </div>
          )}

          {kind === 'QUIZ' && (
            <div className="grid gap-3">
              {questions.map((q, i) => (
                <fieldset key={i} className="grid gap-2 rounded-lg border p-3">
                  <legend className="px-1 text-sm font-medium">Question {i + 1}</legend>
                  <div className="flex gap-2">
                    <Input aria-label={`Énoncé de la question ${i + 1}`} required maxLength={500} value={q.prompt} onChange={(e) => setQuestion(i, { ...q, prompt: e.target.value })} />
                    <Button type="button" size="icon" variant="ghost" className="text-destructive" aria-label={`Supprimer la question ${i + 1}`} disabled={questions.length === 1}
                      onClick={() => setBody({ ...body, questions: questions.filter((_, j) => j !== i) })}><Trash2 /></Button>
                  </div>
                  {q.choices.map((c, j) => (
                    <div key={j} className="flex items-center gap-2">
                      <input type="radio" name={`good-${i}`} aria-label={`Bonne réponse : proposition ${j + 1}`} checked={q.answer === j} onChange={() => setQuestion(i, { ...q, answer: j })} />
                      <Input aria-label={`Proposition ${j + 1}`} required maxLength={200} value={c} onChange={(e) => setQuestion(i, { ...q, choices: q.choices.map((x, k) => (k === j ? e.target.value : x)) })} />
                      <Button type="button" size="icon" variant="ghost" aria-label={`Retirer la proposition ${j + 1}`} disabled={q.choices.length <= 2}
                        onClick={() => setQuestion(i, { ...q, choices: q.choices.filter((_, k) => k !== j), answer: q.answer === j ? 0 : (q.answer ?? 0) > j ? (q.answer ?? 0) - 1 : q.answer })}><Trash2 /></Button>
                    </div>
                  ))}
                  <div className="flex flex-wrap items-center gap-2">
                    <Button type="button" size="sm" variant="ghost" disabled={q.choices.length >= 6} onClick={() => setQuestion(i, { ...q, choices: [...q.choices, ''] })}><Plus />Proposition</Button>
                    <Input aria-label={`Explication de la question ${i + 1}`} placeholder="Explication montrée après la réponse" maxLength={500} className="flex-1"
                      value={q.explanation ?? ''} onChange={(e) => setQuestion(i, { ...q, explanation: e.target.value || undefined })} />
                  </div>
                </fieldset>
              ))}
              <Button type="button" variant="outline" size="sm" className="justify-self-start" disabled={questions.length >= 30}
                onClick={() => setBody({ ...body, questions: [...questions, { prompt: '', choices: ['', ''], answer: 0 }] })}><Plus />Ajouter une question</Button>
              <p className="text-xs text-muted-foreground">Cochez la bonne réponse. Elle n'est jamais envoyée aux joueurs ; il faut 70 % de bonnes réponses pour valider.</p>
            </div>
          )}

          {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>Annuler</Button>
            <Button type="submit" disabled={saving}>{saving && <Loader2 className="animate-spin" />}Enregistrer</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
