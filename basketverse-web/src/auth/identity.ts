/**
 * Identité affichée de l'utilisateur connecté : une seule source pour l'avatar, le menu du compte, l'accueil
 * et la visite guidée. Le serveur renvoie un nom d'affichage libre, parfois suivi d'une précision entre
 * parenthèses (« Awa Coulibaly (entraîneure principale) ») : on sépare le nom de la précision, et le rôle
 * affiché vient du rôle dans l'équipe active (ou « Administrateur »), jamais du texte libre.
 * Fonctions pures, testées.
 */
import type { TeamRole, UserView } from '@/api/types';

export const ROLE_TITLES: Record<TeamRole, string> = {
  HEAD_COACH: 'Entraîneur principal',
  ASSISTANT_COACH: 'Entraîneur adjoint',
  PHYSICAL_TRAINER: 'Préparateur physique',
  PLAYER: 'Joueur',
};

export interface Identity {
  /** Nom sans la précision entre parenthèses */
  name: string;
  /** Prénom (premier mot du nom), pour les salutations */
  firstName: string;
  /** Deux lettres au plus, toujours dérivées de `name` */
  initials: string;
  /** Rôle affiché : rôle dans l'équipe active, sinon administrateur, sinon visiteur */
  role: string;
  /** Précision libre saisie dans le nom d'affichage (ex. « joueur n° 7 »), ou null */
  note: string | null;
  email: string;
}

/** Sépare « Nom (précision) » en nom et précision. */
export function splitDisplayName(displayName: string): { name: string; note: string | null } {
  const raw = displayName.trim().replace(/\s+/g, ' ');
  const m = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(raw);
  if (m && m[1]) return { name: m[1].trim(), note: m[2]?.trim() || null };
  return { name: raw, note: null };
}

export function initialsOf(name: string): string {
  const words = name.split(/[\s-]+/).filter((w) => /\p{L}/u.test(w));
  if (words.length === 0) return '?';
  const first = words[0]!;
  // Un seul mot (« Administrateur ») : ses deux premières lettres, pas une initiale isolée
  if (words.length === 1) return first.slice(0, 2).toLocaleUpperCase('fr-FR');
  return (first[0]! + words[words.length - 1]![0]!).toLocaleUpperCase('fr-FR');
}

export function identityOf(user: UserView | null | undefined, role: TeamRole | null | undefined): Identity {
  if (!user) return { name: 'Invité', firstName: 'Invité', initials: '?', role: 'Visiteur', note: null, email: '' };
  const { name, note } = splitDisplayName(user.displayName || user.email.split('@')[0] || '');
  const display = name || user.email;
  return {
    name: display,
    firstName: display.split(' ')[0] ?? display,
    initials: initialsOf(display),
    role: role ? ROLE_TITLES[role] : user.admin ? 'Administrateur' : 'Visiteur',
    note,
    email: user.email,
  };
}
