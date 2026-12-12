/**
 * Boîte à outils générique (F-GEN-04, F-GEN-05) — administrateur :
 *  1. ajouter un sport par simple profil JSON (aucune modification du code métier) ;
 *  2. assistant de génération : profil + identité + modules + contenus → application dédiée (équipe, parcours) ;
 *  3. export du paquet (configuration, profil, contenus, parcours, médias).
 */
import { Boxes, Check, CheckCircle2, Download, FileJson, Loader2, PackageCheck, Upload, Wand2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { api, apiUpload, describeError } from '@/api/client';
import { useSession } from '@/auth/session';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { learningApi, type PathSummary } from './learning/learningApi';

interface Sport { code: string; version: number; name: string }
interface AppView { id: string; name: string; sportCode: string; sportVersion: number; teamId: string; teamName: string; config: { accentColor: string; modules: string[] }; createdAt: string }
interface GenerateResult { app: AppView; contents: number; paths: number; skipped: string[] }

export const MODULE_LABELS: Record<string, string> = {
  effectif: 'Effectif', tactique: 'Tableau tactique', video: 'Analyse vidéo', entrainements: 'Entraînements', parcours: "Parcours d'auto-entraînement",
  systemes: 'Bibliothèque des systèmes', suivi: 'Suivi des joueurs', rotations: 'Rotations', matchs: 'Matchs',
};
const STEPS = ['Sport et identité', 'Modules', 'Contenus', 'Génération'] as const;
const select = 'flex h-9 w-full rounded-md border border-input bg-background px-2 text-sm';

/** Le paquet est téléchargé avec l'authentification de l'API, puis enregistré par le navigateur. */
async function downloadPackage(app: AppView) {
  const blob = await api<Blob>(`/generated-apps/${app.id}/package`, { headers: { Accept: 'application/zip' } });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${app.name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'application'}.bvapp.zip`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function GeneratorPage() {
  const user = useSession((s) => s.user);
  const teams = useSession((s) => s.teams);
  const refreshTeams = useSession((s) => s.refreshTeams);
  const selectTeam = useSession((s) => s.selectTeam);
  const navigate = useNavigate();

  const [sports, setSports] = useState<Sport[]>([]);
  const [apps, setApps] = useState<AppView[]>([]);
  const [modules, setModules] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Assistant
  const [step, setStep] = useState(0);
  const [form, setForm] = useState({ name: '', sportCode: '', teamName: '', category: '', season: '2026-2027', accentColor: '#0ea5e9' });
  const [chosen, setChosen] = useState<string[]>([]);
  const [sourceTeamId, setSourceTeamId] = useState('');
  const [sourcePaths, setSourcePaths] = useState<PathSummary[]>([]);
  const [pathIds, setPathIds] = useState<string[]>([]);
  const [starter, setStarter] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<GenerateResult | null>(null);

  const reload = useCallback(() => {
    void api<Sport[]>('/sports').then(setSports).catch((e) => setError(describeError(e)));
    void api<AppView[]>('/generated-apps').then(setApps).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!user?.admin) return;
    reload();
    void api<{ modules: string[] }>('/generator/options').then((o) => { setModules(o.modules); setChosen(o.modules); }).catch(() => undefined);
  }, [user, reload]);

  useEffect(() => {
    if (!sourceTeamId) { setSourcePaths([]); setPathIds([]); return; }
    void learningApi.paths(sourceTeamId).then((l) => setSourcePaths(l.filter((p) => p.published))).catch(() => setSourcePaths([]));
    setPathIds([]);
  }, [sourceTeamId]);

  if (!user?.admin) {
    return <><PageHeader title="Générateur d'applications" /><p className="text-sm text-muted-foreground">Réservé à l'administrateur (configuration des sports, §4).</p></>;
  }

  const importSport = async (f: File) => {
    setImporting(true);
    setError(null);
    try {
      const s = await apiUpload<Sport>('/sports', f, 'application/json', () => undefined);
      setInfo(`Sport « ${s.name} » (v${s.version}) ajouté : il est disponible dans l'assistant, sans modification du code.`);
      setForm((x) => ({ ...x, sportCode: s.code }));
      reload();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setImporting(false);
    }
  };

  const generate = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api<GenerateResult>('/generated-apps', {
        method: 'POST',
        body: JSON.stringify({ ...form, modules: chosen, sourceTeamId: sourceTeamId || null, pathIds, starterPath: starter }),
      });
      setResult(r);
      setStep(3);
      reload();
      await refreshTeams();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  };

  const canNext = step === 0 ? !!(form.name.trim() && form.sportCode && form.teamName.trim()) : step === 1 ? chosen.length > 0 : pathIds.length > 0 || starter;
  const sport = sports.find((s) => s.code === form.sportCode);

  return (
    <>
      <PageHeader title="Générateur d'applications"
        description="Boîte à outils tous sports : un profil de sport et un jeu de contenus produisent une application dédiée." />
      {(error || info) && <p role={error ? 'alert' : 'status'} className={error ? 'mb-4 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive' : 'mb-4 rounded-md bg-muted px-3 py-2 text-sm'}>{error ?? info}</p>}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base"><Wand2 className="size-4 text-primary" />Assistant de génération</CardTitle>
            <ol className="mt-2 grid grid-cols-4 gap-2" aria-label="Étapes de l'assistant">
              {STEPS.map((s, i) => (
                <li key={s} aria-current={i === step ? 'step' : undefined}
                  className={cn('flex items-center gap-2 rounded-md border px-2 py-1.5 text-xs', i === step ? 'border-primary bg-primary/10 font-medium text-primary' : i < step ? 'text-foreground' : 'text-muted-foreground')}>
                  <span className={cn('grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-bold', i < step ? 'bg-primary text-primary-foreground' : 'bg-muted')}>{i < step ? <Check className="size-3" /> : i + 1}</span>
                  <span className="truncate">{s}</span>
                </li>
              ))}
            </ol>
          </CardHeader>
          <CardContent className="grid gap-4">
            {step === 0 && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="grid gap-1.5 sm:col-span-2">
                  <Label htmlFor="g-name">Nom de l'application</Label>
                  <Input id="g-name" maxLength={80} placeholder="Ex. Aérocrosse Académie" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="g-sport">Profil de sport</Label>
                  <select id="g-sport" className={select} value={form.sportCode} onChange={(e) => setForm({ ...form, sportCode: e.target.value })}>
                    <option value="" disabled>Choisir…</option>
                    {sports.map((s) => <option key={s.code} value={s.code}>{s.name} (v{s.version})</option>)}
                  </select>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="g-color">Couleur d'accent</Label>
                  <div className="flex gap-2">
                    <input id="g-color" type="color" className="h-9 w-12 rounded-md border" value={form.accentColor} onChange={(e) => setForm({ ...form, accentColor: e.target.value })} />
                    <Input aria-label="Code couleur" value={form.accentColor} maxLength={7} onChange={(e) => setForm({ ...form, accentColor: e.target.value })} />
                  </div>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="g-team">Première équipe</Label>
                  <Input id="g-team" maxLength={120} value={form.teamName} onChange={(e) => setForm({ ...form, teamName: e.target.value })} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="grid gap-1.5"><Label htmlFor="g-cat">Catégorie</Label><Input id="g-cat" maxLength={60} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></div>
                  <div className="grid gap-1.5"><Label htmlFor="g-season">Saison</Label><Input id="g-season" maxLength={20} value={form.season} onChange={(e) => setForm({ ...form, season: e.target.value })} /></div>
                </div>
              </div>
            )}

            {step === 1 && (
              <div className="grid gap-2 sm:grid-cols-2">
                {modules.map((m) => (
                  <label key={m} className={cn('flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm', chosen.includes(m) && 'border-primary bg-primary/10')}>
                    <input type="checkbox" checked={chosen.includes(m)} onChange={(e) => setChosen((l) => (e.target.checked ? [...l, m] : l.filter((x) => x !== m)))} />
                    {MODULE_LABELS[m] ?? m}
                  </label>
                ))}
                <p className="text-xs text-muted-foreground sm:col-span-2">Les modules non retenus sont masqués dans l'application générée.</p>
              </div>
            )}

            {step === 2 && (
              <div className="grid gap-3">
                <label className={cn('flex cursor-pointer items-start gap-2 rounded-md border px-3 py-2 text-sm', starter && 'border-primary bg-primary/10')}>
                  <input type="checkbox" className="mt-1" checked={starter} onChange={(e) => setStarter(e.target.checked)} />
                  <span><span className="font-medium">Parcours de découverte du {sport?.name.toLowerCase() ?? 'sport'}</span><br />
                    <span className="text-muted-foreground">Texte et quiz construits uniquement à partir du profil (postes, compétences, terrain, format des rencontres).</span></span>
                </label>
                <div className="grid gap-1.5">
                  <Label htmlFor="g-source">Copier des parcours d'une équipe existante</Label>
                  <select id="g-source" className={select} value={sourceTeamId} onChange={(e) => setSourceTeamId(e.target.value)}>
                    <option value="">Aucune</option>
                    {teams.filter((t) => !t.app).map((t) => <option key={t.id} value={t.id}>{t.name} · {t.sport.name}</option>)}
                  </select>
                </div>
                {sourcePaths.map((p) => (
                  <label key={p.id} className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
                    <input type="checkbox" checked={pathIds.includes(p.id)} onChange={(e) => setPathIds((l) => (e.target.checked ? [...l, p.id] : l.filter((x) => x !== p.id)))} />
                    <span className="flex-1">{p.title}</span><Badge variant="secondary">{p.stepCount} étapes</Badge>
                  </label>
                ))}
                {sourcePaths.length > 0 && <p className="text-xs text-muted-foreground">Textes, quiz, vidéos, sons et images sont copiés avec leurs médias. Les exercices et schémas, propres au terrain du sport d'origine, ne sont pas transposés.</p>}
              </div>
            )}

            {step === 3 && result && (
              <div className="grid gap-3 text-sm">
                <p className="flex items-center gap-2 text-base font-semibold"><CheckCircle2 className="size-5 text-green-600" />« {result.app.name} » est prête</p>
                <ul className="grid gap-1 text-muted-foreground">
                  <li>Sport : {sports.find((s) => s.code === result.app.sportCode)?.name ?? result.app.sportCode} v{result.app.sportVersion}</li>
                  <li>Équipe créée : {result.app.teamName}</li>
                  <li>{result.paths} parcours, {result.contents} contenus</li>
                  <li>Modules : {result.app.config.modules.map((m) => MODULE_LABELS[m] ?? m).join(', ')}</li>
                </ul>
                {result.skipped.length > 0 && <p className="text-xs text-muted-foreground">Non transposés : {result.skipped.join(' ; ')}</p>}
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => { selectTeam(result.app.teamId); navigate('/parcours'); }}><Boxes />Ouvrir l'application</Button>
                  <Button variant="outline" onClick={() => void downloadPackage(result.app).catch((e) => setError(describeError(e)))}><Download />Télécharger le paquet</Button>
                  <Button variant="ghost" onClick={() => { setResult(null); setStep(0); setForm({ ...form, name: '', teamName: '' }); }}>Nouvelle application</Button>
                </div>
              </div>
            )}

            {step < 3 && (
              <div className="flex justify-between border-t pt-4">
                <Button variant="outline" disabled={step === 0} onClick={() => setStep(step - 1)}>Précédent</Button>
                {step < 2
                  ? <Button disabled={!canNext} onClick={() => setStep(step + 1)}>Suivant</Button>
                  : <Button disabled={!canNext || busy} onClick={() => void generate()}>{busy ? <Loader2 className="animate-spin" /> : <Wand2 />}Générer l'application</Button>}
              </div>
            )}
          </CardContent>
        </Card>

        <div className="grid content-start gap-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base"><FileJson className="size-4 text-primary" />Sports disponibles</CardTitle>
              <CardDescription>Un sport = un profil JSON versionné (postes, compétences, terrain, vocabulaire, matériel, phases de séance).</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-2">
              <ul className="grid gap-1 text-sm">
                {sports.map((s) => <li key={s.code} className="flex items-center justify-between rounded-md border px-3 py-1.5"><span>{s.name}</span><Badge variant="outline">v{s.version}</Badge></li>)}
              </ul>
              <Button variant="outline" size="sm" disabled={importing} onClick={() => fileRef.current?.click()}>
                {importing ? <Loader2 className="animate-spin" /> : <Upload />}Ajouter un sport (profil JSON)
              </Button>
              <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" aria-label="Fichier du profil de sport"
                onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importSport(f); }} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><PackageCheck className="size-4 text-primary" />Applications générées</CardTitle></CardHeader>
            <CardContent>
              {apps.length === 0 ? <p className="text-sm text-muted-foreground">Aucune pour le moment.</p> : (
                <ul className="grid gap-2 text-sm">
                  {apps.map((a) => (
                    <li key={a.id} className="flex items-center gap-2 rounded-md border px-3 py-2">
                      <span className="size-3 shrink-0 rounded-full" style={{ background: a.config.accentColor }} />
                      <span className="min-w-0 flex-1"><span className="block truncate font-medium">{a.name}</span><span className="text-xs text-muted-foreground">{a.sportCode} · {a.teamName}</span></span>
                      <Button size="icon" variant="ghost" aria-label={`Télécharger le paquet de ${a.name}`} onClick={() => void downloadPackage(a).catch((e) => setError(describeError(e)))}><Download /></Button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
