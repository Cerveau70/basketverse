import { ChevronRight, Compass, LogOut, Moon, PanelLeft, Sun, UserRound, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useState } from 'react';
import { startVideoImport } from '@/native/videoImports';
import { bridge } from '@/bridge/client';
import { motion } from 'motion/react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useAnimationLevel } from '@/theme/motion';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useCurrentTeam, useSession } from '@/auth/session';
import { useIdentity } from '@/auth/useIdentity';
import { BrandLogo } from '@/components/brand/BrandLogo';
import { TeamCrest } from '@/components/sport/TeamCrest';
import { inkFor } from '@/lib/crest';
import { useTeamLogo } from '@/components/sport/useTeamLogo';
import { cn } from '@/lib/utils';
import { usePreferences } from '@/theme/preferences';
import { CRUMBS, navLabel, visibleNav } from './navigation';
import { TourOverlay } from '@/tour/TourOverlay';
import { useTourLauncher } from '@/tour/useTourLauncher';
import { playSound } from '@/theme/sounds';

export function AppShell() {
  // Replié par défaut sur tablette (≥ 768 px, NF-02)
  const [collapsed, setCollapsed] = useState(() => typeof window !== 'undefined' && window.innerWidth < 1024);
  const navigate = useNavigate();
  const { team, can } = useCurrentTeam();
  const user = useSession((s) => s.user);
  const teams = useSession((s) => s.teams);
  const selectTeam = useSession((s) => s.selectTeam);
  const logout = useSession((s) => s.logout);
  const theme = usePreferences((s) => s.theme);
  const setTheme = usePreferences((s) => s.setTheme);
  const sounds = usePreferences((s) => s.sounds);
  const setSounds = usePreferences((s) => s.setSounds);
  const me = useIdentity();
  const location = useLocation();
  const animations = useAnimationLevel();
  const launchTour = useTourLauncher();

  const items = visibleNav({ can, admin: !!user?.admin, modules: team?.app?.modules });
  const accent = team?.app?.accentColor;
  const logoUrl = useTeamLogo(team);

  // Application générée : sa couleur d'accent remplace le bleu, fenêtres et menus compris (F-GEN-04)
  useEffect(() => {
    if (!accent) return;
    const root = document.documentElement;
    root.style.setProperty('--app-accent', accent);
    root.style.setProperty('--app-accent-ink', inkFor(accent));
    root.dataset.appAccent = '';
    return () => {
      root.style.removeProperty('--app-accent');
      root.style.removeProperty('--app-accent-ink');
      delete root.dataset.appAccent;
    };
  }, [accent]);

  // Menu natif « Aller à » (Ctrl+1…9) : seules les destinations visibles pour ce rôle sont acceptées.
  useEffect(
    () =>
      bridge.onEvent((e) => {
        // Clic sur une notification « vidéo prête » : retour au module vidéo.
        if (e.type === 'notify.clicked') {
          navigate('/video');
          return;
        }
        if (e.type !== 'system.event' || e.payload.type !== 'shortcut') return;
        const shortcut = String(e.payload.shortcut ?? '');
        if (shortcut.startsWith('navigate:')) {
          const route = shortcut.slice('navigate:'.length);
          if (items.some((i) => i.to === route)) navigate(route);
        } else if (shortcut === 'import-video') {
          // Fichier › Importer une vidéo (Ctrl+O) : depuis n'importe quel écran, puis ouverture du module vidéo.
          if (location.pathname !== '/video') navigate('/video');
          void startVideoImport();
        }
      }),
    [items, navigate, location.pathname],
  );
  const segments = location.pathname.split('/').filter(Boolean);
  // Identifiant technique (fiche joueur…) : libellé lisible dans le fil d'Ariane
  const crumb = (seg: string, i: number) =>
    CRUMBS[seg] ?? (/^[0-9a-f-]{36}$/.test(seg) ? (segments[i - 1] === 'effectif' ? 'Fiche joueur' : segments[i - 1] === 'tactique' ? 'Système' : segments[i - 1] === 'video' ? 'Analyse' : segments[i - 1] === 'parcours' ? 'Parcours' : segments[i - 1] === 'suivi' ? 'Joueur' : segments[i - 1] === 'rotations' || segments[i - 1] === 'matchs' ? 'Match' : 'Détail') : seg);

  return (
    <div className="flex h-full">
      <a href="#contenu" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground">
        Aller au contenu
      </a>

      {/* Barre latérale persistante (§12) */}
      <aside data-theme="dark" className={cn('flex shrink-0 flex-col border-r bg-sidebar text-foreground transition-[width] duration-200', collapsed ? 'w-16' : 'w-64')} aria-label="Navigation principale">
        <div className={cn('flex h-14 items-center gap-2 border-b', collapsed ? 'justify-center px-1' : 'px-3')}>
          {/* Application générée : son blason ; sinon l'emblème BASKETVERSE */}
          {team?.app
            ? <TeamCrest name={team.app.name} accent={accent} logoUrl={logoUrl} className="size-8" />
            : <BrandLogo decorative className={collapsed ? 'h-8' : 'h-11'} />}
          {!collapsed && (team?.app
            ? <span className="min-w-0 truncate font-extrabold tracking-[0.04em]" title={`Application générée par BASKETVERSE · ${team.sport.name}`}>{team.app.name}</span>
            : <span className="font-extrabold tracking-[0.08em]">BASKETVERSE</span>)}
        </div>

        {!collapsed && teams.length > 0 && (
          <div className="border-b p-3" data-tour="team">
            <label htmlFor="team-select" className="mb-1 block text-xs text-muted-foreground">Équipe</label>
            <div className="flex items-center gap-2">
            {team && !team.app && <TeamCrest name={team.name} logoUrl={logoUrl} className="size-9" />}
            <select
              id="team-select"
              value={team?.id ?? ''}
              onChange={(e) => selectTeam(e.target.value)}
              className="h-9 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm"
            >
              {teams.map((t) => <option key={t.id} value={t.id}>{t.name}{t.category ? ` · ${t.category}` : ''}</option>)}
            </select>
            </div>
            <p className="mt-1.5 text-xs text-primary">{me.role}</p>
          </div>
        )}

        <nav className="flex-1 overflow-y-auto p-2">
          {(['main', 'tools'] as const).map((section) => (
            <ul key={section} className={cn('space-y-0.5', section === 'tools' && 'mt-4 border-t pt-4')}>
              {items.filter((i) => i.section === section).map((item) => {
                const label = navLabel(item, team?.role);
                const link = (
                  <NavLink
                    to={item.to}
                    end={item.to === '/'}
                    data-tour={`nav:${item.to}`}
                    onClick={() => playSound('tap')}
                    className={({ isActive }) =>
                      cn(
                        'relative flex h-10 items-center gap-3 rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground',
                        isActive && 'bg-nba-blue font-semibold text-white hover:bg-nba-blue hover:text-white before:absolute before:inset-y-1.5 before:left-0 before:w-1 before:rounded-full before:bg-nba-red',
                        collapsed && 'justify-center px-0',
                      )
                    }
                  >
                    <item.icon className="size-4 shrink-0" aria-hidden="true" />
                    {collapsed ? <span className="sr-only">{label}</span> : label}
                  </NavLink>
                );
                return (
                  <li key={item.to}>
                    {collapsed ? (
                      <Tooltip>
                        <TooltipTrigger asChild>{link}</TooltipTrigger>
                        <TooltipContent side="right">{label}</TooltipContent>
                      </Tooltip>
                    ) : link}
                  </li>
                );
              })}
            </ul>
          ))}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header data-theme="dark" className="relative flex h-14 shrink-0 items-center gap-3 bg-nba-blue px-4 text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:bg-nba-red [--muted-foreground:#cfdaf0] [--accent:#2a57ab]">
          <Button variant="ghost" size="icon" onClick={() => setCollapsed((c) => !c)} aria-label={collapsed ? 'Déplier le menu' : 'Replier le menu'} aria-expanded={!collapsed}>
            <PanelLeft />
          </Button>

          {/* Fil d'Ariane (§12) */}
          <nav aria-label="Fil d'Ariane" className="min-w-0 flex-1">
            <ol className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <li className="hidden sm:block"><Link to="/" className="hover:text-foreground">{team?.name ?? 'BASKETVERSE'}</Link></li>
              {segments.map((seg, i) => (
                <li key={seg + i} className={cn('flex items-center gap-1.5', i < segments.length - 1 && 'max-sm:hidden')}>
                  <ChevronRight className="size-3.5 max-sm:hidden" aria-hidden="true" />
                  {i === segments.length - 1
                    ? <span aria-current="page" className="text-foreground">{crumb(seg, i)}</span>
                    : <Link to={`/${segments.slice(0, i + 1).join('/')}`} className="hover:text-foreground">{crumb(seg, i)}</Link>}
                </li>
              ))}
            </ol>
          </nav>

          {/* Retours sonores d'interface (F-IMM-04) : sifflet, rebond, validation ; désactivés par défaut */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" aria-pressed={sounds} aria-label={sounds ? 'Couper les sons d\'interface' : 'Activer les sons d\'interface'}
                onClick={() => { const next = !sounds; setSounds(next); if (next) playSound('whistle', true); }}>
                {sounds ? <Volume2 /> : <VolumeX />}
              </Button>
            </TooltipTrigger>
            <TooltipContent>{sounds ? 'Sons activés' : 'Sons coupés'}</TooltipContent>
          </Tooltip>

          <Button variant="ghost" size="icon" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={theme === 'dark' ? 'Passer au thème clair' : 'Passer au thème sombre'}>
            {theme === 'dark' ? <Sun /> : <Moon />}
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button data-tour="account" className="flex items-center gap-2.5 rounded-full py-1 pl-1 pr-1 text-left focus-visible:outline-2 focus-visible:outline-ring cursor-pointer hover:bg-accent md:pr-3" aria-label={`Menu du compte : ${me.name}, ${me.role}`}>
                <Avatar className="ring-2 ring-nba-red"><AvatarFallback className="bg-white font-bold text-nba-blue">{me.initials}</AvatarFallback></Avatar>
                <span className="hidden min-w-0 leading-tight md:block" aria-hidden="true">
                  <span className="block max-w-40 truncate text-sm font-medium">{me.name}</span>
                  <span className="block max-w-40 truncate text-xs text-muted-foreground">{me.role}</span>
                </span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>
                <span className="block font-medium text-foreground">{me.name}</span>
                <span className="block text-primary">{me.role}{me.note && me.note.toLowerCase() !== me.role.toLowerCase() ? ` · ${me.note}` : ''}</span>
                <span className="block">{me.email}</span>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild><Link to="/parametres"><UserRound />Paramètres</Link></DropdownMenuItem>
              <DropdownMenuItem onSelect={launchTour}><Compass />Visite guidée</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => { navigate('/connexion', { replace: true }); void logout(); }}><LogOut />Se déconnecter</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>

        <main id="contenu" className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden p-6" tabIndex={-1}>
          {/* Transition entre modules (Motion, F-IMM-01) ; supprimée en mode réduit ou dégradé (F-IMM-05). */}
          <motion.div
            key={location.pathname.split('/')[1] ?? ''}
            initial={animations === 'full' ? { opacity: 0, y: 8 } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
          >
            <Outlet />
          </motion.div>
        </main>
      </div>
      <TourOverlay />
    </div>
  );
}
