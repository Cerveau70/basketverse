# Phase 7 — Optimisation (NF-01) et accessibilité AA (NF-07)

Feuille de route, phase 7 (S27–S28) : « Optimisation (60 i/s, ouverture < 2 s), accessibilité AA ».

## Méthode

Mesures dans Chromium (Playwright), en conditions normales puis avec le **processeur ralenti ×4**, pour simuler un PC modeste. L'environnement de mesure est un serveur à 2 cœurs, sans carte graphique : le rendu y est entièrement logiciel, donc plus pessimiste qu'un PC réel.

## NF-01 — Performance

### Ouverture d'un module (exigence : moins de 2 s)

Mesure : du clic dans le menu jusqu'au nouvel écran affiché avec ses données, sans indicateur de chargement ni requête en cours. Chaque module est ouvert pour la première fois, donc son code est téléchargé à ce moment-là.

| Module | Normal | Processeur ÷4 |
|---|---|---|
| Effectif | 0,18 s | 0,40 s |
| Tableau tactique | 0,23 s | 0,55 s |
| Systèmes de jeu | 0,13 s | 0,32 s |
| Analyse vidéo | 0,08 s | 0,13 s |
| Entraînements | 0,08 s | 0,17 s |
| Parcours | 0,06 s | 0,12 s |
| Matchs | 0,09 s | 0,20 s |
| Rotations | 0,14 s | 0,22 s |
| Suivi des joueurs | 0,09 s | 0,17 s |
| Tableau de bord | 0,12 s | 0,19 s |
| **Pire cas** | **0,23 s** | **0,55 s** |

Chaque module est un fichier séparé, chargé à la première ouverture. Les bibliothèques lourdes ne sont chargées que lorsqu'on en a besoin : 3D (185 Ko compressés), graphiques (129 Ko), PDF (175 Ko), tableau tactique (105 Ko). Le socle chargé au démarrage pèse 207 Ko compressés : React, routeur, pont, Motion.

### Tableau tactique : 60 i/s avec 30 éléments animés

Le système de test « Charge 30 éléments » comprend 10 joueurs, 10 adversaires, 9 plots et le ballon, tous en mouvement, avec 10 tracés par étape sur 4 étapes. Mesure : intervalle entre deux images pendant 6 s de lecture.

| | Avant | Après |
|---|---|---|
| Normal | 59,8 i/s (1 image sur 355 au-delà de 25 ms) | **60,0 i/s (0 sur 355)** |
| Processeur ÷4 | 31 i/s (médiane 33 ms) | **48 à 50 i/s (médiane 16,7 ms)** |
| Processeur ÷3 | — | 58 i/s |

Corrections, trouvées par profilage :

1. **Rendu de toute la page à chaque image.** L'horloge de lecture rafraîchissait l'inspecteur (tous ses champs) et la palette d'outils, qui ne dépendent pas du temps. Ces deux composants sont désormais mémorisés : le temps passé dans React a baissé de 60 %.
2. **Le terrain était repeint à chaque image** : ses tracés étaient recalculés en nouveaux tableaux. Il forme maintenant un calque mémorisé, qui n'est redessiné que si la taille change.
3. **20 ombres floutées** étaient recalculées à chaque image (`shadowBlur`, coûteux sans carte graphique). Elles sont remplacées par une ombre portée sans flou, au rendu identique.
4. **Carte de détection des clics** : Konva la redessinait à chaque image pendant la lecture, alors que rien n'est cliquable à ce moment-là. Elle est coupée pendant la lecture.
5. **Gestionnaires d'évènements** : ils étaient détachés puis rattachés sur chaque élément à chaque image. Ils ne sont plus passés quand le terrain n'est pas modifiable.

L'édition (glisser, annuler) a été revérifiée après ces changements.

### Zoom vidéo sans perte d'images notable

Vidéo 1280×720 à 30 i/s, lue avec zoom progressif jusqu'à ×8 et panoramique pendant la lecture. Mesure du navigateur (`getVideoPlaybackQuality`) :
- **normal : 0 image perdue sur 172** ; interface à 60 i/s ;
- processeur ÷4 : 4 images perdues sur 205 (2 %).

## NF-07 — Accessibilité AA

### Audit automatique (axe-core, règles WCAG 2.1 A et AA)

