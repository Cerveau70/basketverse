/**
 * Bibliothèque des systèmes de jeu (F-SYS-01 à 05) : systèmes défensifs et offensifs livrés pré-animés pour le
 * sport de l'équipe, recherche, filtres par catégorie et famille, favoris, historique d'utilisation, fiche
 * complète avec animation, personnalisation par duplication dans le tableau tactique.
 */
import { CheckCircle2, CircleMinus, CirclePlus, Copy, History, Layers, Loader2, Megaphone, Play, Search, Star, Target } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { describeError } from '@/api/client';
import { useCurrentTeam } from '@/auth/session';
import { SectionTitle } from '@/components/nba/SectionTitle';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { TacticViewer } from './learning/TacticViewer';
import { libraryApi, type HistoryItem, type LibraryItem, type LibrarySort } from './library/libraryApi';
import { loadTactic, PlayPreview } from './library/PlayPreview';
import { CATEGORY_LABELS, tacticsApi, type TacticCategory, type TacticView } from './tactics/tacticsApi';
import { radioGroup } from '@/lib/radioGroup';

const select = 'h-9 rounded-md border border-input bg-background px-2 text-sm';
const seconds = (ms: number) => `${Math.round(ms / 100) / 10} s`.replace('.', ',');

/** « a ; b » → deux points distincts */
const points = (t: string | null | undefined) => (t ?? '').split(' ; ').map((x) => x.trim().replace(/\.$/, '')).filter(Boolean).map((x) => x.charAt(0).toUpperCase() + x.slice(1));

