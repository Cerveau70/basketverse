# Phase 6a — Bibliothèque des systèmes de jeu

Projet BASKETVERSE · Phase 6a, cinquième et dernier module « Doit » · rédigé le 11 décembre 2026

Exigences couvertes : F-SYS-01 à F-SYS-05 (cahier des charges §5.6). Avec ce module, la phase 6a est complète (jalon J3 : MVP connecté et persistant).

## 1. Fonctionnalités

| Exigence | Réalisation |
| --- | --- |
| F-SYS-01 Fiche système | Chaque fiche contient : nom, catégorie, famille, terrain (complet ou demi-terrain), objectif, situations d'usage, avantages, inconvénients, points de vigilance, et le déroulé étape par étape. L'**animation** (positions initiales, déplacements, rotations, passes, écrans) est jouée par le moteur commun du tableau tactique (F-TAC-07). |
| F-SYS-02 Défensifs (20) | **Individuelle** : homme à homme demi-terrain, tout terrain, pression sur le porteur, refus de ligne de passe. **Zones** : 2-3, 3-2, 1-3-1, 1-2-2, 2-1-2, 1-1-3. **Combinées** : Box-and-One, Triangle-and-Two, Match-up. **Autres** : pressing tout terrain 2-2-1, pressing demi-terrain 1-3-1, transition défensive, défense du pick-and-roll, changement systématique (switch), aide et rotation, trappe. |
| F-SYS-03 Offensifs (20) | **Attaques organisées** : Motion, 5-Out, 4-Out 1-In, 3-Out 2-In, Flex, Princeton, Continuité. **Systèmes** : Pick and Roll, Pick and Pop, Give and Go, Backdoor Cut, Isolation, Post-Up, High-Low, Horns, Spain PnR, Dribble Handoff, Fast Break, Secondary Break, Transition. |
| F-SYS-04 Pré-animés et personnalisables | Les 40 systèmes sont livrés animés, de 3 à 5 étapes chacun. Ils sont en lecture seule. **« Dupliquer dans mon équipe »** en crée une copie modifiable, liée à l'original (`sourceId`), puis l'ouvre dans le tableau tactique. |
| F-SYS-05 Recherche, filtres, favoris, historique | **Recherche** sans tenir compte des accents ni de la casse, dans le nom, la famille et l'objectif. **Filtres** par catégorie et par famille. **Favoris** propres à chaque utilisateur. **Historique** des systèmes consultés ou dupliqués (colonne « Utilisés récemment »). **Tri** par nom, par usage ou par date d'utilisation. Une carte signale les systèmes déjà copiés dans l'équipe. |

## 2. Une bibliothèque par sport (F-GEN-05)

- Les systèmes sont décrits dans `contracts/sport-profile/libraries/basketball.json`, à côté du profil du sport. Ce fichier n'est pas une donnée de démonstration : il est importé au démarrage dans tous les environnements (`TacticLibraryLoader`).
- Chaque système a une **clé stable**. Une nouvelle version du fichier met à jour les systèmes livrés ; les copies des équipes ne sont jamais modifiées.
- Le fichier est produit par `tools/library/basketball_library.py`. Les positions y sont écrites en mètres, sur les repères du terrain (tête, ailes, coins, coudes, postes). La défense est placée par règle : individuelle (entre le joueur et le panier, aide côté faible) ou zone (glissement vers le ballon). Les tracés sont déduits d'une étape à l'autre.
- Un autre sport peut livrer sa propre bibliothèque en ajoutant un fichier `libraries/<sport>.json`.
- **Validation** : toutes les étapes passent par les mêmes contrôles que celles du tableau tactique. Un fichier incohérent empêche le démarrage.

## 3. Droits

| Rôle | Consulter, favoris, historique | Dupliquer dans l'équipe |
| --- | --- | --- |
| Entraîneurs | ✔ | ✔ (TACTICS_WRITE) |
| Préparateur physique, joueur | ✔ | — (403) |
| Tous | Les systèmes livrés ne se modifient pas | — |

## 4. API et données

- OpenAPI **0.9.0** :
  - `GET /teams/{id}/library?q&category&family&favoritesOnly&sort` ;
  - `PUT` et `DELETE /library/{id}/favorite` ;
  - `POST /library/{id}/views` ;
  - `GET /library/history`.

  Une duplication depuis la bibliothèque est enregistrée dans l'historique.
- Migration **V7** :
  - colonnes `library_key` et `library_version` sur `tactic_system` ;
  - tables `tactic_favorite` et `tactic_usage`.

## 5. Vérifications

| Vérification | Résultat |
| --- | --- |
| Tests backend | **43/43**, dont `LibraryApiTest` (2 scénarios). Le premier vérifie les 40 systèmes, toutes les familles du cahier des charges, au moins 3 étapes par système, la recherche sans accents et la fiche en lecture seule. Le second vérifie les favoris personnels, l'historique, la duplication liée à l'original et le refus pour un joueur. |
| Tests web | 148/148 |
| Essai dans le navigateur | Liste, filtres et animation de 6 systèmes (zone 2-3, Box-and-One, pressing 2-2-1, Spain PnR, Flex, trappe) |
| Essai sous Windows | À faire |

## 6. Essai sous Windows

1. Relancer le backend. Le journal affiche « Bibliothèque basketball v1 : 40 systèmes ajoutés ».
2. Se connecter en **coach** et ouvrir **Systèmes de jeu**. Filtrer sur « Défensifs » puis « Zones », et chercher « ecran ».
3. Ouvrir « Zone 2-3 » : l'animation démarre. Ajouter le système aux favoris.
4. Cliquer sur **Dupliquer dans mon équipe** : la copie s'ouvre dans le tableau tactique et se modifie.
5. Revenir à la bibliothèque : la carte porte « Dans l'équipe », et la colonne « Utilisés récemment » liste le système.
