/**
 * Contraintes du coach (F-ROT-01 à 03) : cinq de départ, remplaçants par poste, temps de jeu souhaité,
 * combinaisons « ensemble / jamais ensemble » et contraintes tactiques (postes couverts, temps consécutif maximal).
 * Le serveur les valide et le moteur les applique.
 */
import { ArrowUp, Link2, Plus, Unlink, X } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import type { CombinationType, FormatView, RosterPlayer, Settings } from './rotationApi';

const select = 'flex h-9 rounded-md border border-input bg-background px-2 text-sm disabled:opacity-50';

export function ConstraintsPanel({ settings, onChange, players, positions, format, readOnly }: {
  settings: Settings; onChange: (s: Settings) => void; players: RosterPlayer[]; positions: { code: string; label: string }[];
  format: FormatView; readOnly: boolean;
}) {
  const available = players.filter((p) => p.available);
  const name = (id: string) => players.find((p) => p.id === id)?.label ?? '?';
  const set = (patch: Partial<Settings>) => onChange({ ...settings, ...patch });
  const total = format.slots * format.lineupSize;
  const targetSum = Object.entries(settings.targetMinutes).filter(([id]) => available.some((p) => p.id === id)).reduce((a, [, v]) => a + v, 0);
  const freeCount = available.filter((p) => settings.targetMinutes[p.id] == null).length;

  // Combinaison en cours de saisie
  const [comboType, setComboType] = useState<CombinationType>('TOGETHER');
  const [comboPlayers, setComboPlayers] = useState<string[]>([]);
  const [rulePosition, setRulePosition] = useState(positions[0]?.code ?? '');
  const [ruleMin, setRuleMin] = useState(1);

  const toggleStarter = (id: string) => {
    const has = settings.starters.includes(id);
    if (!has && settings.starters.length >= format.lineupSize) return;
    set({ starters: has ? settings.starters.filter((x) => x !== id) : [...settings.starters, id] });
  };
  const setTarget = (id: string, raw: string) => {
    const next = { ...settings.targetMinutes };
    if (raw === '') delete next[id];
    else next[id] = Math.max(0, Math.min(format.slots, Math.round(Number(raw))));
    set({ targetMinutes: next });
  };
  const bench = (pos: string) => settings.benchByPosition[pos] ?? [];
  const setBench = (pos: string, list: string[]) => set({ benchByPosition: { ...settings.benchByPosition, [pos]: list } });

  return (
    <div className="grid gap-4 xl:grid-cols-2 [&>*]:min-w-0">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Cinq de départ</CardTitle>
          <CardDescription>{settings.starters.length} / {format.lineupSize} · vide = choisi par le moteur. Les joueurs indisponibles à la date du match sont exclus.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-1.5">
          {players.map((p) => {
            const on = settings.starters.includes(p.id);
            return (
              <button key={p.id} type="button" disabled={readOnly || !p.available || (!on && settings.starters.length >= format.lineupSize)}
                aria-pressed={on} onClick={() => toggleStarter(p.id)} title={p.available ? undefined : `Indisponible (${p.unavailableReason})`}
                className={cn('rounded-full border px-3 py-1 text-sm transition-colors disabled:cursor-not-allowed',
                  on ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted', !p.available && 'line-through opacity-50')}>
                {p.label}
              </button>
            );
          })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Remplaçants par poste</CardTitle>
          <CardDescription>Dans l'ordre de préférence : le moteur fait entrer en priorité le remplaçant désigné pour le poste du sortant.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2">
          {positions.map((pos) => (
            <div key={pos.code} className="flex flex-wrap items-center gap-1.5 text-sm">
              <span className="w-24 shrink-0 font-medium">{pos.label}</span>
              {bench(pos.code).map((id, i) => (
                <Badge key={id} variant="secondary" className={cn('gap-1', players.find((p) => p.id === id)?.available === false && 'line-through opacity-60')}>
                  {i + 1}. {name(id)}
                  {!readOnly && i > 0 && (
                    <button type="button" aria-label={`Monter ${name(id)}`} onClick={() => {
                      const l = [...bench(pos.code)]; [l[i - 1], l[i]] = [l[i]!, l[i - 1]!]; setBench(pos.code, l);
                    }}><ArrowUp className="size-3" /></button>
                  )}
                  {!readOnly && <button type="button" aria-label={`Retirer ${name(id)} des remplaçants ${pos.label}`} onClick={() => setBench(pos.code, bench(pos.code).filter((x) => x !== id))}><X className="size-3" /></button>}
                </Badge>
              ))}
              {!readOnly && (
                <select aria-label={`Ajouter un remplaçant ${pos.label}`} className={cn(select, 'h-7 text-xs')} value=""
                  onChange={(e) => e.target.value && setBench(pos.code, [...bench(pos.code), e.target.value])}>
                  <option value="">+ ajouter</option>
                  {available.filter((p) => !bench(pos.code).includes(p.id)).map((p) => (
                    <option key={p.id} value={p.id}>{p.label}{p.positions.includes(pos.code) ? '' : ' (hors poste)'}</option>
                  ))}
                </select>
              )}
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Temps de jeu souhaité</CardTitle>
          <CardDescription>
            En minutes, sur {format.slots}. Vide = réparti par le moteur. {targetSum} min fixées sur {total} à répartir
            {freeCount > 0 ? `, soit environ ${Math.max(0, Math.round((total - targetSum) / freeCount))} min pour chacun des ${freeCount} autres joueurs.` : '.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3">
            {available.map((p) => (
              <label key={p.id} className="flex items-center justify-between gap-2 text-sm">
                <span className="truncate">{p.label}</span>
                <Input type="number" min={0} max={format.slots} disabled={readOnly} className="h-8 w-20 text-right tabular-nums" placeholder="auto"
                  aria-label={`Temps de jeu souhaité pour ${p.label}`} value={settings.targetMinutes[p.id] ?? ''} onChange={(e) => setTarget(p.id, e.target.value)} />
              </label>
            ))}
          </div>
          <label className="flex items-center gap-2 text-sm">
            Tolérance ±
            <Input type="number" min={0} max={10} disabled={readOnly} className="h-8 w-16 text-right" value={settings.tolerance}
              onChange={(e) => set({ tolerance: Math.max(0, Math.min(10, Number(e.target.value) || 0)) })} />
            min
          </label>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Combinaisons</CardTitle>
          <CardDescription>Joueurs toujours ensemble sur le terrain, ou jamais deux d'entre eux en même temps.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          {settings.combinations.length === 0 ? <p className="text-sm text-muted-foreground">Aucune combinaison.</p> : (
            <ul className="grid gap-1.5 text-sm">
              {settings.combinations.map((c, i) => (
                <li key={i} className="flex items-center gap-2">
                  <Badge variant={c.type === 'TOGETHER' ? 'success' : 'destructive'} className="gap-1">
                    {c.type === 'TOGETHER' ? <><Link2 className="size-3" />Ensemble</> : <><Unlink className="size-3" />Jamais ensemble</>}
                  </Badge>
                  <span className="min-w-0 flex-1 truncate">{c.players.map(name).join(', ')}</span>
                  {!readOnly && <Button size="icon" variant="ghost" className="size-7" aria-label="Supprimer la combinaison"
                    onClick={() => set({ combinations: settings.combinations.filter((_, j) => j !== i) })}><X /></Button>}
                </li>
              ))}
            </ul>
          )}
          {!readOnly && (
            <div className="grid gap-2 rounded-md border p-2">
              <div className="flex flex-wrap items-center gap-2">
                <select aria-label="Type de combinaison" className={select} value={comboType} onChange={(e) => setComboType(e.target.value as CombinationType)}>
                  <option value="TOGETHER">Toujours ensemble</option>
                  <option value="APART">Jamais ensemble</option>
                </select>
                <Button size="sm" variant="outline" disabled={comboPlayers.length < 2}
                  onClick={() => { set({ combinations: [...settings.combinations, { type: comboType, players: comboPlayers }] }); setComboPlayers([]); }}>
                  <Plus />Ajouter ({comboPlayers.length})
                </Button>
              </div>
              <div className="flex flex-wrap gap-1">
                {available.map((p) => {
                  const on = comboPlayers.includes(p.id);
                  return (
                    <button key={p.id} type="button" aria-pressed={on} onClick={() => setComboPlayers(on ? comboPlayers.filter((x) => x !== p.id) : [...comboPlayers, p.id])}
                      className={cn('rounded-full border px-2 py-0.5 text-xs', on ? 'border-primary bg-primary/15 text-primary' : 'text-muted-foreground hover:bg-muted')}>
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="xl:col-span-2">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Contraintes tactiques</CardTitle>
          <CardDescription>Postes à couvrir à chaque minute (un joueur compte pour tous ses postes) et temps de jeu consécutif maximal.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-start gap-6">
          <div className="grid gap-2">
            {settings.positionRules.map((r, i) => (
              <div key={r.position} className="flex items-center gap-2 text-sm">
                <span>Au moins {r.min} {positions.find((p) => p.code === r.position)?.label.toLowerCase() ?? r.position} sur le terrain</span>
                {!readOnly && <Button size="icon" variant="ghost" className="size-7" aria-label="Supprimer la règle"
                  onClick={() => set({ positionRules: settings.positionRules.filter((_, j) => j !== i) })}><X /></Button>}
              </div>
            ))}
            {!readOnly && (
              <div className="flex items-center gap-2 text-sm">
                Au moins
                <Input type="number" min={1} max={format.lineupSize} className="h-8 w-14" aria-label="Nombre minimal" value={ruleMin}
                  onChange={(e) => setRuleMin(Math.max(1, Math.min(format.lineupSize, Number(e.target.value) || 1)))} />
                <select aria-label="Poste" className={select} value={rulePosition} onChange={(e) => setRulePosition(e.target.value)}>
                  {positions.filter((p) => !settings.positionRules.some((r) => r.position === p.code)).map((p) => <option key={p.code} value={p.code}>{p.label}</option>)}
                </select>
                <Button size="sm" variant="outline" disabled={!rulePosition || settings.positionRules.some((r) => r.position === rulePosition)}
                  onClick={() => set({ positionRules: [...settings.positionRules, { position: rulePosition, min: ruleMin }] })}><Plus />Ajouter</Button>
              </div>
            )}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="rot-stint">Temps de jeu consécutif maximal</Label>
            <div className="flex items-center gap-2 text-sm">
              <Input id="rot-stint" type="number" min={1} max={format.slots} disabled={readOnly} className="h-8 w-20" placeholder="aucun"
                value={settings.maxStint ?? ''} onChange={(e) => set({ maxStint: e.target.value === '' ? null : Math.max(1, Math.min(format.slots, Number(e.target.value))) })} />
              min
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
