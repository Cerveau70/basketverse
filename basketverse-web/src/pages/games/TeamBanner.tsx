/** Bandeau de l'équipe en tête des matchs : blason, bilan, forme et moyennes de saison. */
import { TeamCrest } from '@/components/sport/TeamCrest';
import { cn } from '@/lib/utils';
import { fr1, pct, type Season } from './matchApi';
import { FormBadges, streakText, type TeamIdentity } from './MatchCard';
import { formBefore, recordText } from './matchInsights';

export function StatCell({ label, value, hint, className }: { label: string; value: string; hint?: string | undefined; className?: string | undefined }) {
  return (
    <div className={cn('flex flex-col items-center justify-center gap-0.5 px-3 py-3 text-center', className)}>
      <span className="text-[11px] font-semibold uppercase tracking-wider text-white/60">{label}</span>
      <span className="text-2xl font-black tabular-nums tracking-tight text-white">{value}</span>
      {hint && <span className="text-[11px] text-white/50">{hint}</span>}
    </div>
  );
}

export function TeamBanner({ team, subtitle, season }: { team: TeamIdentity; subtitle: string; season: Season | null }) {
  const form = season ? formBefore(season.games, null) : [];
  const a = season?.averages ?? {};
  return (
    <section data-theme="dark" aria-label={`Équipe ${team.name}`} className="relative mb-5 overflow-hidden rounded-xl border border-white/10 bg-[#071226] text-white">
      {/* Grand blason en filigrane, comme sur les pages d'équipe des ligues */}
      <div aria-hidden className="pointer-events-none absolute -right-10 -top-12 opacity-[0.07]"><TeamCrest name={team.name} accent={team.accent} logoUrl={team.logoUrl} title="" className="size-72" /></div>
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-1 bg-gradient-to-r from-nba-red via-white to-nba-blue" />
      <div className="relative flex flex-col gap-5 p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-4">
          <TeamCrest name={team.name} accent={team.accent} logoUrl={team.logoUrl} className="size-16 sm:size-20" />
          <div className="min-w-0">
            <h2 className="truncate text-2xl font-black uppercase tracking-tight sm:text-3xl">{team.name}</h2>
            <p className="text-sm text-white/70">
              <span className="font-semibold tabular-nums text-white">{season ? recordText(season.record) : '—'}</span> · {subtitle}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-white/60">
              <FormBadges outcomes={form} className="[&>span]:text-white" />
              {streakText(form) && <span>{streakText(form)}</span>}
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 divide-white/10 overflow-hidden rounded-lg border border-white/10 sm:grid-cols-5 sm:divide-x">
          <StatCell label="Points" value={fr1(season?.pointsFor)} hint="par match" />
          <StatCell label="Encaissés" value={fr1(season?.pointsAgainst)} hint="par match" />
          <StatCell label="Rebonds" value={fr1(a.reb)} hint="par match" />
          <StatCell label="Passes D." value={fr1(a.ast)} hint="par match" />
          <StatCell label="Tirs" value={pct(a.fg_pct)} hint="réussite" className="col-span-2 sm:col-span-1" />
        </div>
      </div>
    </section>
  );
}
