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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ContentDialog } from './learning/ContentDialog';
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
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {paths.map((p) => {
        const pct = p.stepsDone !== null && p.stepCount ? Math.round((p.stepsDone / p.stepCount) * 100) : null;
        return (
          <Card key={p.id} className="flex flex-col">
            <CardHeader>
              <div className="flex items-start justify-between gap-2">
                <CardTitle className="text-base">{p.title}</CardTitle>
                {staff && (p.published ? <Badge>Publié</Badge> : <Badge variant="outline">Brouillon</Badge>)}
                {pct === 100 && <Badge variant="success"><CheckCircle2 className="size-3" />Terminé</Badge>}
              </div>
              {p.description && <CardDescription>{p.description}</CardDescription>}
            </CardHeader>
            <CardContent className="mt-auto grid gap-3 text-sm">
              {p.objective && <p className="text-muted-foreground"><span className="font-medium text-foreground">Objectif : </span>{p.objective}</p>}
              {pct !== null && (
                <div className="grid gap-1">
                  <div className="h-2 rounded-full bg-muted" role="progressbar" aria-label={`Progression de ${p.title}`} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                    <div className="h-2 rounded-full bg-primary" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="text-xs text-muted-foreground">{p.stepsDone}/{p.stepCount} étapes terminées</span>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">{p.stepCount} étape{p.stepCount > 1 ? 's' : ''}</Badge>
                {staff && <span className="text-xs text-muted-foreground">{p.playersStarted} joueur{p.playersStarted > 1 ? 's' : ''} l'ont commencé</span>}
              </div>
              <div className="flex gap-2">
                <Button asChild size="sm"><Link to={`/parcours/${p.id}`}>{staff ? <><Eye />Aperçu</> : <><BookOpen />{p.stepsDone ? 'Continuer' : 'Commencer'}</>}</Link></Button>
                {staff && <Button asChild size="sm" variant="outline"><Link to={`/parcours/${p.id}/editer`}><Pencil />Modifier et suivi</Link></Button>}
              </div>
            </CardContent>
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
        <Card>
          <ul className="divide-y">
            {list.map((c) => {
              const Icon = KIND_ICONS[c.kind];
              return (
                <li key={c.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                  <Icon className="size-4 shrink-0 text-primary" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate font-medium">{c.title}</span>
                  <Badge variant="outline">{KIND_LABELS[c.kind]}</Badge>
                  <span className="w-12 text-right text-xs tabular-nums text-muted-foreground">v{c.currentVersion}</span>
                  {c.used ? <Badge variant="secondary">Utilisé</Badge> : <span className="w-16" />}
                  <Button size="icon" variant="ghost" aria-label={`Modifier ${c.title}`} onClick={() => void learningApi.content(c.id).then(setDialog).catch((e) => setError(describeError(e)))}><Pencil /></Button>
                  <Button size="icon" variant="ghost" className="text-destructive" aria-label={`Supprimer ${c.title}`} disabled={c.used}
                    onClick={() => void learningApi.removeContent(c.id).then(reload).catch((e) => setError(describeError(e)))}><Trash2 /></Button>
                </li>
              );
            })}
          </ul>
        </Card>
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
