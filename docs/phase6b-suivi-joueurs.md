# Phase 6b — Suivi des joueurs (F-SUI-01 à 05)

## Périmètre livré

| Exigence | Réalisation |
|---|---|
| F-SUI-01 Évaluation 1–10 par compétence | Fenêtre « Nouvelle évaluation » : compétences du profil de sport groupées par famille, préremplies avec la valeur actuelle, vides = non évaluées. Échelle et seuil lus dans le profil (`ratingScale`). Validation **côté serveur** : compétence du profil, note dans l'échelle, au moins une note, date non future. |
| F-SUI-02 Graphiques d'évolution | Radar par famille (dernière évaluation / précédente) et courbe des moyennes (générale + chaque famille) avec le seuil en pointillé. Tableau équivalent pour les lecteurs d'écran. |
| F-SUI-03 Points à améliorer | Calculés par le serveur : compétence **sous le seuil** du profil ou **en baisse** depuis la note précédente. |
| F-SUI-04 Exercices recommandés | Exercices de la bibliothèque dont les compétences travaillées recoupent les lacunes, classés par pertinence ; bouton « Assigner » (réutilise les assignations des entraînements) ; « Déjà assigné » si c'est le cas. |
| F-SUI-05 Objectifs individuels | Titre, compétence et valeur cible facultatives, échéance ; avancement calculé sur la dernière note ; statuts En cours / Atteint / Abandonné ; « En retard » si l'échéance est passée. Raccourci « fixer un objectif » depuis un point à améliorer. |

Vue d'équipe (`/suivi`) pour l'encadrement : niveau, évolution, lacunes et objectifs de chaque joueur, niveau moyen sur 8 semaines, dernières évaluations. Fiche joueur (`/suivi/:id`), lien « Voir la progression » depuis l'effectif. Le joueur voit « Ma progression » (ses seules données, **R-05**).

Le tableau de bord n'affiche plus de données de démonstration pour la progression : courbe et dernières évaluations viennent de l'API (`progress` dans `/dashboard`). Seul le module Matchs reste en maquette.

## Rôles

- `EVALUATIONS_WRITE` (entraîneur principal, adjoint) : toutes les compétences, objectifs.
- `PHYSICAL_EVALUATIONS_WRITE` (préparateur physique) : uniquement les compétences physiques ; toute autre compétence → **403**. Les compétences physiques sont celles des familles marquées `"physical": true` dans le profil de sport (nouveau champ facultatif du schéma), sinon la famille de code `physical`. Aucun code basket en dur (F-GEN-05).
- Joueur : lecture de ses propres données uniquement.

Création, modification et suppression sont auditées et inscrites dans l'historique du joueur. Verrouillage optimiste (`409 STALE_VERSION`), suppression logique.

## Données

Migration `V8__suivi_joueurs.sql` : `evaluation`, `evaluation_score` (une ligne par compétence notée), `player_objective`. Une évaluation peut être partielle (le préparateur ne note que le physique) : la **valeur actuelle** d'une compétence est sa dernière note connue.

Données de démonstration (profil `dev`) : 3 évaluations par joueur (J-56, J-28, J-3) et 3 objectifs pour le n° 7.

## API (OpenAPI 0.10.0)

`GET/POST /players/{id}/evaluations`, `PUT/DELETE /evaluations/{id}`, `GET /players/{id}/progress`, `GET/POST /players/{id}/objectives`, `PUT/DELETE /objectives/{id}`, `GET /teams/{id}/progress`.

## Vérifications

- Backend : 48 tests (dont `ProgressAnalysisTest` et `EvaluationApiTest` : rapport et R-05, validation serveur, préparateur physique, conflit de version, objectifs).
- Web : tsc strict, 150 tests vitest, build.
- Parcours navigateur : l'entraîneur évalue et assigne un exercice recommandé ; le préparateur ne voit que les compétences physiques ; le joueur voit sa progression.
- **À faire** : essai sous Windows dans l'application desktop.
