# Phase 7 — Visites guidées par rôle (F-IMM-03) et retours sonores (F-IMM-04)

Feuille de route, phase 7 : « visualisations 3D … et visites guidées par rôle — F-IMM-02 à 04 ».

## F-IMM-03 — Visites guidées interactives

> Parcours d'onboarding par rôle expliquant chaque module, relançable à tout moment.

**Par rôle.** La visite est construite à partir du menu réellement visible et des droits renvoyés par le serveur. L'interface ne calcule aucun droit (§7.1).

| Rôle | Contenu de la visite |
|---|---|
| Entraîneur principal | Accueil, puis les 11 modules de l'équipe : tableau de bord, effectif, tableau tactique, systèmes, vidéo, entraînements, parcours, matchs, rotations, suivi, paramètres. Enfin, le menu du compte. Au total, 13 étapes. |
| Entraîneur adjoint, préparateur physique | Mêmes modules. Les textes signalent ce qui est en **lecture seule** pour ce rôle, par exemple les rotations (« l'entraîneur principal les établit ; vous les consultez »). Pour le préparateur, le suivi signale que lui revient la saisie des évaluations physiques. |
| Joueur | Son espace seulement, avec ses libellés : Mon espace, Systèmes de jeu, Analyse vidéo, Mes exercices, Mes parcours, Ma progression, Paramètres. |
| Administrateur | Ajoute le générateur d'applications. |
| Visiteur, sans équipe | Accueil adapté et modules publics. |
| Application générée (F-GEN-04) | Seuls les modules activés pour l'équipe sont présentés. |

Quand l'utilisateur appartient à plusieurs équipes, une étape présente aussi le sélecteur d'équipe.

**Expliquer chaque module.** Chaque étape **ouvre l'écran du module** : on le voit avec ses vraies données. Elle met en lumière son entrée du menu sous un voile assombri, avec une découpe et un liseré à la couleur d'accent. Une carte explique à quoi sert le module.

**Proposée une fois, relançable à tout moment.**
- À la première connexion, la visite du rôle se lance seule, mais pas sur un écran de moins de 768 px.
- Quand elle est terminée ou passée, le **serveur** la retient pour cet utilisateur. Elle ne revient pas, même depuis un autre appareil.
- Elle se relance depuis **Menu du compte › Visite guidée** ou **Paramètres › Relancer la visite guidée**.
- La clé contient la version des textes (`HEAD_COACH-1`) : une visite enrichie sera proposée à nouveau.

**Accessibilité (NF-07).**
- La carte est une boîte de dialogue modale (`aria-modal`, titre et description reliés) et prend le focus.
- Clavier : → ou Entrée pour continuer, ← pour revenir, Échap pour quitter.
- Avec « Réduire les animations », la découpe et la carte se déplacent sans transition.
- La carte reste toujours entière dans la fenêtre : à droite d'une entrée du menu, sous l'en-tête, ou centrée.

**API (OpenAPI 0.14.0).** `GET /api/v1/me/tours` et `PUT /api/v1/me/tours/{key}` avec `{outcome: COMPLETED | SKIPPED}`. La clé et l'issue sont validées par le serveur (422). L'appel est idempotent. Migration `V11__visites_guidees.sql`, table `user_tour`.

## F-IMM-04 — Retours sonores et micro-animations

L'option « Sons d'interface » existait dans les Paramètres sans produire de son. Elle est maintenant réelle.

- **Sons synthétisés** par Web Audio : aucun fichier à télécharger. Ils sont brefs (moins de 0,4 s), à volume faible, avec une enveloppe douce et sans clic. Ils sont identiques dans le navigateur et dans l'application desktop (NF-10).
- **Quand :**
  - navigation dans le menu : *tap* ;
  - écriture enregistrée par le serveur : *succès*, trois notes montantes ;
  - écriture refusée : *erreur*, deux notes descendantes ;
  - ouverture de la visite : *information* ;
  - étapes de la visite : *étape* ;
  - visite terminée : *succès*.
- **Jamais de son pour :** les lectures, les calculs (`/analysis`, `/proposal`), la session, le canal temps réel.
- **Désactivés par défaut.** L'option est mémorisée sur l'appareil par le pont (`prefs`). Un anti-rafale impose 60 ms entre deux sons.
- Dans les Paramètres, des boutons d'**écoute** permettent d'entendre chaque son.
- **Micro-animations :** transitions entre modules et déplacements de la visite. Elles suivent le niveau d'animation commun : réduit ou dégradé (F-IMM-05) les supprime.

## Vérifications

- **Backend.** `TourApiTest` couvre : un utilisateur sans visite vue, passée puis terminée sans doublon, l'isolement entre utilisateurs, une clé ou une issue invalide, l'absence d'authentification. La suite complète passe : 62/62.
- **Web.**
  - `tours.test.ts` : étapes par rôle, lecture seule, administrateur et sélecteur d'équipe, placement de la carte dans la fenêtre.
  - `sounds.test.ts` : durée, plage et volume des sons ; succès montant, erreur descendante.
  - `mutations.test.ts` : seules les écritures déclenchent un son, refus compris ; les calculs et la session restent muets.
  - La suite vitest passe : 191.
- **Navigateur réel.**
  - Entraîneur : la visite se lance seule ; les 13 étapes défilent au clavier en ouvrant chaque module ; elle ne revient pas après rechargement ; elle se relance par le menu et par les Paramètres ; ← et Échap fonctionnent.
  - Joueur, adjoint, administrateur et visiteur : contenu conforme au tableau ci-dessus.
  - Sons, contrôlés par instrumentation de Web Audio : aucun quand l'option est coupée ; 3 notes à l'activation ; 1 note par navigation.
