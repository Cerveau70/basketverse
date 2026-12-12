/**
 * Visites guidées par rôle (F-IMM-03) : un parcours d'accueil qui présente chaque module **visible pour ce
 * rôle**. Les étapes sont déduites de la navigation et des droits renvoyés par le serveur ; l'interface ne
 * calcule aucun droit elle-même. Fonctions pures, testées.
 */
import type { Permission, TeamRole } from '@/api/types';
import type { NavItem } from '@/app/navigation';

/** Version des textes : l'incrémenter propose à nouveau la visite à ceux qui l'ont déjà vue. */
export const TOUR_VERSION = 1;

export interface TourStep {
  id: string;
  title: string;
  body: string;
  /** Élément mis en lumière (attribut data-tour) ; absent : carte centrée. */
  target?: string;
  /** Écran ouvert pendant l'étape, pour voir le module en vrai. */
  route?: string;
}

export interface TourContext {
  role: TeamRole | null | undefined;
  admin: boolean;
  displayName: string;
  teamCount: number;
  can: (p: Permission) => boolean;
  items: NavItem[];
}

export function tourKey(role: TeamRole | null | undefined, admin: boolean): string {
  return `${admin ? 'ADMIN_' : ''}${role ?? 'VISITOR'}-${TOUR_VERSION}`;
}

const ROLE_INTRO: Record<TeamRole | 'VISITOR', string> = {
  HEAD_COACH: 'En tant qu\'entraîneur principal, vous avez la main sur tous les modules de l\'équipe : effectif, tactique, séances, matchs et rotations.',
  ASSISTANT_COACH: 'En tant qu\'entraîneur adjoint, vous préparez les séances et la tactique avec l\'entraîneur principal ; certaines décisions (rotations, membres) restent les siennes.',
  PHYSICAL_TRAINER: 'En tant que préparateur physique, vous suivez la forme des joueurs : indisponibilités, évaluations physiques et séances.',
  PLAYER: 'Votre espace personnel réunit vos exercices, vos parcours et votre progression. Vous ne voyez que vos propres données.',
  VISITOR: 'Vous n\'êtes encore membre d\'aucune équipe : vous pouvez découvrir les modules publics en attendant une invitation.',
};

/** Texte d'un module, selon le rôle et les droits réels (lecture seule signalée). */
function moduleText(item: NavItem, ctx: TourContext): string | null {
  const player = ctx.role === 'PLAYER';
  const ro = (p: Permission, text: string) => (ctx.can(p) || ctx.admin ? '' : ` ${text}`);
  switch (item.to) {
    case '/':
      return player
        ? 'Votre fiche, vos exercices à faire et votre progression, mis à jour en direct.'
        : 'La synthèse de l\'équipe calculée par le serveur : effectif, prochain entraînement et prochain match, derniers résultats, progression. Elle se met à jour en direct quand un membre modifie une donnée (badge « En direct »).';
    case '/effectif':
      return 'Les fiches des joueurs : postes principal et secondaires, polyvalence, statut et indisponibilités, avec l\'alerte de sous-effectif par poste.'
        + ro('ROSTER_WRITE', 'Vous les consultez ; seules les indisponibilités vous sont ouvertes si votre rôle le permet.');
    case '/tactique':
      return 'Le tableau tactique : placez joueurs et ballon, tracez déplacements, passes, dribbles et écrans, découpez en étapes animées, puis passez en vue 3D pour la relecture.';
    case '/bibliotheque':
      return player
        ? 'Les systèmes de jeu de l\'équipe, animés pas à pas, en 2D ou en 3D.'
        : 'La bibliothèque des systèmes offensifs et défensifs pré-animés : recherche, favoris, duplication vers votre tableau tactique.';
    case '/video':
      return 'L\'analyse vidéo : points et courbes synchronisés, zoom en lecture, commentaire audio, sous-titres et export de la vidéo annotée.'
        + ro('MEDIA_WRITE', 'Vous consultez les analyses partagées.');
    case '/entrainements':
      return player
        ? 'Les exercices que l\'encadrement vous a assignés : consignes, schéma, et la case « fait » pour signaler leur réalisation.'
        : 'Les séances par phases, la bibliothèque d\'exercices, les programmes et le calendrier ; la durée se calcule seule. Vous pouvez assigner des exercices à un joueur.'
          + ro('SESSIONS_WRITE', 'Vous les consultez.');
    case '/parcours':
      return player
        ? 'Vos parcours d\'apprentissage : textes, schémas, vidéos et quiz, avec votre progression.'
        : 'Les parcours multimédias : composez des étapes (texte, schéma, vidéo, quiz) et suivez la progression de chaque joueur.';
    case '/matchs':
      return 'Le calendrier des matchs et la saison : plan de match, saisie rapide des statistiques, carte des tirs en 2D et 3D, lien avec la vidéo.'
        + ro('MATCHES_WRITE', 'Vous consultez les feuilles de match.');
    case '/rotations':
      return 'Les rotations : contraintes de temps de jeu, proposition calculée par le serveur, chronologie et ajustements, puis comparaison avec le temps réellement joué.'
        + ro('ROTATIONS_WRITE', 'L\'entraîneur principal les établit ; vous les consultez.');
    case '/suivi':
      return player
        ? 'Votre progression : évaluations, graphiques par compétence, objectifs et exercices recommandés.'
        : 'Le suivi des joueurs : grilles d\'évaluation du profil de sport, graphiques, lacunes détectées, objectifs et recommandations d\'exercices.'
          + ro('EVALUATIONS_WRITE', ctx.can('PHYSICAL_EVALUATIONS_WRITE') ? 'Vous saisissez les évaluations physiques.' : 'Vous les consultez.');
    case '/generateur':
      return 'Le générateur d\'applications (administrateur) : configurez un sport (terrain, postes, compétences) et générez son application dédiée.';
    case '/parametres':
      return 'Vos préférences : thème, réduction des animations, sons d\'interface, mode dégradé. Vous pourrez y relancer cette visite.';
    default:
      return null;
  }
}

