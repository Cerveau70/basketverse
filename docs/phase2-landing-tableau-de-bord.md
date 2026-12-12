# Phase 2 — Landing immersive et tableau de bord

Projet BASKETVERSE · Phase 2 · rédigée le 10 décembre 2026

Livrable attendu (feuille de route) : *pages navigables, responsive jusqu'à 768 px (NF-02)*.

La phase 2 a été réalisée après les phases 3 à 5, à la demande du projet. Elle s'appuie donc sur le pont, les préférences natives et le conteneur desktop déjà livrés.

## 1. Contenu de la phase

| Élément de la feuille de route | Réalisation |
| --- | --- |
| Landing cinématique GSAP + ScrollTrigger (F-IMM-01) | Page `#/bienvenue`, affichée à un visiteur non connecté. Quatre séquences animées au défilement : plongée de la caméra vers le panier ; trajectoires vidéo dessinées puis zoom ; système « Horns » joué en trois étapes ; apparition des modules. |
| Transitions Motion | Entrée des contenus de la landing, survol des cartes, transition à chaque changement de module dans l'application. |
| Scène 3D d'accroche (React Three Fiber) | Terrain avec parquet et tracés réglementaires, panier, dix joueurs, tir en boucle. Chargée à la demande (57 Ko compressés). |
| Mode dégradé et « réduire les animations » (F-IMM-05, NF-07) | Voir §2. |
| Tableau de bord §5.10 adapté au rôle, branché sur l'API | `GET /api/v1/teams/{id}/dashboard` (§3) et graphiques Recharts interactifs (§4). |
| Responsive (NF-02) | Application vérifiée à 768 px, landing vérifiée à 390 px (mobile). |

## 2. Mode dégradé (F-IMM-05) et accessibilité (NF-07)

`src/theme/motion.ts` combine trois sources. La plus restrictive l'emporte.

1. **L'option « Réduire les animations »** (Paramètres). Elle est enregistrée par le pont et initialisée depuis le réglage d'accessibilité du système (`prefers-reduced-motion`).
2. **Les capacités de la machine.** Le mode dégradé s'active dans l'un de ces cas : pas de WebGL, 2 cœurs ou moins, 2 Go de mémoire ou moins.
3. **La fluidité mesurée** pendant une seconde après le démarrage. En dessous de 45 images/s, le mode dégradé s'active aussi.

| Situation | Animations | Scène 3D |
| --- | --- | --- |
| Machine fluide | complètes | qualité complète (résolution jusqu'à 2×, anticrénelage) |
| Mode dégradé automatique | réduites (contenus affichés directement, sans défilement animé) | qualité réduite (résolution 1×, géométries allégées) |
| « Réduire les animations » | réduites | image fixe |
| Pas de WebGL | réduites | illustration de remplacement |

- **Paramètres › Affichage** indique si le mode dégradé est actif et pourquoi. On peut le désactiver ; ce choix est mémorisé sur l'appareil.
- Le motif s'affiche aussi dans l'attribut `data-degraded` de `<html>`, pour le diagnostic.
- La landing a un lien d'évitement. Ses scènes animées ont des équivalents textuels (`aria-label`). Ses textes restent lisibles sur mobile grâce à un voile plus dense.

## 3. API du tableau de bord

`GET /api/v1/teams/{teamId}/dashboard` (OpenAPI 0.3.0). Tous les indicateurs sont **calculés par le serveur** (§7.1). Avant, le client comptait lui-même titulaires et remplaçants.

- **Encadrement** (droit `ROSTER_READ`) : `scope: TEAM`, avec :
  - le nombre de joueurs, de titulaires, de remplaçants et d'indisponibles ;
  - la liste des indisponibles ;
  - la **couverture des postes** : joueurs disponibles au poste principal, et polyvalents au poste secondaire (F-EFF-03).
- **Sous-effectif** : un poste est signalé s'il compte moins de `minPlayersPerPosition` joueurs disponibles au poste principal. Ce nouveau champ facultatif du profil de sport vaut 2 pour le basket et par défaut. Dans les données de démonstration, le pivot est en sous-effectif, car le n° 14 est indisponible.
- **Joueur** : `scope: PLAYER`, uniquement sa fiche (R-05).
- **Sans équipe** : 403, sans révéler si l'équipe existe.
- **`pendingModules`** liste les modules pas encore livrés (entraînements, matchs, évaluations, systèmes). L'interface marque leurs cartes « Maquette ». Le badge disparaîtra de lui-même à la livraison de chaque module.

**Tests** : `DashboardApiTest`, avec 3 scénarios (encadrement, joueur, refus). Ils sont à exécuter sous Windows avec `mvnw.cmd verify`, car le backend ne se compile pas dans l'environnement de développement de l'assistant.

## 4. Graphiques interactifs (Recharts)

- **Couverture des postes** : barres empilées, poste principal puis polyvalents, avec une ligne du minimum requis et un pictogramme ⚠ sur les postes en sous-effectif.
- **Progression globale** : courbe. Les données sont de démonstration jusqu'au module d'évaluations (phase 6b).

Communs aux deux graphiques :
- une infobulle au survol ;
- une légende en couleurs de texte ;
- un tableau équivalent pour les lecteurs d'écran ;
- pas d'animation en mode réduit ;
- deux couleurs de série par thème, **validées par script** (séparation daltonisme et contraste sur la surface des cartes).

Recharts n'est chargé qu'à l'ouverture du tableau de bord, et le module GSAP / 3D qu'à l'ouverture de la landing.

## 5. Vérifications

| Vérification | Résultat |
| --- | --- |
| Tests web (Vitest) | 126 réussis, dont 3 sur les règles du mode dégradé |
| Landing en navigateur à 1400 px, animations complètes | Scène 3D, plongée de la caméra, tracés vidéo, système joué en trois étapes : conformes (captures contrôlées) |
| Landing à 390 px (mobile) | Mise en page en une colonne, texte lisible sur la scène |
| Landing en mode réduit | Scène figée, contenus affichés dans leur état final |
| Mode dégradé automatique | Déclenché ici sur une machine à 2 cœurs, puis sur un rendu logiciel mesuré à 10 images/s |
| Tableau de bord encadrement à 1400 px et 768 px (thème clair), joueur | Conformes ; infobulle vérifiée au survol |
| Backend sous Windows (`mvnw.cmd verify`, 10 décembre 2026) | **19/19 tests réussis**, dont les 3 de `DashboardApiTest` |

## 6. Essai sous Windows

1. `mvnw.cmd verify` dans `basketverse-backend` : les tests du tableau de bord doivent être verts.
2. Lancer `lancer-backend.cmd`, puis `lancer-web.cmd`. Ouvrir http://localhost:5173 **sans être connecté** : la landing s'affiche. La faire défiler.
3. Se connecter en coach. Le tableau de bord montre la couverture des postes, avec le pivot en sous-effectif. Survoler les barres.
4. Se connecter en joueur : seule sa fiche apparaît.
5. Paramètres : activer « Réduire les animations », puis revenir sur la landing (menu du compte › Se déconnecter).
6. Même essai dans l'application desktop (`lancer-desktop.cmd`).

## 7. Points ouverts

- Les indicateurs d'entraînements, de matchs, d'évaluations et de systèmes restent des données de démonstration jusqu'aux phases 6a et 6b.
- Le tableau de bord en temps réel (WebSocket) est prévu en phase 6b.
- La validation des maquettes par le référent métier (jalon J1) reste à obtenir.
