# Phase 6b — Matchs et statistiques (F-MAT-01 à 05, recette R-06)

## Principe : une seule source, les événements

Les statistiques ne sont **jamais stockées**. Le match enregistre des **événements** : un tir réussi ou manqué, ou un compteur (rebond, passe décisive, interception, contre, perte de balle, faute), pour un joueur ou pour l'équipe. Le serveur en **calcule** tout le reste (F-MAT-04) :
- points = tirs réussis × leur valeur ;
- pourcentages = réussis / tentés, calculés sur les cumuls et jamais par moyenne de pourcentages ;
- totaux (rebonds = offensifs + défensifs) ;
- ligne d'équipe = somme des joueurs et des événements d'équipe.

Un même événement peut arriver par trois saisies :

| Saisie | Usage | Ce qu'elle ajoute |
|---|---|---|
| **Saisie rapide** (feuille de match) | Choisir un joueur, puis « 2 pts réussi », « + Rebond défensif »… ; bouton « − » et « Annuler la dernière saisie ». | — |
| **Sur la vidéo** (F-MAT-05) | Pendant le visionnage, l'événement prend le temps de la vidéo. | Marqueurs sur la frise et dans la liste, avec saut direct à l'action (2 s avant). |
| **Sur le terrain** (carte des tirs) | Clic à l'endroit du tir. | Position : le **serveur classe le tir** (2 ou 3 points) selon la ligne à 3 points du catalogue ; alimente la carte de chaleur 2D et 3D. |

## Catalogue de statistiques par sport (F-GEN-05)

`contracts/sport-profile/statistics/basketball.json` décrit :
- les types de tir et leur valeur ;
- les compteurs, en indiquant lesquels sont meilleurs quand ils sont plus bas (pertes, fautes) ;
- les totaux ;
- la règle de classement des tirs placés (arc de 6,75 m, corners à 6,6 m) ;
- les **repères forces/faiblesses**.

Un autre sport n'apporte que son fichier, sans modifier le code. Le profil de sport versionné n'est pas réécrit : c'est le même principe que la bibliothèque des systèmes.

## Fonctionnalités

| Exigence | Réalisation |
|---|---|
| F-MAT-01 Matchs, adversaires, stratégies, cinq de départ, rotations, objectifs, résultats | Calendrier (à venir / joués avec le score). **Plan de match** : systèmes offensifs et défensifs de l'équipe, objectifs collectifs (une statistique, « au moins » ou « au plus », une cible) **évalués automatiquement**, consignes. Score officiel. Le cinq de départ et les rotations restent dans le module Rotations, avec un lien depuis le match. |
| F-MAT-02 Statistiques collectives | Points, rebonds (offensifs, défensifs, total), passes, interceptions, contres, pertes de balle, % aux tirs, % à 3 points, % aux lancers francs. |
| F-MAT-03 Statistiques individuelles | Temps de jeu (le **réalisé de la rotation** s'il couvre tout le match, sinon une saisie manuelle bornée), points, rebonds, passes, interceptions, contres, pertes, fautes, réussite par type de tir. |
| F-MAT-04 Calculs et forces/faiblesses | Tout est calculé par le serveur. **Contrôle du score** : les points saisis sont comparés au score officiel, et un écart est signalé (« 3 points saisis en trop », « il manque 2 points »). **Saison** : bilan, points pour et contre, moyennes par match, forces et faiblesses (repères du catalogue), statistiques individuelles, score par match. |
| F-MAT-05 Lien match ↔ vidéo | Une vidéo de l'équipe est associée au match. On saisit les événements au temps de la vidéo ; les marqueurs colorés (réussi, manqué, autre) sur la frise et la liste des actions ramènent directement au moment. |
| F-IMM-02 Carte de chaleur des tirs | Carte de tirs en 2D (réussi : rond plein ; manqué : croix ; densité en rampe orange) et en **3D** sur le parquet de la salle ; réussite par zone (près du panier, mi-distance, 3 points) en tableau. Par match ou sur la saison, pour toute l'équipe ou un joueur. |

**Tableau de bord (R-06)** : derniers résultats réels, bilan, trois forces et trois faiblesses ; pour un joueur, « Mes statistiques » (moyennes par match). **Plus aucune donnée de démonstration** : `pendingModules` est vide.

## Règles serveur

- Aucun résultat ni aucune statistique avant la date du match (`GAME_NOT_PLAYED`).
- Le type d'événement doit exister dans le catalogue. Un tir indique toujours sa réussite, un compteur jamais.
- Positions comprises entre 0 et 1, et seulement pour un tir. Temps limité à la durée de la vidéo associée.
- Joueur de l'équipe, **disponible à la date du match** (F-EFF-04).
- Temps de jeu par joueur limité à la durée du match, total limité aux minutes jouables.
- Plan de match : systèmes de l'équipe, statistiques du catalogue, 10 objectifs au plus.
- Droits :
  - **lecture** pour tout membre de l'équipe, mais un **joueur** ne reçoit que **sa ligne et ses événements** ;
  - **écriture** avec `MATCHES_WRITE` (entraîneur principal et adjoint).
- Suppression logique des événements ; chaque modification recalcule tout.

## Données et API

Migration `V10__matchs_statistiques.sql` : score officiel, plan, temps de jeu et vidéo sur `game`, plus la table `game_event`.

OpenAPI 0.12.0 (74 chemins ; il ne reste plus aucun chemin provisoire) :
- `GET /games/{id}/stats` ;
- `PUT /games/{id}/result`, `PUT /games/{id}/minutes`, `PUT /games/{id}/plan`, `PUT /games/{id}/video` ;
- `POST /games/{id}/events`, `DELETE /game-events/{id}` ;
- `GET /teams/{id}/stats/season`.

Données de démonstration : trois matchs joués (3 victoires), environ 150 événements par match, dont les tirs placés sur le terrain. Le score officiel est égal aux points calculés, et chaque match a un plan avec trois objectifs.

## Vérifications

- Backend : 60 tests.
  - `StatsEngineTest` : points, pourcentages sur cumuls, classement 2/3 points, forces/faiblesses, objectifs.
  - `MatchApiTest` : R-06, règles serveur, droits du joueur, saison.
- Web : tsc strict, 165 tests vitest, build.
- Navigateur :
  - feuille de match, saisie rapide puis annulation (écart signalé puis résolu) ;
  - tir placé sur le terrain ;
  - cartes de chaleur 2D et 3D ;
  - saison, plan de match ;
  - tableaux de bord entraîneur et joueur.
- **À faire** : essai sous Windows, en particulier la saisie sur une vidéo réelle (`exemples-videos/`).