export function buildTour(ctx: TourContext): TourStep[] {
  const first = ctx.displayName.split(/\s+/)[0] || ctx.displayName;
  const steps: TourStep[] = [{
    id: 'intro',
    title: `Bienvenue, ${first}`,
    body: `${ROLE_INTRO[ctx.role ?? 'VISITOR']} Cette visite présente chaque module en quelques secondes ; vous pouvez la quitter à tout moment (Échap) et la relancer depuis le menu du compte.`,
    route: '/',
  }];
  if (ctx.teamCount > 1) {
    steps.push({ id: 'team', target: 'team', title: 'Votre équipe active',
      body: `Vous appartenez à ${ctx.teamCount} équipes. Le sélecteur change l'équipe affichée ; vos droits peuvent différer d'une équipe à l'autre.` });
  }
  for (const item of ctx.items) {
    const body = moduleText(item, ctx);
    if (!body) continue;
    const label = ctx.role === 'PLAYER' && item.playerLabel ? item.playerLabel : item.label;
    steps.push({ id: `nav:${item.to}`, target: `nav:${item.to}`, route: item.to, title: label, body });
  }
  steps.push({ id: 'account', target: 'account', title: 'Toujours disponible',
    body: 'Le menu du compte donne accès à vos paramètres et à « Visite guidée », pour revoir ce parcours quand vous le souhaitez.' });
  return steps;
}

export type Placement = 'right' | 'bottom' | 'left' | 'center';

/**
 * Position de la carte à côté de l'élément éclairé, toujours entièrement dans la fenêtre.
 * Préférence : à droite (barre latérale), sinon dessous (en-tête), sinon à gauche, sinon centrée.
 */
export function placeCard(target: { x: number; y: number; w: number; h: number } | null,
  card: { w: number; h: number }, view: { w: number; h: number }, gap = 16): { x: number; y: number; placement: Placement } {
  const clampY = (y: number) => Math.max(gap, Math.min(view.h - card.h - gap, y));
  const clampX = (x: number) => Math.max(gap, Math.min(view.w - card.w - gap, x));
  if (!target) return { x: (view.w - card.w) / 2, y: (view.h - card.h) / 2, placement: 'center' };
  if (target.x + target.w + gap + card.w + gap <= view.w && target.h < view.h / 2) {
    return { x: target.x + target.w + gap, y: clampY(target.y + target.h / 2 - card.h / 2), placement: 'right' };
  }
  if (target.y + target.h + gap + card.h + gap <= view.h) {
    return { x: clampX(target.x + target.w - card.w), y: target.y + target.h + gap, placement: 'bottom' };
  }
  if (target.x - gap - card.w >= gap) {
    return { x: target.x - gap - card.w, y: clampY(target.y + target.h / 2 - card.h / 2), placement: 'left' };
  }
  return { x: (view.w - card.w) / 2, y: (view.h - card.h) / 2, placement: 'center' };
}