Périmètre : tous les écrans, entraîneur et joueur, thème sombre et clair, écrans de détail (match et ses onglets, fiche joueur, suivi d'un joueur, séance, parcours, analyse vidéo, rotations), pages publiques, boîtes de dialogue, menus et visite guidée.

| Constat | Correction |
|---|---|
| **Thème clair : 129 textes sous le contraste AA.** L'orange d'accent `#e06a00` n'atteignait que 3,37:1 sur blanc. | Jetons partagés React et JavaFX (v2) : accent `#a14c00`, réussite `#137337`, attention `#8c5900` (ambre distinct de l'orange), erreur `#bf1f1f`. Tous dépassent 4,5:1 sur fond blanc **et sur leur propre fond teinté** (badges, menu actif). |
| Thème sombre : rouge des badges à 4,2:1 ; bouton « Réussi » en blanc sur vert à 2,27:1 ; bouton de suppression en blanc sur rouge à 3,76:1. | Rouge `#f87171`. Les boutons pleins prennent le texte à la couleur du fond, à 6:1 ou plus dans les deux thèmes. Les badges « Terminé » codés en dur passent aux couleurs du thème. |
| Indicateur de focus du thème clair à environ 2,8:1. | Anneau de focus à l'accent foncé, 5,9:1. |
| Contour des champs à 1,3–1,5:1 (WCAG 1.4.11). | Contour à 3:1 ou plus : `#8a8a93` en clair, `#68686f` en sombre. |
| Graphiques masqués aux lecteurs d'écran mais atteignables au clavier. | Graphiques nommés (« … — flèches gauche et droite pour parcourir les valeurs »). Les tableaux équivalents restent présents. |
| Grille des rotations : lignes sans cellules, et **480 arrêts de tabulation** (12 joueurs × 40 minutes). | Grille ARIA complète : un seul arrêt de tabulation, flèches, Début et Fin, Page précédente et suivante (période), Ctrl+Début et Ctrl+Fin. Les cases non modifiables restent lisibles. Entrée ouvre le remplacement, avec le focus sur « Remplacé par ». |
| Bibliothèque : onglets sans panneau (`aria-controls` invalide). | Remplacés par un groupe de choix « Catégorie ». |
| 8 groupes de boutons radio sans navigation aux flèches. | Comportement commun (`lib/radioGroup.ts`), conforme au motif ARIA : un arrêt de tabulation, les flèches sélectionnent. |
| Menus déroulants : le reste de la page était masqué tout en restant atteignable au focus. | Menus non modaux, comme le prévoit le motif « menu button ». |

**Résultat : aucune non-conformité** sur 38 combinaisons d'écran, de rôle et de thème, ni dans les dialogues, les menus et la visite guidée.

### Clavier

- Chaque écran a été parcouru à la tabulation (jusqu'à 80 éléments par écran). Le **focus est visible partout** et aucun piège n'a été trouvé. Les champs date et heure parcourent leurs segments : c'est le comportement natif.
- La connexion se fait entièrement au clavier.
- Un lien « Aller au contenu » est présent.
- L'ordre de tabulation suit l'ordre visuel.

### Réduction des animations

L'option de l'application, la préférence système et le mode dégradé coupent les transitions. Les animations en boucle (chargement, « En direct ») sont maintenant **figées** au lieu de tourner à toute vitesse.

## Garde-fous ajoutés

- **`src/contracts/contrast.test.ts`** (vitest, 14 tests). Le test calcule le contraste de toutes les paires des jetons dans les deux thèmes :
  - texte courant et secondaire sur chaque surface ;
  - couleurs d'état sur les fonds et sur leurs teintes à 10 et 15 % ;
  - boutons pleins ;
  - focus et contour des champs.
  Une couleur modifiée sous le seuil AA fait échouer les tests.
- **`npm run audit:a11y`** (`scripts/a11y-audit.mjs`) : audit complet de l'application lancée, pour les 2 rôles, les 2 thèmes et la tabulation. Le code de sortie vaut 1 à la première non-conformité. Prérequis, une seule fois : `npx playwright install chromium`.

## Vérifications

- vitest : 206 tests.
- Desktop : `ThemeServiceTest`, 4/4 (thème JavaFX issu des mêmes jetons).
- Build OK.

## Limites

- Les mesures de performance viennent d'un environnement à rendu logiciel. **À confirmer sur le PC Windows** avec sa carte graphique : les résultats devraient y être meilleurs.
- Un audit automatique ne couvre pas tout WCAG. Un essai avec un lecteur d'écran réel (NVDA sous Windows) reste conseillé pendant la recette.
