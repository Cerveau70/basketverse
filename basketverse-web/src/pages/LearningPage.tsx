/**
 * Parcours d'auto-entraînement (F-GEN-03, 06, 07). Encadrement : parcours, bibliothèque de contenus versionnés,
 * suivi. Joueur : « Mes parcours » avec sa progression.
 */
import { BookOpen, CheckCircle2, Eye, FileText, GraduationCap, Image as ImageIcon, ListChecks, Loader2, Music, Pencil, Plus, Presentation, Trash2, Video, Dumbbell } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { describeError } from '@/api/client';
import { useCurrentTeam } from '@/auth/session';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ContentDialog } from './learning/ContentDialog';
import { JourneyArc } from './learning/JourneyArc';
import { STAGE } from './learning/stages';
import { KIND_LABELS, learningApi, type ContentKind, type ContentSummary, type ContentView, type PathSummary } from './learning/learningApi';

export const KIND_ICONS: Record<ContentKind, typeof FileText> = {
  TEXT: FileText, VIDEO: Video, AUDIO: Music, IMAGE: ImageIcon, QUIZ: ListChecks, EXERCISE: Dumbbell, SCHEMA: Presentation,
};

function PathCards({ paths, staff }: { paths: PathSummary[]; staff: boolean }) {
  if (paths.length === 0) {
    return <Card className="grid place-items-center gap-2 p-10 text-center text-sm text-muted-foreground"><GraduationCap className="size-8" />
      {staff ? 'Aucun parcours : composez-en un à partir de vos contenus.' : 'Aucun parcours publié pour le moment.'}</Card>;
  }
  return (
    <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
      {paths.map((p) => {
        const pct = p.stepsDone !== null && p.stepCount ? Math.round((p.stepsDone / p.stepCount) * 100) : null;
        return (
          <Card key={p.id} className="group relative flex flex-col overflow-hidden transition-all duration-200 hover:-translate-y-1 hover:shadow-xl motion-reduce:hover:translate-y-0">
            <div className="relative bg-gradient-to-br from-[#071226] to-nba-blue pt-10">
              <JourneyArc total={p.stepCount} done={p.stepsDone} />
              <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1 bg-gradient-to-r from-nba-blue via-white to-nba-red" />
              <div className="absolute left-3 top-3 flex gap-2">
                {staff && <span className={`rounded px-2 py-1 text-xs font-bold uppercase tracking-wide text-white ${p.published ? 'bg-nba-blue' : 'bg-[#071226]'}`}>{p.published ? 'Publié' : 'Brouillon'}</span>}
                {pct === 100 && <span className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2 py-1 text-xs font-bold uppercase text-white"><CheckCircle2 className="size-3" />Terminé</span>}
              </div>
            </div>
            <div className="flex flex-1 flex-col gap-3 p-5 text-sm">
              <h2 className="text-xl font-black uppercase leading-tight tracking-tight">{p.title}</h2>
              {p.description && <p className="text-muted-foreground">{p.description}</p>}
              {p.objective && <p className="flex gap-2 border-l-4 border-nba-red pl-3 font-medium">{p.objective}</p>}
              {pct !== null && (
                <div className="grid gap-1">
                  <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={`Progression de ${p.title}`} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                    <div className="h-2 rounded-full bg-nba-red transition-[width] duration-700" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="text-xs text-muted-foreground">{p.stepsDone} étape{(p.stepsDone ?? 0) > 1 ? 's' : ''} sur {p.stepCount}</span>
                </div>
              )}
              <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
                <Button asChild size="sm"><Link to={`/parcours/${p.id}`}>{staff ? <><Eye />Aperçu</> : <><BookOpen />{p.stepsDone ? 'Continuer' : 'Commencer'}</>}</Link></Button>
                {staff && <Button asChild size="sm" variant="outline"><Link to={`/parcours/${p.id}/editer`}><Pencil />Modifier et suivi</Link></Button>}
                <span className="ml-auto text-xs text-muted-foreground">{p.stepCount} étape{p.stepCount > 1 ? 's' : ''}{staff ? ` · ${p.playersStarted} joueur${p.playersStarted > 1 ? 's' : ''} en cours` : ''}</span>
              </div>
            </div>
          </Card>
        );
      })}
    </div>
  );
}

function ContentLibrary({ teamId }: { teamId: string }) {
  const [list, setList] = useState<ContentSummary[] | null>(null);
  const [dialog, setDialog] = useState<ContentView | 'new' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(() => {
    learningApi.contents(teamId).then(setList).catch((e) => setError(describeError(e)));
  }, [teamId]);
  useEffect(reload, [reload]);

  return (
    <div className="grid gap-3">
      <div className="flex items-center gap-2">
        <p className="text-sm text-muted-foreground">Textes, vidéos annotées, sons, images, quiz, exercices et schémas : réutilisables d'un parcours à l'autre et versionnés.</p>
        <Button size="sm" className="ml-auto" onClick={() => setDialog('new')}><Plus />Nouveau contenu</Button>
      </div>
      {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
      {!list ? <Loader2 className="animate-spin text-muted-foreground" /> : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((c) => {
            const Icon = KIND_ICONS[c.kind];
            return (
              <li key={c.id} className="flex items-stretch overflow-hidden rounded-xl border bg-card text-sm shadow-sm transition-shadow hover:shadow-md">
                <span aria-hidden="true" className="grid w-16 shrink-0 place-items-center text-white" style={{ background: STAGE[c.kind].color }}><Icon className="size-6" /></span>
                <div className="min-w-0 flex-1 p-3">
                  <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{STAGE[c.kind].verb} · {KIND_LABELS[c.kind]}</p>
                  <p className="font-bold leading-tight">{c.title}</p>
                  <div className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
                    <span className="tabular-nums">Version {c.currentVersion}</span>{c.used && <Badge variant="secondary" className="ml-1">Utilisé</Badge>}
                    <Button size="icon" variant="ghost" className="ml-auto size-8" aria-label={`Modifier ${c.title}`} onClick={() => void learningApi.content(c.id).then(setDialog).catch((e) => setError(describeError(e)))}><Pencil /></Button>
                    <Button size="icon" variant="ghost" className="size-8 text-destructive" aria-label={`Supprimer ${c.title}`} disabled={c.used}
                      onClick={() => void learningApi.removeContent(c.id).then(reload).catch((e) => setError(describeError(e)))}><Trash2 /></Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <ContentDialog teamId={teamId} content={dialog} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); reload(); }} />
    </div>
  );
}

export function LearningPage() {
  const { team, can } = useCurrentTeam();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [paths, setPaths] = useState<PathSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const staff = can('ROSTER_READ');
  const canWrite = can('SESSIONS_WRITE');

  useEffect(() => {
    if (!team) return;
    learningApi.paths(team.id).then(setPaths).catch((e) => setError(describeError(e)));
  }, [team]);

  if (!team) return null;
  const header = (
    <PageHeader title={staff ? 'Parcours d\'auto-entraînement' : 'Mes parcours'}
      description={staff ? 'Composez des parcours multimédia (texte, vidéo, son, quiz, exercice, schéma) et suivez la progression des joueurs.'
        : 'Avancez à votre rythme : chaque étape terminée et chaque quiz réussi sont enregistrés.'}
      actions={canWrite ? <Button onClick={() => navigate('/parcours/nouveau/editer')}><Plus />Nouveau parcours</Button> : undefined} />
  );
  const list = error ? <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>
    : !paths ? <Loader2 className="animate-spin text-muted-foreground" /> : <PathCards paths={paths} staff={staff} />;

  if (!canWrite) return <>{header}{list}</>;
  return (
    <>
      {header}
      <Tabs value={params.get('onglet') ?? 'parcours'} onValueChange={(v) => setParams({ onglet: v })}>
        <TabsList>
          <TabsTrigger value="parcours">Parcours</TabsTrigger>
          <TabsTrigger value="contenus">Contenus</TabsTrigger>
        </TabsList>
        <TabsContent value="parcours" className="mt-4">{list}</TabsContent>
        <TabsContent value="contenus" className="mt-4"><ContentLibrary teamId={team.id} /></TabsContent>
      </Tabs>
    </>
  );
}
