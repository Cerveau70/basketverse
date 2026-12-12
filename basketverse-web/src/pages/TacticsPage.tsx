/**
 * Tableau tactique interactif (F-TAC-01 à 08) : terrain Konva, éléments et tracés, annuler/rétablir,
 * séquences animées multi-étapes, enregistrement, duplication, export PNG et PDF (via le pont en desktop).
 * Lecture pour tous les membres de l'équipe ; modification avec le droit TACTICS_WRITE, vérifié par le serveur.
 */
import type Konva from 'konva';
import { Copy, Download, FileText, FilePlus2, Image as ImageIcon, LoaderCircle, Save, Trash2 } from 'lucide-react';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { ApiError, describeError } from '@/api/client';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useCurrentTeam } from '@/auth/session';
import { bridge } from '@/bridge/client';
import { isLine, LIMITS, type FieldSpec, type TacticStep } from '@/engine/tactic/model';
import { cloneStep, locate, nextStepFrom, startOf, totalDuration } from '@/engine/tactic/playback';
import { exportCanvasPng, exportPdf } from '@/native/exports';
import { useSportProfile } from '@/sport/useSportProfile';
import { LazyTactic3DView, type ViewMode } from '@/three/ViewModeToggle';
import { BoardFrame, PenTray, SurfaceSwitch } from './tactics/BoardSurface';
import { SKINS, readSkin, storeSkin, type BoardSkin } from './tactics/boardSkins';
import { BoardToolbar, TOOL_GROUPS } from './tactics/BoardToolbar';
import { isDirty, mapStep, newDoc, useEditor, type Tool } from './tactics/editorStore';
import { Inspector } from './tactics/Inspector';
import { SheetDialog } from './tactics/SheetDialog';
import { StepBar } from './tactics/StepBar';
import { TacticBoard } from './tactics/TacticBoard';
import { CATEGORY_LABELS, cleanSteps, formatDuration, tacticsApi, type TacticSummary } from './tactics/tacticsApi';

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