/** Lecture d'entraîneur : objectif, quand l'utiliser, forces et faiblesses, consigne clé. */
function PlayNotes({ tactic }: { tactic: TacticView }) {
  return (
    <div className="grid content-start gap-4 text-sm">
      {tactic.objective && <p className="text-base font-semibold leading-snug">{tactic.objective}</p>}
      {tactic.usageNotes && <div><h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground"><Target className="size-4" aria-hidden="true" />Quand l'utiliser</h3><p className="mt-1">{tactic.usageNotes}</p></div>}
      {([['Points forts', points(tactic.advantages), true], ['Points faibles', points(tactic.disadvantages), false]] as const).map(([title, list, good]) => list.length > 0 && (
        <div key={title}>
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{title}</h3>
          <ul className="mt-1 grid gap-1">{list.map((x) => <li key={x} className="flex items-start gap-2">{good ? <CirclePlus className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" /> : <CircleMinus className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />}{x}</li>)}</ul>
        </div>
      ))}
      {tactic.vigilance && <div className="rounded-lg bg-nba-blue p-3 text-white"><h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-white/85"><Megaphone className="size-4" aria-hidden="true" />À annoncer aux joueurs</h3><ul className="mt-1 grid gap-1 font-medium">{points(tactic.vigilance).map((x) => <li key={x}>{x}</li>)}</ul></div>}
    </div>
  );
}

/** Système à la une : lu en boucle sur le parquet. */
function Featured({ item, sportCode, onOpen }: { item: LibraryItem; sportCode: string | undefined; onOpen: () => void }) {
  const [tactic, setTactic] = useState<TacticView | null>(null);
  useEffect(() => {
    let alive = true;
    loadTactic(item.id).then((t) => alive && setTactic(t)).catch(() => undefined);
    return () => { alive = false; };
  }, [item.id]);
  const t = tactic?.id === item.id ? tactic : null;
  return (
    <section data-theme="dark" aria-label={`À la une : ${item.name}`} className="mb-5 grid overflow-hidden rounded-xl bg-[#071226] text-white shadow-lg lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <PlayPreview tacticId={item.id} sportCode={sportCode} mode={item.courtMode} playing className="h-full" />
      <div className="flex flex-col items-start gap-3 p-5 sm:p-7">
        <p className="flex flex-wrap gap-2 text-xs font-bold uppercase tracking-wider"><span className={cn('rounded px-2 py-1', item.category === 'OFFENSE' ? 'bg-nba-blue' : 'bg-nba-red')}>{CATEGORY_LABELS[item.category]}</span>{item.family && <span className="rounded bg-white/10 px-2 py-1">{item.family}</span>}</p>
        <h2 className="text-3xl font-black uppercase leading-none tracking-tight sm:text-4xl">{item.name}</h2>
        {item.objective && <p className="text-white/85">{item.objective}</p>}
        {t && <ul className="grid gap-1.5 text-sm">{points(t.advantages).map((x) => <li key={x} className="flex items-start gap-2"><CirclePlus className="mt-0.5 size-4 shrink-0 text-emerald-400" aria-hidden="true" />{x}</li>)}</ul>}
        {t && <ol className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-white/75">{t.steps.map((s, i) => <li key={i}><b className="text-white">{i + 1}</b> {s.label ?? `Étape ${i + 1}`}</li>)}</ol>}
        <Button className="mt-auto bg-nba-red text-white hover:bg-nba-red/90" onClick={onOpen}><Play />Étudier le système</Button>
      </div>
    </section>
  );
}

function SystemSheet({ item, teamId, sportCode, canCopy, onFavorite, onClose, onCopied }: {
  item: LibraryItem; teamId: string; sportCode: string | undefined; canCopy: boolean;
  onFavorite: (item: LibraryItem) => void; onClose: () => void; onCopied: (copy: TacticView) => void;
}) {
  const [tactic, setTactic] = useState<TacticView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    tacticsApi.get(item.id).then(setTactic).catch((e) => setError(describeError(e)));
    // la consultation alimente l'historique (F-SYS-05)
    void libraryApi.viewed(item.id, teamId).catch(() => undefined);
  }, [item.id, teamId]);

  const copy = async () => {
    setBusy(true);
    setError(null);
    try {
      onCopied(await tacticsApi.duplicate(item.id, teamId));
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] max-w-5xl overflow-y-auto">
        <div className="flex flex-wrap items-start gap-2 pr-8">
          <div className="min-w-0 flex-1">
            <DialogTitle>{item.name}</DialogTitle>
            <DialogDescription className="mt-1 flex flex-wrap items-center gap-1.5">
              <Badge variant={item.category === 'OFFENSE' ? 'default' : 'secondary'}>{CATEGORY_LABELS[item.category]}</Badge>
              {item.family && <Badge variant="outline">{item.family}</Badge>}
              <Badge variant="outline">{item.courtMode === 'HALF' ? 'Demi-terrain' : 'Terrain complet'}</Badge>
              <span className="text-xs">{item.stepCount} étapes · {seconds(item.totalDurationMs)}</span>
            </DialogDescription>
          </div>
          <Button variant="outline" size="sm" aria-pressed={item.favorite} onClick={() => onFavorite(item)}>
            <Star className={cn(item.favorite && 'fill-primary text-primary')} />{item.favorite ? 'Favori' : 'Ajouter aux favoris'}
          </Button>
          {canCopy && <Button size="sm" disabled={busy} onClick={() => void copy()}>{busy ? <Loader2 className="animate-spin" /> : <Copy />}Dupliquer dans mon équipe</Button>}
        </div>
        {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
        {!tactic ? <div className="grid h-72 place-items-center"><Loader2 className="animate-spin text-muted-foreground" aria-label="Chargement" /></div> : (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <TacticViewer tacticId={tactic.id} sportCode={sportCode} data={tactic} autoPlay />
            <PlayNotes tactic={tactic} />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function LibraryPage() {
  const { team, can } = useCurrentTeam();
  const navigate = useNavigate();
  const [items, setItems] = useState<LibraryItem[] | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<'ALL' | TacticCategory>('ALL');
  const [family, setFamily] = useState('');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [sort, setSort] = useState<LibrarySort>('name');
  const [open, setOpen] = useState<LibraryItem | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const canCopy = can('TACTICS_WRITE');

  // recherche déclenchée après une courte pause de frappe
  useEffect(() => {
    const id = setTimeout(() => setQuery(q.trim()), 250);
    return () => clearTimeout(id);
  }, [q]);

  const reload = useCallback(() => {
    if (!team) return;
    libraryApi.list(team.id, { q: query, category: category === 'ALL' ? undefined : category, family: family || undefined, favoritesOnly, sort })
      .then(setItems).catch((e) => setError(describeError(e)));
    libraryApi.history().then(setHistory).catch(() => setHistory([]));
  }, [team, query, category, family, favoritesOnly, sort]);
  useEffect(reload, [reload]);

  // familles proposées selon la catégorie choisie (lues dans les systèmes livrés)
  const [families, setFamilies] = useState<{ category: TacticCategory; family: string }[]>([]);
  useEffect(() => {
    if (!team) return;
    void libraryApi.list(team.id, {}).then((all) => {
      const seen = new Map<string, TacticCategory>();
      all.forEach((s) => s.family && seen.set(s.family, s.category));
      setFamilies([...seen].map(([f, c]) => ({ family: f, category: c })));
    }).catch(() => undefined);
  }, [team]);
  const familyOptions = useMemo(() => families.filter((f) => category === 'ALL' || f.category === category), [families, category]);

  const toggleFavorite = async (item: LibraryItem) => {
    try {
      await (item.favorite ? libraryApi.unfavorite(item.id) : libraryApi.favorite(item.id));
      const flip = (s: LibraryItem) => (s.id === item.id ? { ...s, favorite: !s.favorite } : s);
      setItems((l) => (l ? (favoritesOnly && item.favorite ? l.filter((s) => s.id !== item.id) : l.map(flip)) : l));
      setOpen((o) => (o && o.id === item.id ? flip(o) : o));
    } catch (e) {
      setError(describeError(e));
    }
  };

  if (!team) return null;
  const groups: TacticCategory[] = category === 'ALL' ? ['OFFENSE', 'DEFENSE'] : [category];
  // À la une : un favori d'abord, sinon un système offensif, dans la sélection affichée
  const featured = items?.find((s) => s.favorite) ?? items?.find((s) => s.category === 'OFFENSE') ?? items?.[0];
  return (
    <>
      <PageHeader title="Systèmes de jeu" description={`Bibliothèque ${team.sport.name.toLowerCase()} : systèmes défensifs et offensifs pré-animés, personnalisables par duplication`} />
      {(error || info) && <p role={error ? 'alert' : 'status'} className={error ? 'mb-3 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive' : 'mb-3 rounded-md bg-muted px-3 py-2 text-sm'}>{error ?? info}</p>}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {/* Filtre (pas des onglets : aucun panneau associé) — groupe de choix au clavier (NF-07) */}
        <div role="radiogroup" {...radioGroup} aria-label="Catégorie" className="inline-flex h-10 items-center rounded-lg bg-muted p-1 text-muted-foreground">
          {([['ALL', 'Tous'], ['OFFENSE', 'Offensifs'], ['DEFENSE', 'Défensifs']] as const).map(([v, l]) => (
            <button key={v} type="button" role="radio" aria-checked={category === v} onClick={() => { setCategory(v); setFamily(''); }}
              className={cn('inline-flex h-8 items-center rounded-md px-3 text-sm font-medium transition-all focus-visible:outline-2 focus-visible:outline-ring',
                category === v ? 'bg-cta text-cta-foreground shadow-sm' : 'hover:text-foreground')}>
              {l}
            </button>
          ))}
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input aria-label="Rechercher un système" placeholder="Nom, famille, objectif…" className="w-64 pl-9" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Button variant={favoritesOnly ? 'default' : 'outline'} size="sm" aria-pressed={favoritesOnly} onClick={() => setFavoritesOnly((v) => !v)}>
          <Star className={cn(favoritesOnly && 'fill-current')} />Favoris
        </Button>
        <label className="ml-auto flex items-center gap-1.5 text-sm text-muted-foreground">
          Trier par
          <select className={select} value={sort} onChange={(e) => setSort(e.target.value as LibrarySort)}>
            <option value="name">Nom</option>
            <option value="popular">Les plus utilisés</option>
            <option value="recent">Utilisés récemment</option>
          </select>
        </label>
      </div>
      <div role="radiogroup" {...radioGroup} aria-label="Famille" className="mb-5 flex flex-wrap gap-2">
        {['', ...familyOptions.map((f) => f.family)].map((f) => (
          <button key={f} type="button" role="radio" aria-checked={family === f} onClick={() => setFamily(f)}
            className={cn('rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors', family === f ? 'border-nba-red bg-nba-red text-white' : 'bg-card hover:border-primary hover:text-primary')}>{f || 'Toutes les familles'}</button>
        ))}
      </div>
      {featured && <Featured item={featured} sportCode={team.sport.code} onOpen={() => setOpen(featured)} />}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="grid content-start gap-5">
          {!items ? <Loader2 className="animate-spin text-muted-foreground" aria-label="Chargement" /> : items.length === 0 ? (
            <Card className="grid place-items-center gap-2 p-10 text-center text-sm text-muted-foreground"><Layers className="size-8" />Aucun système ne correspond.</Card>
          ) : groups.map((g) => {
            const list = items.filter((s) => s.category === g);
            if (list.length === 0) return null;
            return (
              <section key={g} aria-labelledby={`lib-${g}`}>
                <div id={`lib-${g}`}><SectionTitle>{g === 'OFFENSE' ? 'Attaque' : 'Défense'} <span className="text-sm font-semibold normal-case tracking-normal text-muted-foreground">{list.length} systèmes</span></SectionTitle></div>
                <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
                  {list.map((s) => (
                    <Card key={s.id} data-play-card className="group relative flex flex-col overflow-hidden transition-all duration-200 hover:-translate-y-1 hover:shadow-xl motion-reduce:hover:translate-y-0">
                      <button type="button" className="absolute inset-0 z-[1] rounded-xl focus-visible:outline-2 focus-visible:outline-ring" aria-label={`Ouvrir ${s.name}`} onClick={() => setOpen(s)} />
                      <div className="relative">
                        <PlayPreview tacticId={s.id} sportCode={team.sport.code} mode={s.courtMode} />
                        <span aria-hidden="true" className={cn('absolute inset-x-0 bottom-0 h-1', g === 'OFFENSE' ? 'bg-nba-blue' : 'bg-nba-red')} />
                        <button type="button" className="absolute right-2 top-2 z-10 grid size-9 place-items-center rounded-full bg-[#071226]/80 text-white hover:bg-[#071226]" aria-pressed={s.favorite}
                          aria-label={s.favorite ? `Retirer ${s.name} des favoris` : `Ajouter ${s.name} aux favoris`} onClick={() => void toggleFavorite(s)}>
                          <Star className={cn('size-4', s.favorite && 'fill-white')} />
                        </button>
                      </div>
                      <div className="flex flex-1 flex-col gap-1.5 p-4">
                        <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{s.family ?? CATEGORY_LABELS[s.category]}</p>
                        <p className="text-lg font-black uppercase leading-tight tracking-tight">{s.name}</p>
                        {s.objective && <p className="line-clamp-2 text-sm text-muted-foreground">{s.objective}</p>}
                        <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-2 text-xs text-muted-foreground">
                          <span>{s.courtMode === 'HALF' ? 'Demi-terrain' : 'Tout terrain'} · {s.stepCount} étapes</span>
                          {s.copies > 0 && <Badge className="ml-auto" variant="secondary"><CheckCircle2 className="size-3" />Dans l'équipe</Badge>}
                        </div>
                      </div>
                    </Card>
                  ))}
                </div>
              </section>
            );
          })}
        </div>

        <Card className="h-fit p-4">
          <h2 className="mb-2 flex items-center gap-2 font-semibold"><History className="size-4 text-primary" />Utilisés récemment</h2>
          {history.length === 0 ? <p className="text-sm text-muted-foreground">Les systèmes que vous ouvrez ou dupliquez apparaîtront ici.</p> : (
            <ul className="grid gap-1 text-sm">
              {history.map((h) => (
                <li key={h.systemId}>
                  <button type="button" className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-muted"
                    onClick={() => { const it = items?.find((s) => s.id === h.systemId); if (it) setOpen(it); }}>
                    <span className="min-w-0 flex-1 truncate">{h.name}</span>
                    <span className="text-xs text-muted-foreground">{h.action === 'DUPLICATE' ? 'dupliqué' : 'consulté'} {new Date(h.usedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {open && (
        <SystemSheet item={open} teamId={team.id} sportCode={team.sport.code} canCopy={canCopy}
          onFavorite={(it) => void toggleFavorite(it)}
          onClose={() => { setOpen(null); reload(); }}
          onCopied={(copy) => { setInfo(`« ${copy.name} » ajouté aux systèmes de l'équipe.`); navigate(`/tactique/${copy.id}`); }} />
      )}
    </>
  );
}
