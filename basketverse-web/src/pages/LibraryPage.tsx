/**
 * Bibliothèque des systèmes de jeu (F-SYS-01 à 05) : systèmes défensifs et offensifs livrés pré-animés pour le
 * sport de l'équipe, recherche, filtres par catégorie et famille, favoris, historique d'utilisation, fiche
 * complète avec animation, personnalisation par duplication dans le tableau tactique.
 */
import { CheckCircle2, Clock, Copy, History, Layers, Loader2, Search, Star } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { describeError } from '@/api/client';
import { useCurrentTeam } from '@/auth/session';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { TacticViewer } from './learning/TacticViewer';
import { libraryApi, type HistoryItem, type LibraryItem, type LibrarySort } from './library/libraryApi';
import { CATEGORY_LABELS, tacticsApi, type TacticCategory, type TacticView } from './tactics/tacticsApi';
import { radioGroup } from '@/lib/radioGroup';

const select = 'h-9 rounded-md border border-input bg-background px-2 text-sm';
const seconds = (ms: number) => `${Math.round(ms / 100) / 10} s`.replace('.', ',');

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

  const fields: [string, string | null | undefined][] = tactic ? [
    ['Objectif', tactic.objective], ['Situations d\'usage', tactic.usageNotes], ['Avantages', tactic.advantages],
    ['Inconvénients', tactic.disadvantages], ['Points de vigilance', tactic.vigilance],
  ] : [];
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
            <div className="grid content-start gap-3 text-sm">
              {fields.filter(([, v]) => v).map(([k, v]) => (
                <div key={k}>
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{k}</p>
                  <p>{v}</p>
                </div>
              ))}
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Déroulé</p>
                <ol className="ml-4 list-decimal space-y-0.5">
                  {tactic.steps.map((s, i) => <li key={i}><span className="font-medium">{s.label ?? `Étape ${i + 1}`}</span>{s.note ? ` — ${s.note}` : ''}</li>)}
                </ol>
              </div>
            </div>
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
                category === v ? 'bg-background text-foreground shadow-sm' : 'hover:text-foreground')}>
              {l}
            </button>
          ))}
        </div>
        <select aria-label="Famille" className={select} value={family} onChange={(e) => setFamily(e.target.value)}>
          <option value="">Toutes les familles</option>
          {familyOptions.map((f) => <option key={f.family} value={f.family}>{f.family}</option>)}
        </select>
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

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="grid content-start gap-5">
          {!items ? <Loader2 className="animate-spin text-muted-foreground" aria-label="Chargement" /> : items.length === 0 ? (
            <Card className="grid place-items-center gap-2 p-10 text-center text-sm text-muted-foreground"><Layers className="size-8" />Aucun système ne correspond.</Card>
          ) : groups.map((g) => {
            const list = items.filter((s) => s.category === g);
            if (list.length === 0) return null;
            return (
              <section key={g} aria-labelledby={`lib-${g}`}>
                <h2 id={`lib-${g}`} className="mb-2 font-semibold">{g === 'OFFENSE' ? 'Systèmes offensifs' : 'Systèmes défensifs'} <span className="text-sm font-normal text-muted-foreground">({list.length})</span></h2>
                <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
                  {list.map((s) => (
                    <Card key={s.id} className="group relative flex flex-col gap-2 p-4 transition-colors hover:border-primary/60">
                      <button type="button" className="absolute inset-0 rounded-xl focus-visible:outline-2 focus-visible:outline-ring" aria-label={`Ouvrir ${s.name}`} onClick={() => setOpen(s)} />
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold">{s.name}</p>
                        <button type="button" className="relative z-10 -m-1 rounded p-1 hover:bg-muted" aria-pressed={s.favorite}
                          aria-label={s.favorite ? `Retirer ${s.name} des favoris` : `Ajouter ${s.name} aux favoris`} onClick={() => void toggleFavorite(s)}>
                          <Star className={cn('size-4', s.favorite ? 'fill-primary text-primary' : 'text-muted-foreground')} />
                        </button>
                      </div>
                      {s.objective && <p className="line-clamp-2 text-sm text-muted-foreground">{s.objective}</p>}
                      <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
                        {s.family && <Badge variant="outline">{s.family}</Badge>}
                        <Badge variant="outline">{s.courtMode === 'HALF' ? 'Demi-terrain' : 'Tout terrain'}</Badge>
                        <span className="flex items-center gap-1 text-xs text-muted-foreground"><Clock className="size-3" />{s.stepCount} étapes</span>
                        {s.copies > 0 && <Badge className="ml-auto" variant="secondary"><CheckCircle2 className="size-3" />Dans l'équipe</Badge>}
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
