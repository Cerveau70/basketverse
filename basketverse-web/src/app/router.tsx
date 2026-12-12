import { createHashRouter } from 'react-router';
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
  // Page d'accueil publique (F-IMM-01) : chargée à la demande avec GSAP et la scène 3D
  { path: '/bienvenue', lazy: page(() => import('@/landing/LandingPage'), 'LandingPage') },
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
          { index: true, lazy: page(() => import('@/pages/DashboardPage'), 'DashboardPage') },
          { path: 'effectif', lazy: page(() => import('@/pages/RosterPage'), 'RosterPage') },
          { path: 'effectif/:playerId', lazy: page(() => import('@/pages/roster/PlayerPage'), 'PlayerPage') },
          { path: 'tactique', lazy: page(() => import('@/pages/TacticsPage'), 'TacticsPage') },
          { path: 'tactique/:tacticId', lazy: page(() => import('@/pages/TacticsPage'), 'TacticsPage') },
          { path: 'bibliotheque', lazy: page(() => import('@/pages/LibraryPage'), 'LibraryPage') },
          { path: 'video', lazy: page(() => import('@/pages/VideoPage'), 'VideoPage') },
          { path: 'video/:videoId', lazy: page(() => import('@/pages/video/VideoAnalysisPage'), 'VideoAnalysisPage') },
          { path: 'entrainements', lazy: page(() => import('@/pages/TrainingPage'), 'TrainingPage') },
          { path: 'entrainements/seance/:sessionId', lazy: page(() => import('@/pages/training/SessionEditorPage'), 'SessionEditorPage') },
          { path: 'parcours', lazy: page(() => import('@/pages/LearningPage'), 'LearningPage') },
          { path: 'parcours/:pathId', lazy: page(() => import('@/pages/learning/PathPlayerPage'), 'PathPlayerPage') },
          { path: 'parcours/:pathId/editer', lazy: page(() => import('@/pages/learning/PathEditorPage'), 'PathEditorPage') },
          { path: 'generateur', lazy: page(() => import('@/pages/GeneratorPage'), 'GeneratorPage') },
          { path: 'matchs', lazy: page(() => import('@/pages/MatchesPage'), 'MatchesPage') },
          { path: 'matchs/joueurs/:playerId', lazy: page(() => import('@/pages/games/PlayerProfilePage'), 'PlayerProfilePage') },
          { path: 'matchs/:gameId', lazy: page(() => import('@/pages/MatchDetailPage'), 'MatchDetailPage') },
          { path: 'rotations', lazy: page(() => import('@/pages/RotationsPage'), 'RotationsPage') },
          { path: 'rotations/:gameId', lazy: page(() => import('@/pages/RotationsPage'), 'RotationsPage') },
          { path: 'suivi', lazy: page(() => import('@/pages/ProgressPage'), 'ProgressPage') },
          { path: 'suivi/:playerId', lazy: page(() => import('@/pages/ProgressPage'), 'ProgressPage') },
          { path: 'parametres', lazy: page(() => import('@/pages/SettingsPage'), 'SettingsPage') },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]);
