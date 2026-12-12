/**
 * Préparation des rotations d'un match (F-ROT-01 à 05, recette R-04) : contraintes, proposition du moteur
 * (serveur), chronologie modifiable à la main, changements prévus et effectués. Toute modification est
 * réanalysée par le serveur avant d'être enregistrée.
 */
import { AlertTriangle, ArrowDownRight, ArrowUpRight, CheckCircle2, CircleDashed, Loader2, RotateCcw, Save, Sparkles, XCircle } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { describeError } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { ConstraintsPanel } from './ConstraintsPanel';
import { RotationTimeline, type Mode } from './RotationTimeline';
import { SubstitutionDialog } from './SubstitutionDialog';
import type { Analysis, Issue, Lineup, RotationView, Settings } from './rotationApi';
import { actualForSave, normalizeActual, playAsPlanned, rotationApi, slotLabel, substitute } from './rotationApi';
import { radioGroup } from '@/lib/radioGroup';

function IssueList({ title, issues, tone, onPick }: { title: string; issues: Issue[]; tone: 'error' | 'warning'; onPick: (i: Issue) => void }) {
  if (issues.length === 0) return null;
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cn('rounded-md border px-3 py-2 text-sm',
      tone === 'error' ? 'border-destructive/40 bg-destructive/10' : 'border-warning/40 bg-warning/10')}>
      <p className={cn('mb-1 flex items-center gap-1.5 font-semibold', tone === 'error' ? 'text-destructive' : 'text-warning')}>
        {tone === 'error' ? <XCircle className="size-4" /> : <AlertTriangle className="size-4" />}{title}
      </p>
      <ul className="grid gap-0.5">
        {issues.map((i, k) => (
          <li key={k}>
            {i.minutes.length > 0
              ? <button type="button" className="text-left hover:underline" onClick={() => onPick(i)}>{i.message}</button>
              : i.message}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function RotationEditor({ gameId }: { gameId: string }) {
  const [view, setView] = useState<RotationView | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [planned, setPlanned] = useState<Lineup[]>([]);
  const [actual, setActual] = useState<(Lineup | null)[]>([]);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [conflicts, setConflicts] = useState<Issue[]>([]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<'propose' | 'save' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>('planned');
  const [highlight, setHighlight] = useState<Set<number>>(new Set());
  const [cell, setCell] = useState<{ playerId: string; slot: number } | null>(null);
  const [tab, setTab] = useState('timeline');
  const analyzeSeq = useRef(0);

  const apply = useCallback((v: RotationView) => {
    setView(v);
    setSettings(v.settings);
    setPlanned(v.planned);
    setActual(normalizeActual(v.format, v.actual));
    setAnalysis(v.analysis);
    setDirty(false);
  }, []);

  useEffect(() => {
    rotationApi.get(gameId).then((v) => { apply(v); if (v.planned.length === 0) setTab('constraints'); }).catch((e) => setError(describeError(e)));
  }, [gameId, apply]);

  // Réanalyse serveur du brouillon (temps de jeu, contraintes), avec un léger délai pendant la saisie.
  useEffect(() => {
    if (!dirty || !settings || planned.length === 0) return;
    const seq = ++analyzeSeq.current;
    const t = setTimeout(() => {
      rotationApi.analyze(gameId, { settings, planned, actual: actualForSave(actual) })
        .then((a) => { if (seq === analyzeSeq.current) { setAnalysis(a); setError(null); } })
        .catch((e) => { if (seq === analyzeSeq.current) setError(describeError(e)); });
    }, 350);
    return () => clearTimeout(t);
  }, [dirty, settings, planned, actual, gameId]);

  if (!view || !settings) {
    return error
      ? <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>
      : <Card className="grid h-64 place-items-center"><Loader2 className="animate-spin text-muted-foreground" aria-label="Chargement" /></Card>;
  }

  const f = view.format;
  const name = (id: string) => view.players.find((p) => p.id === id)?.label ?? '?';
  const canEdit = view.canEdit;

  const propose = async () => {
    setBusy('propose');
    setError(null);
    setInfo(null);
    try {
      const p = await rotationApi.propose(gameId, settings);
      setConflicts(p.conflicts);
      if (p.planned) {
        setPlanned(p.planned);
        setAnalysis(p.analysis);
        setDirty(true);
        setTab('timeline');
        setMode('planned');
        setInfo('Proposition calculée. Relisez-la, modifiez-la si besoin, puis enregistrez.');
      }
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    setBusy('save');
    setError(null);
    try {
      apply(await rotationApi.save(gameId, { settings, planned, actual: actualForSave(actual) }, view.version));
      setInfo('Rotation enregistrée.');
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(null);
    }
  };

  const changeSettings = (s: Settings) => { setSettings(s); setDirty(true); setInfo(null); };

  const onSubstitute = (out: string, inId: string, from: number, to: number) => {
    if (mode === 'planned') {
      const { next, changed } = substitute(planned, from, to, out, inId);
      setPlanned(next);
      setInfo(changed ? `${name(inId)} remplace ${name(out)} sur ${changed} minute(s).` : 'Aucune minute modifiée.');
    } else {
      // Un changement saisie à la minute m suppose les minutes précédentes jouées : elles reprennent le prévu.
      const base = playAsPlanned(planned, actual, from);
      const { next, changed } = substitute(base, from, to, out, inId);
      setActual(next);
      setInfo(changed ? `Réalisé : ${name(inId)} remplace ${name(out)} sur ${changed} minute(s).` : 'Aucune minute modifiée.');
    }
    setDirty(true);
    setCell(null);
  };

  const played = actual.reduce((n, l, s) => (l ? s + 1 : n), 0);
  const errors = analysis?.violations.filter((v) => v.severity === 'ERROR') ?? [];
  const warnings = analysis?.violations.filter((v) => v.severity === 'WARNING') ?? [];
  const lineupsForDialog = mode === 'planned' ? planned : playAsPlanned(planned, actual, cell?.slot ?? 0) as Lineup[];
  const byPeriod = (analysis?.planned ?? []).reduce<Record<number, Analysis['planned']>>((acc, c) => ((acc[c.period] ??= []).push(c), acc), {});

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {canEdit && (
          <Button onClick={() => void propose()} disabled={busy !== null}>
            {busy === 'propose' ? <Loader2 className="animate-spin" /> : <Sparkles />}Proposer une rotation
          </Button>
        )}
        {canEdit && (
          <Button variant={dirty ? 'default' : 'outline'} onClick={() => void save()} disabled={busy !== null || !dirty}>
            {busy === 'save' ? <Loader2 className="animate-spin" /> : <Save />}Enregistrer
          </Button>
        )}
        {canEdit && dirty && <Button variant="ghost" onClick={() => { apply(view); setConflicts([]); setInfo(null); }}><RotateCcw />Annuler les modifications</Button>}
        <span className="ml-auto text-sm text-muted-foreground">
          {dirty ? 'Modifications non enregistrées' : view.saved ? `Enregistrée le ${new Date(view.updatedAt!).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}` : 'Pas encore de rotation'}
          {!canEdit && ' · lecture seule'}
        </span>
      </div>

      {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
      {info && !error && <p role="status" className="rounded-md bg-muted px-3 py-2 text-sm">{info}</p>}
      <IssueList title="Contraintes impossibles" tone="error" issues={conflicts.filter((c) => c.severity === 'ERROR')} onPick={(i) => setHighlight(new Set(i.minutes))} />
      <IssueList title="Contraintes ajustées par le moteur" tone="warning" issues={conflicts.filter((c) => c.severity === 'WARNING')} onPick={(i) => setHighlight(new Set(i.minutes))} />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="timeline">Chronologie</TabsTrigger>
          <TabsTrigger value="constraints">Contraintes</TabsTrigger>
        </TabsList>

        <TabsContent value="constraints" className="mt-4">
          <ConstraintsPanel settings={settings} onChange={changeSettings} players={view.players} positions={view.positions} format={f} readOnly={!canEdit} />
        </TabsContent>

        <TabsContent value="timeline" className="mt-4 grid gap-4">
          {planned.length === 0 ? (
            <Card className="p-8 text-center text-sm text-muted-foreground">
              Aucune rotation pour ce match. Réglez les contraintes puis cliquez sur « Proposer une rotation ».
            </Card>
          ) : (
            <>
              <IssueList title="À corriger" tone="error" issues={errors} onPick={(i) => setHighlight(new Set(i.minutes))} />
              <IssueList title="Contraintes non respectées" tone="warning" issues={warnings} onPick={(i) => setHighlight(new Set(i.minutes))} />
              <Card>
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle className="text-base">{f.lineupSize} sur le terrain, minute par minute</CardTitle>
                    <div className="ml-auto flex gap-1 rounded-md border p-0.5" role="radiogroup" {...radioGroup} aria-label="Affichage">
                      {(['planned', 'actual'] as const).map((m) => (
                        <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)}
                          className={cn('rounded px-3 py-1 text-sm', mode === m ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted')}>
                          {m === 'planned' ? 'Prévu' : `Réalisé${played ? ` (${played} min)` : ''}`}
                        </button>
                      ))}
                    </div>
                  </div>
                  <CardDescription>
                    {mode === 'planned'
                      ? 'Cliquez sur une case pour faire entrer ou sortir un joueur à partir de cette minute.'
                      : 'Pendant le match : cliquez sur une case pour saisir un changement effectué. Les minutes à venir montrent le prévu en pâle ; un contour orange signale un écart.'}
                  </CardDescription>
                  {mode === 'actual' && canEdit && (
                    <div className="flex flex-wrap items-center gap-2 pt-1 text-sm">
                      <label className="flex items-center gap-2">Joué comme prévu jusqu'à
                        <select className="h-8 rounded-md border border-input bg-background px-2" value="" aria-label="Joué comme prévu jusqu'à la minute"
                          onChange={(e) => { if (e.target.value) { setActual(playAsPlanned(planned, actual, Number(e.target.value))); setDirty(true); setInfo(null); } }}>
                          <option value="">minute…</option>
                          {planned.map((_, s) => <option key={s} value={s}>{s + 1} · {slotLabel(f, s)}</option>)}
                        </select>
                      </label>
                      {played > 0 && <Button size="sm" variant="ghost" onClick={() => { setActual(actual.map(() => null)); setDirty(true); }}>Effacer le réalisé</Button>}
                    </div>
                  )}
                </CardHeader>
                <CardContent>
                  <RotationTimeline format={f} players={view.players} planned={planned} actual={actual} mode={mode} analysis={analysis}
                    highlight={highlight} selected={cell} canEdit={canEdit} onCell={(playerId, slot) => { setHighlight(new Set()); setCell({ playerId, slot }); }} />
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">Changements</CardTitle>
                  <CardDescription>{analysis?.planned.length ?? 0} changements prévus{analysis && analysis.playedSlots > 0 ? ` · ${analysis.planned.filter((c) => c.done).length} effectués` : ''}.</CardDescription>
                </CardHeader>
                <CardContent className="grid gap-x-8 gap-y-4 md:grid-cols-2 [&>*]:min-w-0">
                  {Array.from({ length: f.periods }, (_, q) => q + 1).map((q) => (
                    <div key={q}>
                      <p className="mb-1.5 text-sm font-semibold">{f.periodLabel} {q}</p>
                      <ul className="grid gap-1.5 text-sm">
                        {(byPeriod[q] ?? []).map((c) => (
                          <li key={c.slot} className="flex items-start gap-2">
                            <span className="w-7 shrink-0 font-mono tabular-nums text-muted-foreground">{c.minute}'</span>
                            <span className="grid min-w-0 flex-1">
                              <span className="flex min-w-0 items-center gap-1 text-success"><ArrowUpRight className="size-3 shrink-0" /><span className="truncate">{c.in.map(name).join(', ')}</span></span>
                              <span className="flex min-w-0 items-center gap-1 text-destructive"><ArrowDownRight className="size-3 shrink-0" /><span className="truncate">{c.out.map(name).join(', ')}</span></span>
                            </span>
                            {c.done === true && <CheckCircle2 className="size-4 shrink-0 text-success" aria-label="Effectué" />}
                            {c.done === false && <XCircle className="size-4 shrink-0 text-warning" aria-label="Non effectué" />}
                            {c.done === null && <CircleDashed className="size-4 shrink-0 text-muted-foreground" aria-label="Prévu" />}
                          </li>
                        ))}
                        {(byPeriod[q] ?? []).length === 0 && <li className="text-muted-foreground">Aucun changement.</li>}
                      </ul>
                    </div>
                  ))}
                </CardContent>
                {analysis && analysis.unplanned.length > 0 && (
                  <CardContent className="border-t pt-3">
                    <p className="mb-1.5 text-sm font-semibold">Changements non prévus</p>
                    <ul className="flex flex-wrap gap-2 text-xs">
                      {analysis.unplanned.map((c) => (
                        <li key={c.slot}><Badge variant="outline" className="border-warning">{slotLabel(f, c.slot)} · ↑ {c.in.map(name).join(', ')} ↓ {c.out.map(name).join(', ')}</Badge></li>
                      ))}
                    </ul>
                  </CardContent>
                )}
              </Card>
            </>
          )}
        </TabsContent>
      </Tabs>

      {cell && (
        <SubstitutionDialog open format={f} players={view.players} lineups={lineupsForDialog} playerId={cell.playerId} slot={cell.slot}
          actualMode={mode === 'actual'} onClose={() => setCell(null)} onApply={onSubstitute} />
      )}
    </div>
  );
}
