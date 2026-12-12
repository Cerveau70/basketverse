import { ChartLine, Clapperboard, Dumbbell, GraduationCap, LayoutDashboard, Library, Presentation, Repeat, Settings, Trophy, Users, Wand2, type LucideIcon } from 'lucide-react';
import type { Permission, TeamRole } from '@/api/types';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Droit renvoyé par le serveur pour afficher l'entrée (confort d'interface ; le serveur contrôle toujours). */
  permission?: Permission;
  /** Libellé alternatif pour le rôle joueur (espace personnel). */
  playerLabel?: string;
  /** Groupe de la barre latérale : modules de l'équipe, puis outils et réglages */
  section: 'main' | 'tools';
  /** Module d'une application générée (F-GEN-04) : masqué s'il n'est pas activé pour l'équipe */
  module?: string;
  /** Réservé à l'administrateur (§4 : configuration des sports) */
  adminOnly?: boolean;
}

export const NAV: NavItem[] = [
  { to: '/', label: 'Tableau de bord', playerLabel: 'Mon espace', icon: LayoutDashboard, section: 'main' },
  { to: '/effectif', label: 'Effectif', icon: Users, permission: 'ROSTER_READ', section: 'main', module: 'effectif' },
  { to: '/tactique', label: 'Tableau tactique', icon: Presentation, permission: 'TACTICS_WRITE', section: 'main', module: 'tactique' },
  { to: '/bibliotheque', label: 'Systèmes de jeu', icon: Library, section: 'main', module: 'systemes' },
  { to: '/video', label: 'Analyse vidéo', icon: Clapperboard, section: 'main', module: 'video' },
  { to: '/entrainements', label: 'Entraînements', playerLabel: 'Mes exercices', icon: Dumbbell, section: 'main', module: 'entrainements' },
  { to: '/parcours', label: 'Parcours', playerLabel: 'Mes parcours', icon: GraduationCap, section: 'main', module: 'parcours' },
  { to: '/matchs', label: 'Matchs', icon: Trophy, permission: 'ROSTER_READ', section: 'main', module: 'matchs' },
  { to: '/rotations', label: 'Rotations', icon: Repeat, permission: 'ROSTER_READ', section: 'main', module: 'rotations' },
  { to: '/suivi', label: 'Suivi des joueurs', playerLabel: 'Ma progression', icon: ChartLine, section: 'main', module: 'suivi' },
  { to: '/generateur', label: "Générateur d'applications", icon: Wand2, section: 'tools', adminOnly: true },
  { to: '/parametres', label: 'Paramètres', icon: Settings, section: 'tools' },
];

export function navLabel(item: NavItem, role: TeamRole | null | undefined): string {
  return role === 'PLAYER' && item.playerLabel ? item.playerLabel : item.label;
}

/** Libellés du fil d'Ariane (§12). */
export const CRUMBS: Record<string, string> = {
  '': 'Accueil',
  effectif: 'Effectif',
  tactique: 'Tableau tactique',
  nouveau: 'Nouveau',
  seance: 'Séance',
  nouvelle: 'Nouvelle',
  bibliotheque: 'Systèmes de jeu',
  parcours: 'Parcours',
  generateur: "Générateur d'applications",
  editer: 'Édition',
  video: 'Analyse vidéo',
  entrainements: 'Entraînements',
  matchs: 'Matchs',
  joueurs: 'Joueurs',
  rotations: 'Rotations',
  suivi: 'Suivi',
  parametres: 'Paramètres',
};

/** Entrées visibles : droits renvoyés par le serveur, modules de l'application générée, réservations administrateur. */
export function visibleNav(opts: { can: (p: Permission) => boolean; admin: boolean; modules?: readonly string[] | null | undefined }): NavItem[] {
  return NAV.filter((n) => (!n.permission || opts.can(n.permission) || opts.admin)
    && (!n.adminOnly || opts.admin)
    && (!n.module || !opts.modules || opts.modules.includes(n.module)));
}