export function TacticsPage() {
  const { tacticId } = useParams();
  const navigate = useNavigate();
  const { team, can } = useCurrentTeam();
  const profile = useSportProfile(team?.sport.code);
  const field = useMemo<FieldSpec | null>(
    () => (profile ? { lengthM: profile.field.lengthM, widthM: profile.field.widthM, markings: profile.field.markings ?? [] } : null),
    [profile],
  );

  const s = useEditor();
  const doc = s.history.present;
  const step = doc.steps[s.stepIndex] as TacticStep;
  const next = doc.steps[s.stepIndex + 1];
  const busy = s.playing || s.u > 0;
  const editable = s.editable && can('TACTICS_WRITE');
  const dirty = isDirty(s);

  const [list, setList] = useState<TacticSummary[] | null>(null);
  const [view, setView] = useState<ViewMode>('2d');
  const [skin, setSkinState] = useState<BoardSkin>(readSkin);
  const setSkin = useCallback((v: BoardSkin) => { setSkinState(v); storeSkin(v); }, []);
  const [pen, setPen] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ kind: 'error' | 'info'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [confirm, setConfirm] = useState<{ title: string; text: string; action: string; run: () => void } | null>(null);
  const stageRef = useRef<Konva.Stage | null>(null);

  const refreshList = useCallback(async () => {
    if (!team) return;
    try {
      setList(await tacticsApi.list(team.id));
    } catch (e) {
      setMessage({ kind: 'error', text: describeError(e) });
    }
  }, [team]);

  useEffect(() => {
    void refreshList();
  }, [refreshList]);

  // Ouverture du système demandé par l'adresse
  useEffect(() => {
    if (tacticId === 'nouveau') {
      if (useEditor.getState().id !== null || !isDirty(useEditor.getState())) useEditor.getState().reset(newDoc());
      return;
    }
    if (!tacticId) {
      if (list && list.length > 0) navigate(`/tactique/${list[0]!.id}`, { replace: true });
      return;
    }
    if (useEditor.getState().id === tacticId) return;
    let alive = true;
    setLoading(true);
    tacticsApi.get(tacticId)
      .then((v) => alive && useEditor.getState().load(v))
      .catch((e) => alive && setMessage({ kind: 'error', text: describeError(e) }))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [tacticId, list, navigate]);

  // ---- Lecture (F-TAC-05) : horloge unique en millisecondes de séquence
  useEffect(() => {
    if (!s.playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (t: number) => {
      const st = useEditor.getState();
      const steps = st.history.present.steps;
      const dt = Math.min(100, t - last) * st.speed;
      last = t;
      const ms = startOf(steps, st.stepIndex) + st.u * (steps[st.stepIndex]?.durationMs ?? 0) + dt;
      if (ms >= totalDuration(steps)) {
        st.setCursor(steps.length - 1, 1);
        st.setPlaying(false);
        return;
      }
      const at = locate(steps, ms);
      st.setCursor(at.index, at.u);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [s.playing]);

  const play = useCallback(() => {
    const st = useEditor.getState();
    const steps = st.history.present.steps;
    if (st.stepIndex >= steps.length - 1 && st.u >= 1) st.setCursor(0, 0);
    st.setPlaying(true);
  }, []);

  // ---- Modifications de l'étape courante
  const changeStep = useCallback((fn: (st: TacticStep) => TacticStep, coalesce?: string) => {
    const st = useEditor.getState();
    st.apply((d) => mapStep(d, st.stepIndex, fn), coalesce);
  }, []);

  const addNext = useCallback(() => {
    if (!field) return;
    const st = useEditor.getState();
    const d = st.history.present;
    if (d.steps.length >= LIMITS.steps) return;
    const cur = d.steps[st.stepIndex];
    if (!cur) return;
    const created = nextStepFrom(cur, field);
    st.apply((x) => ({ ...x, steps: [...x.steps.slice(0, st.stepIndex + 1), created, ...x.steps.slice(st.stepIndex + 1)] }));
    st.goTo(st.stepIndex + 1);
  }, [field]);

  const duplicateStep = () => {
    const st = useEditor.getState();
    const cur = doc.steps[st.stepIndex];
    if (!cur || doc.steps.length >= LIMITS.steps) return;
    st.apply((x) => ({ ...x, steps: [...x.steps.slice(0, st.stepIndex + 1), cloneStep(cur), ...x.steps.slice(st.stepIndex + 1)] }));
    st.goTo(st.stepIndex + 1);
  };

  const deleteStep = () => {
    const st = useEditor.getState();
    if (doc.steps.length <= 1) return;
    st.apply((x) => ({ ...x, steps: x.steps.filter((_, i) => i !== st.stepIndex) }));
    st.goTo(Math.max(0, st.stepIndex - 1));
  };

  // ---- Enregistrement (F-TAC-06)
  const save = useCallback(async () => {
    if (!team || !editable) return;
    const st = useEditor.getState();
    const d = st.history.present;
    setSaving(true);
    setMessage(null);
    try {
      const input = { ...d.sheet, steps: cleanSteps(d.steps) };
      const view = st.id ? await tacticsApi.update(st.id, { ...input, version: st.version ?? 0 }) : await tacticsApi.create(team.id, input);
      if (useEditor.getState().history.present === d) useEditor.getState().markSaved(view);
      else useEditor.setState({ id: view.id, version: view.version });
      if (!st.id) navigate(`/tactique/${view.id}`, { replace: true });
      setMessage({ kind: 'info', text: `« ${view.name} » enregistré.` });
      void refreshList();
    } catch (e) {
      setMessage({
        kind: 'error',
        text: e instanceof ApiError && e.code === 'STALE_VERSION'
          ? 'Ce système a été modifié ailleurs entre-temps. Rechargez-le (vos modifications non enregistrées seront perdues) ou dupliquez-le.'
          : describeError(e),
      });
    } finally {
      setSaving(false);
    }
  }, [team, editable, navigate, refreshList]);

  const guarded = (run: () => void) => {
    if (!isDirty(useEditor.getState())) return run();
    setConfirm({ title: 'Modifications non enregistrées', text: 'Les modifications de ce système seront perdues.', action: 'Continuer sans enregistrer', run });
  };

  const open = (id: string) => guarded(() => {
    useEditor.setState({ id: null, saved: useEditor.getState().history.present });
    navigate(`/tactique/${id}`);
  });

  const createNew = () => guarded(() => {
    useEditor.getState().reset(newDoc());
    navigate('/tactique/nouveau');
  });

  const duplicate = async () => {
    if (!s.id || !team) return;
    try {
      const copy = await tacticsApi.duplicate(s.id, team.id);
      useEditor.getState().load(copy);
      navigate(`/tactique/${copy.id}`);
      setMessage({ kind: 'info', text: `Copie créée : « ${copy.name} ».` });
      void refreshList();
    } catch (e) {
      setMessage({ kind: 'error', text: describeError(e) });
    }
  };

  const remove = () => {
    if (!s.id) return;
    const id = s.id;
    setConfirm({
      title: `Supprimer « ${doc.sheet.name} » ?`, text: 'Le système et toutes ses étapes seront retirés de l\'équipe.', action: 'Supprimer',
      run: () => void tacticsApi.remove(id).then(() => {
        useEditor.getState().reset(newDoc());
        useEditor.setState({ saved: useEditor.getState().history.present });
        setList((l) => l?.filter((x) => x.id !== id) ?? null);
        navigate('/tactique', { replace: true });
      }).catch((e) => setMessage({ kind: 'error', text: describeError(e) })),
    });
  };

  // ---- Exports : image de l'étape affichée, PDF de toutes les étapes (R-03)
  const [exporting, setExporting] = useState(false);
  const capture = async (index: number): Promise<HTMLCanvasElement | null> => {
    const st = useEditor.getState();
    st.select(null);
    st.setPlaying(false);
    st.setCursor(index, 0);
    await nextFrame();
    const stage = stageRef.current;
    if (!stage) return null;
    const rect = stage.getAttr('exportRect') as { x: number; y: number; width: number; height: number } | undefined;
    return stage.toCanvas({ ...(rect ?? {}), pixelRatio: 2 });
  };
  const exportsRef = useRef({ png: async () => {}, pdf: async () => {} });
  exportsRef.current = {
    png: async () => {
      setExporting(true);
      try {
        const st = useEditor.getState();
        const canvas = await capture(st.stepIndex);
        if (!canvas) return;
        const path = await exportCanvasPng(canvas, `${doc.sheet.name} - étape ${st.stepIndex + 1}`);
        if (path) setMessage({ kind: 'info', text: `Image enregistrée : ${path}` });
      } catch (e) {
        setMessage({ kind: 'error', text: e instanceof Error ? e.message : describeError(e) });
      } finally {
        setExporting(false);
      }
    },
    pdf: async () => {
      setExporting(true);
      const back = useEditor.getState().stepIndex;
      try {
        const d = useEditor.getState().history.present;
        const sh = d.sheet;
        const pages = [];
        for (let i = 0; i < d.steps.length; i++) {
          const canvas = await capture(i);
          const st = d.steps[i] as TacticStep;
          const details = [`Étape ${i + 1} sur ${d.steps.length} · ${formatDuration(st.durationMs)}`];
          if (st.note) details.push(st.note);
          if (i === 0) {
            details.unshift(`${CATEGORY_LABELS[sh.category]}${sh.family ? ` · ${sh.family}` : ''}`);
            if (sh.objective) details.push(`Objectif : ${sh.objective}`);
            if (sh.usageNotes) details.push(`Usage : ${sh.usageNotes}`);
            if (sh.advantages) details.push(`Avantages : ${sh.advantages}`);
            if (sh.disadvantages) details.push(`Inconvénients : ${sh.disadvantages}`);
            if (sh.vigilance) details.push(`Vigilance : ${sh.vigilance}`);
          }
          const title = st.label ? `${i + 1}. ${st.label}` : `Étape ${i + 1}`;
          const lines = details.map((x) => x.slice(0, 160));
          pages.push(canvas ? { title, details: lines, image: canvas } : { title, details: lines });
        }
        useEditor.getState().goTo(back);
        const path = await exportPdf(team ? { title: sh.name, subtitle: team.name, pages } : { title: sh.name, pages }, sh.name);
        if (path) setMessage({ kind: 'info', text: `PDF enregistré : ${path}` });
      } catch (e) {
        setMessage({ kind: 'error', text: e instanceof Error ? e.message : describeError(e) });
      } finally {
        useEditor.getState().goTo(back);
        setExporting(false);
      }
    },
  };

  // Raccourcis des menus natifs (Fichier > Exporter) relayés par le pont
  useEffect(() => bridge.onEvent((e) => {
    if (e.type !== 'system.event' || e.payload.type !== 'shortcut') return;
    if (e.payload.shortcut === 'export-png') void exportsRef.current.png();
    if (e.payload.shortcut === 'export-pdf') void exportsRef.current.pdf();
  }), []);

  // ---- Clavier
  useEffect(() => {
    const keys: Record<string, Tool> = {};
    for (const g of TOOL_GROUPS) for (const t of g) if (t.key) keys[t.key.toLowerCase()] = t.tool;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)) return;
      if (document.querySelector('[role="dialog"]')) return;
      const st = useEditor.getState();
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === 's') { e.preventDefault(); void save(); return; }
      if (mod && k === 'z' && !e.shiftKey) { e.preventDefault(); st.undo(); return; }
      if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); st.redo(); return; }
      if (mod) return;
      if (e.key === ' ') { e.preventDefault(); if (st.playing) st.setPlaying(false); else play(); return; }
      if (e.key === 'ArrowRight') { e.preventDefault(); st.goTo(st.stepIndex + 1); return; }
      if (e.key === 'ArrowLeft') { e.preventDefault(); st.goTo(st.u > 0 ? st.stepIndex : st.stepIndex - 1); return; }
      if (e.key === 'Home') { e.preventDefault(); st.goTo(0); return; }
      if (e.key === 'Escape') { st.select(null); st.setTool('select'); return; }
      if (!st.editable || st.playing || st.u > 0) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && st.selection) {
        e.preventDefault();
        const sel = st.selection;
        st.apply((d) => mapStep(d, st.stepIndex, (x) =>
          sel.kind === 'element'
            ? { ...x, elements: x.elements.filter((el) => el.id !== sel.id).map((el) => (el.holderId === sel.id ? { ...el, holderId: undefined } : el)), drawings: x.drawings.filter((dr) => dr.elementId !== sel.id) }
            : { ...x, drawings: x.drawings.filter((dr) => dr.id !== sel.id) }));
        st.select(null);
        return;
      }
      if (k === 'n') { addNext(); return; }
      const tool = keys[k];
      if (tool) st.setTool(tool);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [save, play, addNext]);

  // Fermeture de la fenêtre avec des modifications non enregistrées
  useEffect(() => {
    if (!dirty || !editable) return;
    const onBefore = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', onBefore);
    return () => window.removeEventListener('beforeunload', onBefore);
  }, [dirty, editable]);

  if (!team) return <PageHeader title="Tableau tactique" description="Aucune équipe sélectionnée." />;

  const select = 'h-9 min-w-0 max-w-full rounded-md border border-input bg-background px-2 text-sm';
  const currentValue = tacticId === 'nouveau' ? '' : (tacticId ?? '');

  return (
    <>
      <PageHeader
        title="Tableau tactique"
        description={<>
          {doc.sheet.name}{' · '}{CATEGORY_LABELS[doc.sheet.category]}{' · '}{doc.steps.length} étape{doc.steps.length > 1 ? 's' : ''}
          {dirty && editable && <Badge variant="outline" className="ml-2">Non enregistré</Badge>}
          {!editable && <Badge variant="secondary" className="ml-2">Consultation</Badge>}
        </>}
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label className="flex min-w-0 items-center gap-2 text-sm">
          <span className="text-muted-foreground">Système</span>
          <select className={select} aria-label="Système affiché" value={currentValue} onChange={(e) => e.target.value && open(e.target.value)}>
            {tacticId === 'nouveau' && <option value="">{doc.sheet.name} (nouveau)</option>}
            {!tacticId && <option value="">—</option>}
            {(list ?? []).map((t) => <option key={t.id} value={t.id}>{t.name} — {CATEGORY_LABELS[t.category]}, {t.stepCount} ét.</option>)}
          </select>
        </label>
        {loading && <LoaderCircle className="size-4 animate-spin text-muted-foreground" aria-label="Chargement" />}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {can('TACTICS_WRITE') && <Button variant="outline" size="sm" onClick={createNew}><FilePlus2 />Nouveau</Button>}
          <Button variant="outline" size="sm" onClick={() => setSheetOpen(true)}><FileText />Fiche</Button>
          {can('TACTICS_WRITE') && s.id && (
            <Button variant="outline" size="sm" disabled={dirty} title={dirty ? 'Enregistrez avant de dupliquer' : undefined} onClick={() => void duplicate()}><Copy />Dupliquer</Button>
          )}
          {editable && s.id && <Button variant="ghost" size="sm" className="text-destructive" onClick={remove}><Trash2 />Supprimer</Button>}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" disabled={exporting || !field}>{exporting ? <LoaderCircle className="animate-spin" /> : <Download />}Exporter</Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => void exportsRef.current.png()}><ImageIcon />Étape affichée (PNG)</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void exportsRef.current.pdf()}><FileText />Toutes les étapes (PDF)</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {editable && (
            <Button size="sm" disabled={saving || (!dirty && !!s.id)} onClick={() => void save()}>
              {saving ? <LoaderCircle className="animate-spin" /> : <Save />}Enregistrer
            </Button>
          )}
        </div>
      </div>

      {message && (
        <p role={message.kind === 'error' ? 'alert' : 'status'}
          className={message.kind === 'error' ? 'mb-3 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive' : 'mb-3 rounded-md bg-muted px-3 py-2 text-sm'}>
          {message.text}
        </p>
      )}

      {list && list.length === 0 && !tacticId ? (
        <Card className="grid place-items-center gap-3 p-10 text-center">
          <p className="font-medium">Aucun système enregistré pour cette équipe.</p>
          {can('TACTICS_WRITE') ? <Button onClick={createNew}><FilePlus2 />Créer un système</Button> : <p className="text-sm text-muted-foreground">Les entraîneurs n'ont encore rien publié.</p>}
        </Card>
      ) : field && step ? (
        <>
          <div className={editable ? 'grid gap-3 lg:grid-cols-[auto_minmax(0,1fr)] xl:grid-cols-[auto_minmax(0,1fr)_17rem]' : 'grid gap-3 xl:grid-cols-[minmax(0,1fr)_17rem]'}>
            {editable && (
              <div className="lg:self-start">
                <BoardToolbar tool={s.tool} onTool={s.setTool} disabled={busy} canUndo={s.history.past.length > 0} canRedo={s.history.future.length > 0}
                  onUndo={s.undo} onRedo={s.redo} />
              </div>
            )}
            <BoardFrame skin={skin} flat={view === '3d'} className="h-[min(68dvh,760px)] min-h-[340px]" label="Terrain : glissez les éléments, tracez à main levée avec les outils de tracé">
              {/* La vue 2D reste montée : exports PNG/PDF et raccourcis s'appuient sur elle. */}
              <div className={view === '3d' ? 'invisible absolute inset-0' : 'contents'} aria-hidden={view === '3d'}>
                <TacticBoard field={field} mode={doc.sheet.courtMode} step={step} next={next} u={s.u} animating={busy} tool={s.tool} selection={s.selection}
                  editable={editable && view === '2d'} stageRef={stageRef} onChange={changeStep} onSelect={s.select}
                  onToolDone={() => s.setTool('select')} skin={skin} penColor={pen} />
              </div>
              {view === '3d' && (
                <div className="absolute inset-0">
                  <Suspense fallback={<div className="grid h-full place-items-center bg-[#0b0d12]"><LoaderCircle className="animate-spin text-white/70" aria-label="Chargement de la vue 3D" /></div>}>
                    <LazyTactic3DView field={field} mode={doc.sheet.courtMode} step={step} next={next} u={s.u} animating={busy || s.u > 0} />
                  </Suspense>
                </div>
              )}
              <SurfaceSwitch skin={skin} view={view} onSkin={setSkin} onView={setView} className="absolute right-3 top-3 z-10" />
              {editable && view === '2d' && !busy && (
                <PenTray pen={pen} onPen={setPen} autoInk={SKINS[skin].ink} className="absolute bottom-3 left-3 z-10" />
              )}
              {view === '3d' && editable && !busy && (
                <p className="pointer-events-none absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded-md bg-black/60 px-2 py-1 text-xs text-white">Vue 3D en lecture — l'édition se fait en 2D</p>
              )}
              {busy && editable && view === '2d' && (
                <p className="pointer-events-none absolute left-3 top-3 rounded-md bg-black/60 px-2 py-1 text-xs text-white">Lecture — choisissez une étape pour modifier</p>
              )}
            </BoardFrame>
            <Card className={editable ? 'p-4 lg:col-span-2 xl:col-span-1 xl:max-h-[min(68dvh,760px)] xl:overflow-y-auto' : 'p-4 xl:max-h-[min(68dvh,760px)] xl:overflow-y-auto'}>
              <Inspector step={step} stepIndex={s.stepIndex} selection={s.selection} field={field} disabled={!editable || busy} onChange={changeStep} onSelect={s.select} />
            </Card>
          </div>
          <Card className="mt-3 p-3">
            <StepBar steps={doc.steps} index={s.stepIndex} u={s.u} playing={s.playing} speed={s.speed} editable={editable}
              onGo={s.goTo} onPlay={play} onPause={() => s.setPlaying(false)} onReset={() => s.goTo(0)} onSpeed={s.setSpeed}
              onAddNext={addNext} onDuplicate={duplicateStep} onDelete={deleteStep} />
          </Card>
          <p className="mt-2 text-xs text-muted-foreground">
            {step.drawings.filter((d) => isLine(d.type)).length} tracé(s) sur cette étape. Raccourcis : V sélection, J joueur, A adversaire, B ballon, D déplacement,
            P passe, R dribble, L course, S écran, T texte, E gomme, N étape suivante, Espace lecture, Ctrl+Z / Ctrl+Y, Ctrl+S.
          </p>
        </>
      ) : (
        <Card className="grid h-64 place-items-center"><LoaderCircle className="animate-spin text-muted-foreground" aria-label="Chargement du terrain" /></Card>
      )}

      <SheetDialog open={sheetOpen} onOpenChange={setSheetOpen} sheet={doc.sheet} readOnly={!editable} halfAvailable={profile?.field.halfFieldAvailable ?? true}
        onSave={(sheet) => s.apply((d) => ({ ...d, sheet }))} />

      <Dialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <DialogContent className="max-w-md">
          <DialogTitle>{confirm?.title}</DialogTitle>
          <DialogDescription>{confirm?.text}</DialogDescription>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirm(null)}>Annuler</Button>
            <Button variant="destructive" onClick={() => { const c = confirm; setConfirm(null); c?.run(); }}>{confirm?.action}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
