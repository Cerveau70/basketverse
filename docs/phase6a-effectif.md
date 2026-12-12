# Phase 6a — Module Effectif

Projet BASKETVERSE · Phase 6a, premier module · rédigé le 10 décembre 2026

Exigences couvertes : F-EFF-01 à F-EFF-04 (cahier des charges §5.3).

## 1. Fonctionnalités

| Exigence | Réalisation |
| --- | --- |
| F-EFF-01 Fiche joueur | Nom, prénom, **photo**, numéro, taille, postes principal et secondaires, main dominante, statut, date d'intégration, points forts et faibles, **objectifs**, **historique** automatique des changements. L'évolution des compétences sera ajoutée avec le module Suivi (phase 6b). |
| F-EFF-02 Créer, modifier, supprimer ; plusieurs postes ; titulaires et remplaçants | Formulaire de création et de modification ; postes à cocher, avec un poste principal ; rôle titulaire ou remplaçant ; suppression avec confirmation. |
| F-EFF-03 Polyvalence, vue par poste, sous-effectif | Mention « Polyvalent » pour un joueur à plusieurs postes. Vue par poste avec, pour chaque poste, les joueurs disponibles au poste principal, les polyvalents et une alerte de sous-effectif (calcul du serveur). |
| F-EFF-04 Absences et indisponibilités | Motif, précision, début, fin (vide tant que l'absence dure), retour prévu. Une absence en cours rend le joueur **indisponible** partout : effectif, tableau de bord, et bientôt rotations. |

## 2. Règles appliquées par le serveur (§7.1)

- Les postes doivent exister dans le profil de sport de l'équipe, sans doublon, avec **exactement un poste principal**. Sinon : `422 INVALID_POSITIONS`.
- Le **numéro** est unique parmi les joueurs de l'équipe. Sinon : `409 JERSEY_TAKEN`.
- Les champs sont validés : nom obligatoire, taille de 100 à 260 cm, numéro de 0 à 99, textes de 2 000 caractères au plus. Sinon : `400 VALIDATION_ERROR`.
- Le **statut affiché** est calculé : « Indisponible » si une absence couvre la date du jour, sinon le rôle saisi. Les fiches marquées indisponibles en phase 1 restent lisibles.
- La **suppression** est logique : l'historique est conservé. Elle est refusée si un compte joueur est relié à la fiche (`409 PLAYER_HAS_ACCOUNT`).
- La **photo** est stockée hors base, dans `~/.basketverse/storage` ou dans le dossier défini par `BASKETVERSE_STORAGE_DIR`. Formats acceptés : JPEG, PNG ou WebP, reconnus par leur **signature** de fichier et non par leur extension, 2 Mo au plus.
- L'**historique** enregistre la création, les changements (rôle, numéro, postes, taille, textes), les absences et la photo.

## 3. Droits (§4, §10)

| Rôle | Lire l'effectif | Modifier les fiches et photos | Gérer les absences |
| --- | --- | --- | --- |
| Entraîneur principal | ✔ | ✔ | ✔ |
| Entraîneur adjoint | ✔ | — | — |
| Préparateur physique | ✔ | — | ✔ |
| Joueur | sa fiche uniquement (R-05) | — | — |

L'interface masque les actions non autorisées. Le serveur refuse de toute façon (403) et trace chaque tentative.

## 4. API et données

- Endpoints : `POST /teams/{id}/players` ; `PUT` et `DELETE /players/{id}` ; `GET /players/{id}/history` ; `GET`, `PUT` et `DELETE /players/{id}/photo` ; `GET` et `POST /players/{id}/unavailabilities` ; `PUT` et `DELETE /unavailabilities/{id}` (OpenAPI 0.4.0).
- Migration Flyway **V2** : colonnes `objectives`, `photo_path`, `photo_type` ; tables `player_unavailability` et `player_history`.
- Données de démonstration : le n° 14 (Franck Gnagne) a maintenant une blessure en cours (entorse de la cheville, retour prévu le 10 janvier 2027), et non plus un statut figé.

## 5. Vérifications

| Vérification | Résultat |
| --- | --- |
| Tests backend (compilés et exécutés avec les bibliothèques du poste Windows) | **24/24**, dont `PlayerApiTest` (5 scénarios : cycle complet avec historique, règles, droits par rôle, indisponibilité reflétée au tableau de bord, photo vérifiée par signature) |
| Tests web | 126/126 |
| Essai de bout en bout ici, avec le vrai serveur et la vraie interface | Création refusée pour un numéro déjà pris (message du serveur affiché), puis acceptée ; photo déposée ; blessure déclarée ; passage titulaire ; historique à jour. La préparatrice physique ne voit ni « Ajouter » ni « Modifier », mais peut déclarer une absence. |

## 6. Essai sous Windows

1. Lancer `lancer-backend.cmd` : la migration V2 s'applique toute seule à la base existante.
2. Lancer `lancer-web.cmd` ou `lancer-desktop.cmd`, puis se connecter en coach.
3. Dans **Effectif**, cliquer sur **Ajouter un joueur**, enregistrer, puis déposer une photo et déclarer une absence sur la fiche.
4. Vérifier l'onglet **Par poste** et le tableau de bord.
5. Se reconnecter en `prepa@basketverse.local` : les absences sont modifiables, les fiches non.

Remarque : sur une base créée avant cette version, le n° 14 reste marqué indisponible « à l'ancienne » (statut figé). Pour passer au nouveau fonctionnement, ouvrir sa fiche, choisir **Modifier › Remplaçant**, puis déclarer sa blessure.
