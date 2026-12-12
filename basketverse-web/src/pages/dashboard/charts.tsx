/**
 * Graphiques interactifs du tableau de bord (Recharts, §5.10). Infobulle au survol et au clavier
 * (graphique nommé, parcouru aux flèches), tableau équivalent pour les lecteurs d'écran, animations coupées en mode réduit ou dégradé.
 */
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { DashboardView } from '@/api/types';
import { useAnimationLevel } from '@/theme/motion';

type Positions = NonNullable<DashboardView['roster']>['positions'];

export const axis = { stroke: 'var(--muted-foreground)', fontSize: 12, tickLine: false, axisLine: false } as const;
export const tooltipStyle = {
  contentStyle: { background: 'var(--popover)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--foreground)', fontSize: 12 },
  labelStyle: { color: 'var(--foreground)', fontWeight: 600 },
  itemStyle: { color: 'var(--foreground)' },
  cursor: { fill: 'var(--muted)', opacity: 0.6 },
} as const;

/** Couverture des postes : joueurs disponibles au poste principal, puis polyvalents (F-EFF-03). */
export function PositionCoverageChart({ positions, min }: { positions: Positions; min: number }) {
  const animate = useAnimationLevel() === 'full';
  const data = positions.map((p) => ({ ...p, name: p.understaffed ? `${p.label} ⚠` : p.label }));
  return (
    <>
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -24 }} barCategoryGap="28%" title="Joueurs disponibles par poste (flèches gauche et droite pour parcourir les valeurs)">
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="name" {...axis} interval={0} />
            <YAxis allowDecimals={false} {...axis} />
            <Tooltip {...tooltipStyle} formatter={(v, n) => [`${String(v)} joueur${Number(v) > 1 ? 's' : ''}`, n]} />
            <Legend iconType="circle" itemSorter="dataKey" wrapperStyle={{ fontSize: 12 }}
              formatter={(v) => <span style={{ color: 'var(--muted-foreground)' }}>{v}</span>} />
            <ReferenceLine y={min} stroke="var(--muted-foreground)" strokeDasharray="4 4" />
            <Bar dataKey="main" name="Poste principal" stackId="p" fill="var(--chart-1)" stroke="var(--card)" strokeWidth={2} isAnimationActive={animate} />
            <Bar dataKey="versatile" name="Polyvalents" stackId="p" fill="var(--chart-2)" stroke="var(--card)" strokeWidth={2} radius={[4, 4, 0, 0]} isAnimationActive={animate} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="sr-only"><table>
        <caption>Joueurs disponibles par poste (minimum {min} au poste principal)</caption>
        <thead><tr><th>Poste</th><th>Poste principal</th><th>Polyvalents</th><th>Sous-effectif</th></tr></thead>
        <tbody>
          {positions.map((p) => <tr key={p.code}><td>{p.label}</td><td>{p.main}</td><td>{p.versatile}</td><td>{p.understaffed ? 'oui' : 'non'}</td></tr>)}
        </tbody>
      </table></div>
    </>
  );
}

/** Progression : moyenne des évaluations (équipe : semaine par semaine ; joueur : à chaque évaluation). */
export function ProgressChart({ points }: { points: { date: string; value: number }[] }) {
  const animate = useAnimationLevel() === 'full';
  const values = points.map((p) => p.value);
  const data = points.map((p) => ({ week: new Date(`${p.date}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }), value: p.value }));
  // Graduations régulières par demi-point
  const lo = Math.floor((Math.min(...values) - 0.2) * 2) / 2;
  const hi = Math.ceil((Math.max(...values) + 0.2) * 2) / 2;
  const ticks = Array.from({ length: Math.round((hi - lo) * 2) + 1 }, (_, i) => lo + i / 2);
  return (
    <>
      <div className="h-40">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -24 }} title="Moyenne des évaluations (flèches gauche et droite pour parcourir les valeurs)">
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="week" {...axis} />
            <YAxis domain={[lo, hi]} ticks={ticks} tickFormatter={(v: number) => v.toFixed(1).replace('.', ',')} {...axis} />
            <Tooltip {...tooltipStyle} cursor={{ stroke: 'var(--muted-foreground)', strokeDasharray: '3 3' }}
              formatter={(v) => [Number(v).toFixed(1).replace('.', ','), 'Moyenne']} />
            <Line type="monotone" dataKey="value" stroke="var(--chart-1)" strokeWidth={2} dot={{ r: 4, fill: 'var(--chart-1)', stroke: 'var(--card)', strokeWidth: 2 }}
              activeDot={{ r: 6 }} isAnimationActive={animate} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="sr-only"><table>
        <caption>Moyenne des évaluations</caption>
        <tbody>{data.map((d) => <tr key={d.week}><th>{d.week}</th><td>{d.value}</td></tr>)}</tbody>
      </table></div>
    </>
  );
}
