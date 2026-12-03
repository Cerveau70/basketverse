import { ChartLine, Clapperboard, Dumbbell, FlaskConical, LayoutDashboard, Library, Presentation, Repeat, Settings, Trophy, Users, type LucideIcon } from 'lucide-react';
import type { Permission, TeamRole } from '@/api/types';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Droit renvoyé par le serveur pour afficher l'entrée (confort d'interface ; le serveur contrôle toujours). */
  permission?: Permission;
  /** Libellé alternatif pour le rôle joueur (espace personnel). */
  playerLabel?: string;
  section: 'main' | 'lab';
}

export const NAV: NavItem[] = [
  { to: '/', label: 'Tableau de bord', playerLabel: 'Mon espace', icon: LayoutDashboard, section: 'main' },
  { to: '/effectif', label: 'Effectif', icon: Users, permission: 'ROSTER_READ', section: 'main' },
  { to: '/tactique', label: 'Tableau tactique', icon: Presentation, permission: 'TACTICS_WRITE', section: 'main' },
  { to: '/bibliotheque', label: 'Systèmes de jeu', icon: Library, section: 'main' },
  { to: '/video', label: 'Analyse vidéo', icon: Clapperboard, section: 'main' },
  { to: '/entrainements', label: 'Entraînements', playerLabel: 'Mes exercices', icon: Dumbbell, section: 'main' },
  { to: '/matchs', label: 'Matchs', icon: Trophy, permission: 'ROSTER_READ', section: 'main' },
  { to: '/rotations', label: 'Rotations', icon: Repeat, permission: 'ROSTER_READ', section: 'main' },
  { to: '/suivi', label: 'Suivi des joueurs', playerLabel: 'Ma progression', icon: ChartLine, section: 'main' },
  { to: '/parametres', label: 'Paramètres', icon: Settings, section: 'main' },
  { to: '/prototypes/video', label: 'Prototypes J0', icon: FlaskConical, section: 'lab' },
];

export function navLabel(item: NavItem, role: TeamRole | null | undefined): string {
  return role === 'PLAYER' && item.playerLabel ? item.playerLabel : item.label;
}

/** Libellés du fil d'Ariane (§12). */
export const CRUMBS: Record<string, string> = {
  '': 'Accueil',
  effectif: 'Effectif',
  tactique: 'Tableau tactique',
  bibliotheque: 'Systèmes de jeu',
  video: 'Analyse vidéo',
  entrainements: 'Entraînements',
  matchs: 'Matchs',
  rotations: 'Rotations',
  suivi: 'Suivi',
  parametres: 'Paramètres',
  prototypes: 'Prototypes J0',
  scene: 'Scène 3D',
  pont: 'Pont',
};
