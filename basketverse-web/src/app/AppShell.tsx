import { ChevronRight, LogOut, Moon, PanelLeft, Sun, UserRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { startVideoImport } from '@/native/videoImports';
import { bridge } from '@/bridge/client';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { ROLE_LABELS, useCurrentTeam, useSession } from '@/auth/session';
import { cn } from '@/lib/utils';
import { usePreferences } from '@/theme/preferences';
import { CRUMBS, NAV, navLabel } from './navigation';

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('');
}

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
  const location = useLocation();

  const items = NAV.filter((n) => !n.permission || can(n.permission) || user?.admin);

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
          if (!location.pathname.startsWith('/prototypes/video') && location.pathname !== '/video') navigate('/video');
          void startVideoImport();
        }
      }),
    [items, navigate, location.pathname],
  );
  const segments = location.pathname.split('/').filter(Boolean);

  return (
    <div className="flex h-full">
      <a href="#contenu" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground">
        Aller au contenu
      </a>

      {/* Barre latérale persistante (§12) */}
      <aside className={cn('flex shrink-0 flex-col border-r bg-sidebar transition-[width] duration-200', collapsed ? 'w-16' : 'w-64')} aria-label="Navigation principale">
        <div className="flex h-14 items-center gap-2.5 border-b px-4">
          <span className="size-6 shrink-0 rounded-full bg-primary shadow-[inset_-4px_-3px_0_rgba(0,0,0,0.25)]" aria-hidden="true" />
          {!collapsed && <span className="font-extrabold tracking-[0.08em]">BASKETVERSE</span>}
        </div>

        {!collapsed && teams.length > 0 && (
          <div className="border-b p-3">
            <label htmlFor="team-select" className="mb-1 block text-xs text-muted-foreground">Équipe</label>
            <select
              id="team-select"
              value={team?.id ?? ''}
              onChange={(e) => selectTeam(e.target.value)}
              className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
            >
              {teams.map((t) => <option key={t.id} value={t.id}>{t.name}{t.category ? ` · ${t.category}` : ''}</option>)}
            </select>
            {team?.role && <p className="mt-1.5 text-xs text-primary">{ROLE_LABELS[team.role]}</p>}
          </div>
        )}

        <nav className="flex-1 overflow-y-auto p-2">
          {(['main', 'lab'] as const).map((section) => (
            <ul key={section} className={cn('space-y-0.5', section === 'lab' && 'mt-4 border-t pt-4')}>
              {section === 'lab' && !collapsed && <li className="px-3 pb-1 text-xs uppercase tracking-wide text-muted-foreground">Laboratoire</li>}
              {items.filter((i) => i.section === section).map((item) => {
                const label = navLabel(item, team?.role);
                const link = (
                  <NavLink
                    to={item.to}
                    end={item.to === '/'}
                    className={({ isActive }) =>
                      cn(
                        'flex h-9 items-center gap-3 rounded-md px-3 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground',
                        isActive && 'bg-primary/10 font-medium text-primary hover:bg-primary/15 hover:text-primary',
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
        <header className="flex h-14 shrink-0 items-center gap-3 border-b px-4">
          <Button variant="ghost" size="icon" onClick={() => setCollapsed((c) => !c)} aria-label={collapsed ? 'Déplier le menu' : 'Replier le menu'} aria-expanded={!collapsed}>
            <PanelLeft />
          </Button>

          {/* Fil d'Ariane (§12) */}
          <nav aria-label="Fil d'Ariane" className="min-w-0 flex-1">
            <ol className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <li><Link to="/" className="hover:text-foreground">{team?.name ?? 'BASKETVERSE'}</Link></li>
              {segments.map((seg, i) => (
                <li key={seg + i} className="flex items-center gap-1.5">
                  <ChevronRight className="size-3.5" aria-hidden="true" />
                  {i === segments.length - 1
                    ? <span aria-current="page" className="text-foreground">{CRUMBS[seg] ?? seg}</span>
                    : <Link to={`/${segments.slice(0, i + 1).join('/')}`} className="hover:text-foreground">{CRUMBS[seg] ?? seg}</Link>}
                </li>
              ))}
            </ol>
          </nav>

          <Button variant="ghost" size="icon" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={theme === 'dark' ? 'Passer au thème clair' : 'Passer au thème sombre'}>
            {theme === 'dark' ? <Sun /> : <Moon />}
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="flex items-center gap-2 rounded-full focus-visible:outline-2 focus-visible:outline-ring cursor-pointer" aria-label="Menu du compte">
                <Avatar><AvatarFallback>{initials(user?.displayName ?? '?')}</AvatarFallback></Avatar>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>
                <span className="block font-medium text-foreground">{user?.displayName}</span>
                <span className="block">{user?.email}</span>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild><Link to="/parametres"><UserRound />Paramètres</Link></DropdownMenuItem>
              <DropdownMenuItem onSelect={() => { navigate('/connexion', { replace: true }); void logout(); }}><LogOut />Se déconnecter</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>

        <main id="contenu" className="min-h-0 flex-1 overflow-y-auto p-6" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
