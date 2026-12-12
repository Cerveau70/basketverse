/**
 * Bandeau du tableau de bord : match joué en 3D en arrière-plan, équipe, bilan et compte à rebours du prochain match.
 * La scène est chargée à la demande, suspendue hors de l'écran, et remplacée par un fond uni sans WebGL.
 */
import { CalendarDays, MapPin, Repeat, Ticket } from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import type { DashboardView } from '@/api/types';
import { TeamCrest } from '@/components/sport/TeamCrest';
import { Button } from '@/components/ui/button';
import { useSceneQuality } from '@/theme/motion';
import { FormBadges, streakText, type TeamIdentity } from '../games/MatchCard';
import type { Season } from '../games/matchApi';
import { formBefore, recordText } from '../games/matchInsights';
import { frDay, frTime } from '../training/trainingApi';

const CourtScene = lazy(() => import('@/landing/CourtScene'));

function Scene() {
  const quality = useSceneQuality();
  const progress = useRef(0.4);
  const box = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    if (!box.current) return;
    const o = new IntersectionObserver(([e]) => setVisible(e?.isIntersecting ?? true));
    o.observe(box.current);
    return () => o.disconnect();
  }, []);
  return (
    <div ref={box} className="absolute inset-0" aria-hidden="true">
      {quality !== 'off' && <Suspense fallback={null}><CourtScene quality={quality} progressRef={progress} cinematic active={visible} /></Suspense>}
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(100deg,#0a1a38_0%,rgba(13,38,92,0.88)_32%,rgba(13,38,92,0.2)_62%,rgba(201,8,42,0.38)_100%)]" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#0a1a38] to-transparent" />
    </div>
  );
}

function useCountdown(target: Date | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (!target) return null;
  const s = Math.floor((target.getTime() - now) / 1000);
  if (s <= 0) return null;
  return [['jours', Math.floor(s / 86400)], ['heures', Math.floor(s / 3600) % 24], ['min', Math.floor(s / 60) % 60], ['s', s % 60]] as const;
}

export function DashboardHero({ team, greeting, role, subtitle, season, next }: {
  team: TeamIdentity; greeting: string; role: string | null; subtitle: string; season: Season | null; next: DashboardView['nextGame'];
}) {
  const form = season ? formBefore(season.games, null) : [];
  const start = next?.startTime ? new Date(`${next.date}T${next.startTime.slice(0, 5)}:00`) : null;
  const left = useCountdown(start);
  return (
    <section data-theme="dark" aria-label={`${team.name}, vue d'ensemble`} className="bv-enter relative mb-5 overflow-hidden rounded-2xl bg-[#0a1a38] text-white shadow-xl">
      <Scene />
      <div className="relative grid min-h-[22rem] grid-cols-[minmax(0,1fr)] content-between gap-6 p-5 sm:p-8 lg:grid-cols-[minmax(0,1fr)_21rem] lg:content-stretch">
        <div className="flex flex-col justify-between gap-6">
          <div>
            <p className="text-sm font-semibold text-white/80">{greeting}{role && <span className="ml-2 rounded bg-nba-red px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-white">{role}</span>}</p>
            <div className="mt-3 flex items-center gap-4">
              <TeamCrest name={team.name} accent={team.accent} logoUrl={team.logoUrl} className="bv-float size-20 drop-shadow-[0_12px_24px_rgba(0,0,0,0.5)] sm:size-28" />
              <div className="min-w-0">
                <h1 className="text-3xl font-black uppercase leading-[0.95] tracking-tight drop-shadow-lg sm:text-5xl">{team.name}</h1>
                <p className="mt-2 text-sm text-white/75">{subtitle}</p>
              </div>
            </div>
          </div>
          {season && (
            <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
              <p><span className="block text-xs font-bold uppercase tracking-widest text-white/70">Bilan</span><span className="text-5xl font-black tabular-nums tracking-tight">{recordText(season.record)}</span></p>
              <div className="pb-1.5"><FormBadges outcomes={form} className="[&>span]:text-white" />{streakText(form) && <p className="mt-1 text-xs text-white/75">{streakText(form)}</p>}</div>
            </div>
          )}
        </div>

        <div className="self-end rounded-xl border border-white/15 bg-[#0a1a38]/80 p-5 backdrop-blur-md">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-white/75"><Ticket className="size-4" aria-hidden="true" />Prochain match</p>
          {next ? (
            <>
              <div className="mt-3 flex items-center gap-3">
                <TeamCrest name={next.opponent} className="size-12" />
                <div className="min-w-0"><p className="text-xs text-white/70">{next.home ? 'Reçoit' : 'Se déplace chez'}</p><p className="truncate text-lg font-black leading-tight">{next.opponent}</p></div>
              </div>
              <p className="mt-3 flex items-center gap-2 text-sm text-white/85"><CalendarDays className="size-4" aria-hidden="true" />{frDay(next.date, { weekday: 'long', day: 'numeric', month: 'short' })}{next.startTime ? ` · ${frTime(next.startTime)}` : ''}</p>
              {next.place && <p className="mt-1 flex items-center gap-2 text-sm text-white/85"><MapPin className="size-4 shrink-0" aria-hidden="true" /><span className="truncate">{next.place}</span></p>}
              {left && (
                <div className="mt-4 grid grid-cols-4 gap-2 text-center" role="timer" aria-label="Temps avant le match">
                  {left.map(([label, v]) => <div key={label} className="rounded-md bg-white/10 py-1.5"><p className="text-xl font-black tabular-nums">{String(v).padStart(2, '0')}</p><p className="text-[10px] uppercase text-white/70">{label}</p></div>)}
                </div>
              )}
              <Button asChild size="sm" className="mt-4 w-full bg-nba-red text-white hover:bg-nba-red/90"><Link to={`/rotations/${next.id}`}><Repeat />{next.hasRotation ? 'Voir la rotation' : 'Préparer la rotation'}</Link></Button>
            </>
          ) : <p className="mt-3 text-sm text-white/75">Aucun match programmé.</p>}
        </div>
      </div>
      <div aria-hidden="true" className="relative flex h-1.5"><span className="flex-1 bg-nba-blue" /><span className="flex-1 bg-white" /><span className="flex-1 bg-nba-red" /></div>
    </section>
  );
}
