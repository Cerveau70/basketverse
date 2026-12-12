/**
 * Graphiques du suivi (F-SUI-02, Recharts) : radar des compétences d'une famille (note actuelle et précédente)
 * et courbe de progression par évaluation. Tableaux équivalents pour les lecteurs d'écran.
 */
import { CartesianGrid, Legend, Line, LineChart, PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAnimationLevel } from '@/theme/motion';
import { axis, tooltipStyle } from '../dashboard/charts';
import { fr1, frDate, type CategoryView, type Rating, type SeriesPoint } from './progressApi';

const COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--success)', 'var(--warning)', '#a855f7', '#ec4899'];

export function SkillRadar({ category, rating }: { category: CategoryView; rating: Rating }) {
  const animate = useAnimationLevel() === 'full';
  const data = category.skills.map((s) => ({ skill: s.label, current: s.current ?? 0, previous: s.previous ?? s.current ?? 0 }));
  const hasPrevious = category.skills.some((s) => s.previous != null);
  return (
    <>
      <div className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          <RadarChart data={data} outerRadius="72%" title={`${category.label} : note actuelle et précédente (flèches gauche et droite pour parcourir les valeurs)`}>
            <PolarGrid stroke="var(--border)" />
            <PolarAngleAxis dataKey="skill" tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }} />
            <PolarRadiusAxis domain={[rating.min, rating.max]} tickCount={Math.min(6, rating.max - rating.min + 1)} tick={false} axisLine={false} />
            {hasPrevious && <Radar name="Évaluation précédente" dataKey="previous" stroke="var(--chart-2)" fill="var(--chart-2)" fillOpacity={0.12} strokeDasharray="4 3" isAnimationActive={animate} />}
            <Radar name="Dernière évaluation" dataKey="current" stroke="var(--chart-1)" fill="var(--chart-1)" fillOpacity={0.3} isAnimationActive={animate} />
            <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} formatter={(v) => <span style={{ color: 'var(--muted-foreground)' }}>{v}</span>} />
            <Tooltip {...tooltipStyle} />
          </RadarChart>
        </ResponsiveContainer>
      </div>
      <div className="sr-only"><table>
        <caption>{category.label} : note actuelle et précédente</caption>
        <thead><tr><th>Compétence</th><th>Actuelle</th><th>Précédente</th></tr></thead>
        <tbody>{category.skills.map((s) => <tr key={s.code}><td>{s.label}</td><td>{s.current ?? '—'}</td><td>{s.previous ?? '—'}</td></tr>)}</tbody>
      </table></div>
    </>
  );
}

export function ProgressLines({ series, categories, rating, height = 'h-64', overallOnly = false }: {
  series: SeriesPoint[]; categories: { code: string; label: string }[]; rating: Rating; height?: string; overallOnly?: boolean;
}) {
  const animate = useAnimationLevel() === 'full';
  const data = series.map((p) => ({ date: frDate(p.date, { day: 'numeric', month: 'short' }), overall: p.overall, ...p.categories }));
  const values = series.flatMap((p) => [p.overall, ...Object.values(p.categories)]);
  const lo = Math.max(rating.min, Math.floor(Math.min(...values, rating.threshold) - 1));
  const hi = Math.min(rating.max, Math.ceil(Math.max(...values) + 1));
  return (
    <>
      <div className={height}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -20 }} title="Évolution des notes par catégorie (flèches gauche et droite pour parcourir les valeurs)">
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="date" {...axis} />
            <YAxis domain={[lo, hi]} allowDecimals={false} {...axis} />
            <ReferenceLine y={rating.threshold} stroke="var(--warning)" strokeDasharray="4 4" />
            <Tooltip {...tooltipStyle} cursor={{ stroke: 'var(--muted-foreground)', strokeDasharray: '3 3' }} formatter={(v, n) => [fr1(Number(v)), n]} />
            {!overallOnly && <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} formatter={(v) => <span style={{ color: 'var(--muted-foreground)' }}>{v}</span>} />}
            <Line type="monotone" dataKey="overall" name="Moyenne générale" stroke="var(--foreground)" strokeWidth={2.5} dot={{ r: 4 }} isAnimationActive={animate} />
            {!overallOnly && categories.map((c, i) => (
              <Line key={c.code} type="monotone" dataKey={c.code} name={c.label} stroke={COLORS[i % COLORS.length] ?? "var(--chart-1)"} strokeWidth={1.5} dot={{ r: 3 }} connectNulls isAnimationActive={animate} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="sr-only"><table>
        <caption>Progression par évaluation</caption>
        <thead><tr><th>Date</th><th>Moyenne générale</th>{categories.map((c) => <th key={c.code}>{c.label}</th>)}</tr></thead>
        <tbody>{series.map((p) => <tr key={p.date}><td>{p.date}</td><td>{fr1(p.overall)}</td>{categories.map((c) => <td key={c.code}>{fr1(p.categories[c.code])}</td>)}</tr>)}</tbody>
      </table></div>
    </>
  );
}
