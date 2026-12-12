/**
 * Schéma de jeu sur le parquet en perspective, lu par le même moteur que le tableau tactique.
 * À l'arrêt : le diagramme du premier temps (positions et tracés, comme dans un playbook). En lecture : la séquence en boucle.
 * Conventions : trait plein = déplacement, zigzag = dribble, pointillé = passe, barre = écran.
 */
import { useEffect, useId, useMemo, useState } from 'react';
import type { CourtMode } from '@/engine/tactic/court';
import { isZone, type FieldSpec, type TacticDrawing, type TacticStep } from '@/engine/tactic/model';
import { partialPath, screenBar, zigzag } from '@/engine/tactic/paths';
import { denseOf, frameAt, locate, totalDuration } from '@/engine/tactic/playback';
import { useAnimationLevel } from '@/theme/motion';
import { CourtStage } from './CourtStage';
import { projector, toPath, type Projector } from './courtProjection';

const project2 = (pts: readonly number[], p: Projector) => {
  const out = [];
  for (let i = 0; i + 1 < pts.length; i += 2) out.push(p(pts[i]!, pts[i + 1]!));
  return toPath(out);
};

function Drawing({ d, reveal, field, p, marker }: { d: TacticDrawing; reveal: number; field: FieldSpec; p: Projector; marker: string }) {
  if (d.type === 'TEXT') {
    const at = p(d.points[0] ?? 0.5, d.points[1] ?? 0.5);
    return <text x={at.x} y={at.y} fontSize="10" fontWeight="700" textAnchor="middle" fill="#0b1a33" stroke="#fff" strokeWidth="2.5" paintOrder="stroke">{d.text}</text>;
  }
  if (reveal <= 0.02) return null;
  const path = partialPath(denseOf(d.points, field), reveal, field);
  if (path.length < 4) return null;
  const pass = d.type === 'PASS';
  const line = d.type === 'DRIBBLE' ? zigzag(path, field) : path;
  const color = pass ? '#c9082a' : '#0b1a33';
  return (
    <>
      <path d={project2(line, p)} fill="none" stroke="#fff" strokeOpacity="0.75" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <path d={project2(line, p)} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" strokeDasharray={pass ? '5 4' : undefined}
        markerEnd={d.type === 'SCREEN' ? undefined : `url(#${marker}${pass ? 'p' : 'm'})`} />
      {d.type === 'SCREEN' && reveal > 0.9 && <path d={project2(screenBar(path, field, 0.7), p)} stroke={color} strokeWidth="3.2" strokeLinecap="round" />}
    </>
  );
}

export function PlayDiagram({ steps, field, mode, playing = false, className, label }: {
  steps: readonly TacticStep[]; field: FieldSpec; mode: CourtMode; playing?: boolean; className?: string | undefined; label?: string | undefined;
}) {
  const marker = useId().replace(/:/g, '');
  const animate = useAnimationLevel() === 'full' && playing;
  const p = useMemo(() => projector(mode), [mode]);
  const total = totalDuration(steps);
  const [ms, setMs] = useState(0);
  useEffect(() => {
    if (!animate || !total) {
      setMs(0);
      return;
    }
    let raf = 0;
    let shown = 0;
    const start = performance.now();
    const tick = (t: number) => {
      // 30 images par seconde suffisent ; une seconde de pause avant de reprendre la boucle
      if (t - shown > 32) {
        shown = t;
        setMs(Math.min(total, (t - start) % (total + 1000)));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [animate, total]);

  if (steps.length === 0) return <CourtStage field={field} mode={mode} className={className} label={label} />;
  // À l'arrêt : le premier temps qui comporte des tracés
  const still = Math.max(0, steps.findIndex((s) => s.drawings.length > 0));
  const at = animate ? (ms >= total ? { index: steps.length - 1, u: 1 } : locate(steps, ms)) : { index: still, u: 0 };
  const step = steps[at.index]!;
  const frame = frameAt(step, steps[at.index + 1], at.u, field);
  const people = frame.elements.filter((e) => !isZone(e.type)).map((e) => ({ e, at: p(e.x, e.y) })).sort((a, b) => Number(a.e.type === 'BALL') - Number(b.e.type === 'BALL') || a.at.y - b.at.y);
  return (
    <CourtStage field={field} mode={mode} className={className} label={label}>
      <defs>
        {([['m', '#0b1a33'], ['p', '#c9082a']] as const).map(([k, c]) => (
          <marker key={k} id={`${marker}${k}`} viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4.5" markerHeight="4.5" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 Z" fill={c} /></marker>
        ))}
      </defs>
      {frame.elements.filter((e) => isZone(e.type)).map((e) => {
        const w = (e.w ?? 0.1) / 2;
        const h = (e.h ?? 0.15) / 2;
        return <path key={e.id} d={toPath([p(e.x - w, e.y - h), p(e.x + w, e.y - h), p(e.x + w, e.y + h), p(e.x - w, e.y + h)], true)} fill={e.type === 'ZONE_SHOT' ? '#c9082a' : '#5b9bff'} fillOpacity="0.28" stroke="#fff" strokeOpacity="0.6" />;
      })}
      {step.drawings.map((d) => <Drawing key={d.id} d={d} reveal={animate ? frame.reveal[d.id] ?? 1 : 1} field={field} p={p} marker={marker} />)}
      {people.map(({ e, at: q }) => {
        if (e.type === 'BALL') {
          return (
            <g key={e.id} transform={`translate(${q.x} ${q.y - 5 * q.s})`}>
              <circle r={5.2 * q.s + 0.6} fill="#ff7a00" stroke="#3a1c00" strokeWidth="0.9" /><path d={`M${-5 * q.s} 0 H${5 * q.s} M0 ${-5 * q.s} V${5 * q.s}`} stroke="#3a1c00" strokeWidth="0.7" />
            </g>
          );
        }
        if (e.type === 'CONE') return <path key={e.id} d={`M${q.x - 4} ${q.y} L${q.x} ${q.y - 9} L${q.x + 4} ${q.y} Z`} fill="#ff7a00" stroke="#fff" strokeWidth="0.8" />;
        const r = 10.5 * q.s + 1.5;
        const us = e.type === 'PLAYER';
        return (
          <g key={e.id} transform={`translate(${q.x} ${q.y})`}>
            <ellipse cx="0" cy={r * 0.55} rx={r} ry={r * 0.42} fill="#000" opacity="0.28" />
            <circle cy={-r * 0.3} r={r} fill={us ? '#17408b' : '#c9082a'} stroke="#fff" strokeWidth="1.8" />
            <text y={-r * 0.3} textAnchor="middle" dominantBaseline="central" fontSize={r * 1.05} fontWeight="800" fill="#fff">{e.label ?? ''}</text>
          </g>
        );
      })}
    </CourtStage>
  );
}
