import { createHashRouter } from 'react-router';
import { DashboardPage } from '@/pages/DashboardPage';
import { LoginPage } from '@/pages/LoginPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { AppShell } from './AppShell';
import { RequireAuth } from './RequireAuth';

/** Chargement à la demande de chaque module (ouverture d'un module < 2 s, NF-01). */
const page = <K extends string>(load: () => Promise<Record<K, React.ComponentType>>, name: K) =>
  async () => ({ Component: (await load())[name] });

/**
 * Routage par ancre (#/…) : identique en navigateur, dans JCEF et depuis un build servi
 * avec une base relative (§7.4), sans configuration côté serveur.
 */
export const router = createHashRouter([
  { path: '/connexion', element: <LoginPage /> },
  // Bancs d'essai J0 sans connexion ni backend (procédure J0, scripts/sync_check.py) — aucune donnée d'équipe
  {
    path: '/labo/:id',
    lazy: async () => {
      const { PrototypesPage } = await import('@/pages/PrototypesPage');
      return { Component: () => <div className="h-full p-4"><PrototypesPage base="/labo" /></div> };
    },
  },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AppShell />,
        children: [
          { index: true, element: <DashboardPage /> },
          { path: 'effectif', lazy: page(() => import('@/pages/RosterPage'), 'RosterPage') },
          { path: 'tactique', lazy: page(() => import('@/pages/TacticsPage'), 'TacticsPage') },
          { path: 'bibliotheque', lazy: page(() => import('@/pages/LibraryPage'), 'LibraryPage') },
          { path: 'video', lazy: page(() => import('@/pages/VideoPage'), 'VideoPage') },
          { path: 'entrainements', lazy: page(() => import('@/pages/TrainingPage'), 'TrainingPage') },
          { path: 'matchs', lazy: page(() => import('@/pages/MatchesPage'), 'MatchesPage') },
          { path: 'rotations', lazy: page(() => import('@/pages/RotationsPage'), 'RotationsPage') },
          { path: 'suivi', lazy: page(() => import('@/pages/ProgressPage'), 'ProgressPage') },
          { path: 'parametres', lazy: page(() => import('@/pages/SettingsPage'), 'SettingsPage') },
          { path: 'prototypes/:id', lazy: page(() => import('@/pages/PrototypesPage'), 'PrototypesPage') },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]);
