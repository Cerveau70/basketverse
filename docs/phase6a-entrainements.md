# Phase 6a — Entraînements

Projet BASKETVERSE · Phase 6a, quatrième module · rédigé le 10 décembre 2026

Exigences couvertes : F-ENT-01 à F-ENT-04 (cahier des charges §5.8), ainsi que les cartes « Prochain entraînement » et « Exercices assignés » du tableau de bord (§5.10), qui affichent désormais les vraies données.

## 1. Fonctionnalités

| Exigence | Réalisation |
| --- | --- |
| F-ENT-01 Séance en phases | Les 8 phases du cahier des charges (échauffement, préparation physique, technique individuelle, tactique collective, exercices offensifs, exercices défensifs, situations de match, retour au calme) sont **lues dans le profil de sport**. Chaque phase reçoit des blocs : un exercice de la bibliothèque, dont la durée est reprise, ou un bloc libre. On règle la durée et les notes de chaque bloc, et on peut le monter ou le descendre. Le serveur range les blocs dans l'ordre des phases du profil. |
| F-ENT-02 Exercice | Nom, description, objectif pédagogique, durée, nombre de joueurs (min. et max.), matériel, difficulté (1 à 5), consignes, critères de réussite, compétences travaillées. Il peut être lié à un **schéma du tableau tactique** et à une **vidéo** de l'équipe. Matériel et compétences viennent du profil. |
| F-ENT-03 Bibliothèque, programmes, calendrier, durée | **Bibliothèque** de l'équipe, avec recherche et filtre par compétence. **Calendrier** à la semaine, avec navigation. **Programme hebdomadaire** : nom, objectifs, nombre de séances et durée de la semaine. **Duplication** d'une séance à une autre date. La **durée totale** et la **durée par phase** sont calculées par le serveur. Pendant la saisie, l'écran affiche un aperçu signalé comme tel ; la valeur qui fait foi est celle du serveur à l'enregistrement. |
| F-ENT-04 Assignation et suivi | L'encadrement assigne un exercice à un ou plusieurs joueurs, avec une échéance et une consigne personnelle. Le joueur le retrouve dans **« Mes exercices »** avec toute la fiche : objectif, consignes, critères, liens vers le schéma et la vidéo. Il le marque **réalisé** avec un retour (résultat, ressenti). L'encadrement suit tout cela dans l'onglet **Assignations** : à réaliser, en retard, réalisés. |

## 2. Règles appliquées par le serveur

- Phases, compétences et matériel doivent exister dans le profil de sport. Sinon : `422 INVALID_SESSION` ou `422 INVALID_EXERCISE`. Aucun code propre au basket n'est écrit en dur, ce qui respecte F-GEN-05.
- Un bloc sans exercice doit avoir un titre. Une séance ne peut pas dépasser 10 h, ce qui écarte une erreur de saisie.
- Les liens d'un exercice (schéma, vidéo) et le programme d'une séance doivent appartenir à l'équipe.
- Un exercice présent dans une séance ne peut pas être supprimé : `409 EXERCISE_IN_USE`.
- **Verrouillage optimiste** des séances : en cas d'enregistrement concurrent, `409 STALE_VERSION`.
- La semaine d'un programme commence le lundi : le serveur ramène toute date saisie au lundi de sa semaine.
- Un exercice est en retard quand il n'est pas réalisé et que son échéance est passée. Le serveur fait ce calcul.

## 3. Droits

| Rôle | Calendrier et bibliothèque | Créer ou modifier séances, exercices, programmes ; assigner | Assignations |
| --- | --- | --- | --- |
| Entraîneur principal, entraîneur adjoint | ✔ | ✔ | Toute l'équipe |
| Préparateur physique | ✔ | ✔ (droit SESSIONS_WRITE du §4) | Toute l'équipe |
| Joueur | Calendrier en consultation | — | **Les siennes uniquement**, qu'il peut marquer réalisées (R-05) |
| Sans équipe | — (403) | — | — |

## 4. API et données

- Endpoints (OpenAPI 0.7.0) :
  - `GET` et `POST /teams/{id}/exercises` ; `GET`, `PUT` et `DELETE /exercises/{id}` ;
  - `GET /teams/{id}/sessions?from&to` et `POST /teams/{id}/sessions` ; `GET`, `PUT` et `DELETE /sessions/{id}` ; `POST /sessions/{id}/duplicate` ;
  - `GET` et `POST /teams/{id}/programs` ; `PUT` et `DELETE /programs/{id}` ;
  - `GET` et `POST /teams/{id}/assignments` ; `PUT /assignments/{id}/status` ; `DELETE /assignments/{id}`.
- Tableau de bord : nouveaux champs `nextSession`, `assignments` et `pendingAssignments`. Le module Entraînements ne figure plus dans `pendingModules`.
- Migration Flyway **V5** : tables `exercise` (avec `exercise_skill` et `exercise_equipment`), `training_program`, `training_session`, `session_block` et `exercise_assignment`, conformes au §9.
- Données de démonstration, ajoutées aussi aux bases existantes :
  - 6 exercices, dont « Horns — lecture du pick and roll », lié au système Horns ;
  - le programme « Semaine défense de zone » ;
  - les séances du mardi (1 h 30) et du jeudi (1 h 05) à venir ;
  - 2 exercices assignés au joueur n° 7.

## 5. Vérifications

| Vérification | Résultat |
| --- | --- |
| Tests backend | **37/37**, dont `TrainingApiTest` (5 scénarios) : données de démonstration, exercices validés contre le profil, séance en phases (ordre, durées calculées, version, duplication, programme), assignation et suivi de réalisation, droits par rôle. Le test du tableau de bord vérifie aussi la prochaine séance et les assignations. |
| Tests web | 143/143. Compilation TypeScript sans erreur. |
| Essai de bout en bout ici, avec le vrai serveur et la vraie interface | Calendrier de la semaine suivante (séances du mardi et du jeudi). Ouverture de la séance, ajout d'un exercice, enregistrement : « 1 h 40 au total ». Assignation à Yao Koffi. Compte joueur : « Mes exercices », exercice marqué réalisé, tableau de bord du joueur à jour. |

## 6. Essai sous Windows

1. Relancer `lancer-backend.cmd`, qui applique la migration V5 et ajoute les données de démonstration, puis l'interface.
2. Se connecter en coach et ouvrir **Entraînements**. Aller à la semaine des séances de démonstration et ouvrir celle du mardi. Ajouter un exercice dans une phase, modifier une durée, enregistrer, puis vérifier la durée totale.
3. Dans **Exercices**, créer un exercice avec des compétences et un schéma, puis l'**Assigner** à Yao Koffi.
4. Se connecter en joueur avec **joueur@basketverse.local**. Ouvrir **Mes exercices**, marquer un exercice réalisé avec un retour. Vérifier ensuite, en coach, l'onglet **Assignations**.
