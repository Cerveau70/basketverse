/** Éditeur de parcours (F-GEN-03) et suivi de la progression des joueurs (F-GEN-07). */
import { ArrowDown, ArrowLeft, ArrowUp, CheckCircle2, Eye, Loader2, Plus, Save, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiError, describeError } from '@/api/client';
import { useCurrentTeam } from '@/auth/session';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { KIND_ICONS } from '../LearningPage';
import { ContentDialog } from './ContentDialog';
import { formatDuration, KIND_LABELS, learningApi, type ContentSummary, type PlayerProgress, type StepInput } from './learningApi';

const select = 'h-9 rounded-md border border-input bg-background px-2 text-sm';
const textarea = 'min-h-16 w-full rounded-md border border-input bg-background px-3 py-2 text-sm';

interface DraftStep extends StepInput { key: string }

export function PathEditorPage() {
  const { pathId = 'nouveau' } = useParams();
  const isNew = pathId === 'nouveau';
  const navigate = useNavigate();
  const { team } = useCurrentTeam();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [objective, setObjective] = useState('');
  const [published, setPublished] = useState(false);
  const [version, setVersion] = useState<number | undefined>(undefined);
  const [steps, setSteps] = useState<DraftStep[]>([]);
  const [contents, setContents] = useState<ContentSummary[]>([]);
  const [progress, setProgress] = useState<PlayerProgress[]>([]);
  const [adding, setAdding] = useState('');
  const [dialog, setDialog] = useState<'new' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(!isNew);

  useEffect(() => {
    if (!team) return;
    void learningApi.contents(team.id).then(setContents).catch(() => undefined);
  }, [team]);

  useEffect(() => {
    if (isNew) return;
    setLoading(true);
    Promise.all([learningApi.path(pathId), learningApi.progress(pathId)]).then(([p, prog]) => {
      setTitle(p.title);
      setDescription(p.description ?? '');
      setObjective(p.objective ?? '');
      setPublished(p.published);
      setVersion(p.version);
      setSteps(p.steps.map((s) => ({ key: s.id, stepId: s.id, contentId: s.contentId, pinnedVersion: s.pinnedVersion, title: s.title, minSeconds: s.minSeconds })));
      setProgress(prog);
    }).catch((e) => setError(describeError(e))).finally(() => setLoading(false));
  }, [pathId, isNew]);

  const byId = useMemo(() => new Map(contents.map((c) => [c.id, c])), [contents]);
  const move = (i: number, d: number) => setSteps((l) => {
    const j = i + d;
    if (j < 0 || j >= l.length) return l;
    const copy = [...l];
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
    return copy;
  });
  const patch = (i: number, p: Partial<DraftStep>) => setSteps((l) => l.map((s, k) => (k === i ? { ...s, ...p } : s)));
  const add = (contentId: string) => {
    const c = byId.get(contentId);
    if (!c) return;
    setSteps((l) => [...l, { key: `n${Date.now()}`, contentId, minSeconds: c.kind === 'QUIZ' ? 0 : 20 }]);
    setAdding('');
  };

  const save = async () => {
    if (!team) return;
    setSaving(true);
    setError(null);
    try {
      const input = {
        title: title.trim(), description, objective, published, version,
        steps: steps.map((s) => ({ stepId: s.stepId, contentId: s.contentId, pinnedVersion: s.pinnedVersion ?? null, title: s.title || null, minSeconds: s.minSeconds ?? 0 })),
      };
      const v = isNew ? await learningApi.createPath(team.id, input) : await learningApi.updatePath(pathId, input);
      setVersion(v.version);
      setSteps(v.steps.map((s) => ({ key: s.id, stepId: s.id, contentId: s.contentId, pinnedVersion: s.pinnedVersion, title: s.title, minSeconds: s.minSeconds })));
      setInfo('Parcours enregistré.');
      if (isNew) navigate(`/parcours/${v.id}/editer`, { replace: true });
    } catch (e) {
      setError(e instanceof ApiError && e.code === 'STALE_VERSION' ? 'Ce parcours a été modifié ailleurs. Rechargez la page.' : describeError(e));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Card className="grid h-64 place-items-center"><Loader2 className="animate-spin text-muted-foreground" aria-label="Chargement" /></Card>;

  return (
    <>
      <PageHeader title={isNew ? 'Nouveau parcours' : title || 'Parcours'}
        description="Composez les étapes dans l'ordre où le joueur les suivra."
        actions={<>
          <Button asChild variant="ghost" size="sm"><Link to="/parcours"><ArrowLeft />Parcours</Link></Button>
          {!isNew && <Button asChild variant="outline" size="sm"><Link to={`/parcours/${pathId}`}><Eye />Aperçu</Link></Button>}
          <Button size="sm" disabled={saving || !title.trim()} onClick={() => void save()}>{saving ? <Loader2 className="animate-spin" /> : <Save />}Enregistrer</Button>
        </>} />
      {(error || info) && <p role={error ? 'alert' : 'status'} className={error ? 'mb-3 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive' : 'mb-3 rounded-md bg-muted px-3 py-2 text-sm'}>{error ?? info}</p>}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="grid content-start gap-4">
          <Card>
            <CardContent className="grid gap-3 p-4">
              <div className="grid gap-1.5"><Label htmlFor="p-title">Titre</Label><Input id="p-title" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} /></div>
              <div className="grid gap-1.5"><Label htmlFor="p-desc">Description</Label><textarea id="p-desc" className={textarea} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} /></div>
              <div className="grid gap-1.5"><Label htmlFor="p-obj">Objectif pédagogique</Label><Input id="p-obj" maxLength={1000} value={objective} onChange={(e) => setObjective(e.target.value)} /></div>
              <label className="flex items-center gap-2 text-sm"><Switch checked={published} onCheckedChange={setPublished} aria-label="Publié" />Publié : visible par les joueurs</label>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base">Étapes ({steps.length})</CardTitle></CardHeader>
            <CardContent className="grid gap-2">
              {steps.length === 0 && <p className="text-sm text-muted-foreground">Ajoutez des contenus ci-dessous.</p>}
              <ol className="grid gap-2">
                {steps.map((s, i) => {
                  const c = byId.get(s.contentId);
                  const Icon = c ? KIND_ICONS[c.kind] : CheckCircle2;
                  return (
                    <li key={s.key} className="grid gap-2 rounded-lg border p-3">
                      <div className="flex items-center gap-2 text-sm">
                        <span className="grid size-6 place-items-center rounded-full bg-primary/15 text-xs font-bold text-primary">{i + 1}</span>
                        <Icon className="size-4 text-primary" aria-hidden="true" />
                        <span className="min-w-0 flex-1 truncate font-medium">{c?.title ?? 'Contenu'}</span>
                        {c && <Badge variant="outline">{KIND_LABELS[c.kind]}</Badge>}
                        <Button size="icon" variant="ghost" aria-label="Monter" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp /></Button>
                        <Button size="icon" variant="ghost" aria-label="Descendre" disabled={i === steps.length - 1} onClick={() => move(i, 1)}><ArrowDown /></Button>
                        <Button size="icon" variant="ghost" className="text-destructive" aria-label={`Retirer l'étape ${i + 1}`} onClick={() => setSteps((l) => l.filter((_, k) => k !== i))}><Trash2 /></Button>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-[1fr_9rem_9rem]">
                        <Input aria-label={`Titre de l'étape ${i + 1}`} placeholder={c?.title ?? 'Titre affiché'} maxLength={120} value={s.title ?? ''} onChange={(e) => patch(i, { title: e.target.value })} />
                        <select aria-label={`Version de l'étape ${i + 1}`} className={select} value={s.pinnedVersion ?? ''} onChange={(e) => patch(i, { pinnedVersion: e.target.value ? Number(e.target.value) : null })}>
                          <option value="">Dernière (v{c?.currentVersion ?? '?'})</option>
                          {Array.from({ length: c?.currentVersion ?? 0 }, (_, k) => k + 1).map((v) => <option key={v} value={v}>Figée en v{v}</option>)}
                        </select>
                        <label className="flex items-center gap-1 text-xs text-muted-foreground">
                          <Input aria-label={`Temps minimal de l'étape ${i + 1}`} type="number" min={0} max={7200} className="w-20" disabled={c?.kind === 'QUIZ'}
                            value={s.minSeconds ?? 0} onChange={(e) => patch(i, { minSeconds: Math.max(0, Number(e.target.value) || 0) })} />
                          s min.
                        </label>
                      </div>
                    </li>
                  );
                })}
              </ol>
              <div className="flex flex-wrap gap-2 border-t pt-3">
                <select aria-label="Contenu à ajouter" className={`${select} min-w-0 flex-1`} value={adding} onChange={(e) => add(e.target.value)}>
                  <option value="">Ajouter un contenu existant…</option>
                  {contents.map((c) => <option key={c.id} value={c.id}>{KIND_LABELS[c.kind]} — {c.title}</option>)}
                </select>
                <Button variant="outline" size="sm" onClick={() => setDialog('new')}><Plus />Créer un contenu</Button>
              </div>
            </CardContent>
          </Card>
        </div>

        <Card className="h-fit">
          <CardHeader className="pb-2"><CardTitle className="text-base">Suivi des joueurs</CardTitle></CardHeader>
          <CardContent>
            {isNew || progress.length === 0 ? <p className="text-sm text-muted-foreground">Aucun joueur n'a encore commencé ce parcours.</p> : (
              <table className="w-full text-sm">
                <thead><tr className="text-left text-xs text-muted-foreground"><th className="pb-2 font-medium">Joueur</th><th className="pb-2 font-medium">Étapes</th><th className="pb-2 font-medium">Temps</th><th className="pb-2 font-medium">Quiz</th></tr></thead>
                <tbody className="divide-y">
                  {progress.map((p) => (
                    <tr key={p.playerId}>
                      <td className="py-2">{p.playerName}{p.completed && <CheckCircle2 className="ml-1 inline size-3.5 text-green-600" aria-label="terminé" />}</td>
                      <td className="py-2 tabular-nums">{p.stepsDone}/{p.total}</td>
                      <td className="py-2 tabular-nums">{formatDuration(p.secondsSpent)}</td>
                      <td className="py-2 tabular-nums">{p.quizPercent === null ? '—' : `${p.quizPercent} %`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      </div>

      {team && <ContentDialog teamId={team.id} content={dialog} onClose={() => setDialog(null)}
        onSaved={(c) => { setDialog(null); setContents((l) => [...l, c]); setSteps((l) => l.some((s) => s.contentId === c.id) ? l : [...l, { key: `n${Date.now()}`, contentId: c.id, minSeconds: c.kind === 'QUIZ' ? 0 : 20 }]); }} />}
    </>
  );
}
