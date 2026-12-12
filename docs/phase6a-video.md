# Phase 6a — Module vidéo

Projet BASKETVERSE · Phase 6a, troisième module · rédigé le 10 décembre 2026

Exigences couvertes : F-VID-01 à F-VID-08 (cahier des charges §5.2), le « streaming par plages » de la feuille de route, et les recettes R-01 et R-02, à confirmer sous Windows. La capture PNG et la fiche PDF de la phase 5 (F-VID-10, partie capture) sont conservées.

## 1. Fonctionnalités

| Exigence | Réalisation |
| --- | --- |
| F-VID-01 Import depuis l'ordinateur ou le navigateur, MP4/H.264 et WebM | **Importer une vidéo** choisit le fichier par le pont : boîte de dialogue native dans l'application desktop, champ fichier dans le navigateur. Dans l'application desktop, une vidéo que le lecteur embarqué ne lit pas est d'abord convertie en WebM (phase 5). Une fenêtre demande ensuite un titre et le **consentement des joueurs filmés**, puis envoie la vidéo au serveur avec une barre de progression. La vidéo rejoint la **bibliothèque de l'équipe**, que l'on peut renommer ou supprimer. |
| F-VID-02 Lecteur | Lecture et pause, **image par image** (touches , et .), avance et retour de 5 s, vitesse de 0,25× à 2×, **boucle A–B** sur un segment, **marqueurs temporels** sur la barre de lecture (un clic y amène). |
| F-VID-03 Points colorés en mouvement | Point défini par ses images-clés (x, y, t), avec interpolation lissée (Catmull-Rom) ou linéaire. Couleur, diamètre et étiquette réglables. |
| F-VID-04 Courbes colorées | Trajectoire tracée progressivement avec la vidéo, ou affichée en entier. Couleur, épaisseur, style (plein, pointillé, flèche) et type (déplacement, passe, dribble, course). |
| F-VID-05 Synchronisation | Horloge unique : l'image vidéo et les surimpressions sont peintes dans le même canvas, au temps de l'image affichée (décision D1 du J0). Elles suivent donc pause, déplacement, vitesse et image par image. |
| F-VID-06 Zoom sans interrompre la lecture | Molette, pincement, **zone au rectangle** (bouton ou Maj + glisser), jusqu'à 8×, panoramique libre, **plan général** en un clic (ou double-clic). |
| F-VID-07 Surimpressions qui suivent la vue | Coordonnées normalisées du média (D2). Les tailles de points et de traits restent constantes à l'écran. |
| F-VID-08 Éditeur d'annotations | Choisir **Point** ou **Courbe**, placer la tête de lecture, cliquer sur le joueur. Une image-clé est posée à l'instant de l'image affichée. Il suffit ensuite d'avancer de quelques images et de cliquer de nouveau. Un clic sur une image déjà annotée corrige la position. Les images-clés sont listées : on peut aller à l'une d'elles ou la supprimer. La trajectoire complète et les images-clés de la surimpression choisie s'affichent sur la vidéo. Annuler et rétablir sont disponibles (Ctrl+Z, Ctrl+Y). Plusieurs annotations par vidéo, enregistrées sur le serveur (Ctrl+S). |
| Streaming par plages | Le serveur répond aux requêtes `Range` (206) sans charger le fichier en mémoire. Le relais `/api` de l'application desktop transmet désormais les envois et les plages **en flux** : avant, il chargeait chaque corps entier en mémoire, avec un délai de 30 s. |

## 2. Règles appliquées par le serveur

- **Type** reconnu par la signature du fichier (MP4 « ftyp », WebM EBML), jamais par l'extension : sinon `415 UNSUPPORTED_VIDEO`.
- **Taille** : 8 Go au plus par fichier (`BASKETVERSE_VIDEO_MAX_BYTES`). **Quota** de 100 Go par équipe (`BASKETVERSE_VIDEO_TEAM_QUOTA_BYTES`). Au-delà : `413 FILE_TOO_LARGE` ou `413 QUOTA_EXCEEDED`. Ce sont les parades du §17 « droits et poids des vidéos ».
- **Consentement** obligatoire : sinon `422 CONSENT_REQUIRED`.
- **Stockage** : la vidéo est écrite en flux dans un fichier temporaire, puis déplacée. Un envoi interrompu ou refusé ne laisse rien. La suppression efface le fichier.
- **Lecture** : l'élément `<video>` ne peut pas envoyer le jeton d'accès. Le client obtient donc une **adresse signée** (HMAC, 6 h), propre à la vidéo et à l'utilisateur. À chaque requête, le serveur revérifie que l'utilisateur appartient bien à l'équipe : un retrait prend effet immédiatement.
- **Annotations** :
  - coordonnées comprises entre 0 et 1 ;
  - couleurs au format `#rrggbb` ;
  - 200 surimpressions et 200 marqueurs au plus.

  Le serveur trie les images-clés et les marqueurs. Il refuse avec `422 INVALID_OVERLAY` :
  - deux images-clés au même instant ;
  - une courbe à une seule image-clé ;
  - une image-clé au-delà de la fin de la vidéo.

  **Verrouillage optimiste** : en cas d'enregistrement concurrent, `409 STALE_VERSION`.

## 3. Droits

Nouveau droit **MEDIA_WRITE**, que le serveur vérifie.

| Rôle | Regarder les vidéos et leurs annotations | Importer, annoter, renommer, supprimer |
| --- | --- | --- |
| Entraîneur principal | ✔ | ✔ |
| Entraîneur adjoint | ✔ | ✔ |
| Préparateur physique | ✔ | ✔ (vidéos de geste technique) |
| Joueur | ✔ (consultation, export) | — |
| Sans équipe | — (403, journalisé) | — |

## 4. API et données

- Endpoints (OpenAPI 0.6.0) :
  - `GET` et `POST /teams/{id}/videos` ;
  - `GET /teams/{id}/videos/usage` ;
  - `GET`, `PUT` et `DELETE /videos/{id}` ;
  - `GET /videos/{id}/stream-url` ;
  - `GET /videos/{id}/stream` (Range) ;
  - `GET` et `POST /videos/{id}/annotations` ;
  - `PUT` et `DELETE /annotations/{id}`.
- Migration Flyway **V4** : tables `media`, `video_annotation` et `overlay`, conformes au §9. Les images-clés et les marqueurs sont stockés en JSON validé.
- Correction transverse : un paramètre de requête manquant renvoie maintenant `400 MALFORMED_REQUEST`, et non plus une erreur 500.

## 5. Point d'attention : vidéos MP4 dans l'application desktop

Le moteur Chromium de l'application desktop ne contient pas le décodeur H.264 (constat de la phase 5).

- **Import depuis l'application desktop** : la vidéo est convertie en WebM **avant** l'envoi, donc elle est lisible partout.
- **Import en MP4 depuis le navigateur** : la vidéo se lit dans le navigateur. L'application desktop affiche alors un message qui invite à l'ouvrir dans le navigateur ou à la réimporter depuis l'application.

Une conversion côté serveur, ou à la demande dans l'application desktop, supprimerait cette limite. C'est un choix à faire avec le référent.

## 6. Vérifications

| Vérification | Résultat |
| --- | --- |
| Tests backend | **32/32**, dont `VideoApiTest` (4 scénarios) : import puis lecture par plages avec adresse signée (refus si l'adresse est falsifiée, absente ou destinée à une autre vidéo) ; contrôles (consentement, signature, taille, quota) ; annotations versionnées et validées ; droits par rôle |
| Tests desktop (relais local) | 9/9, dont l'envoi de 24 Mo et la relecture d'une plage à travers le relais |
| Tests web | 143/143, dont 4 pour l'éditeur : pose image par image, correction sans doublon, interpolation, courbes, marqueurs, aller-retour avec le serveur |
| Essai sous Windows (10 décembre 2026) | **Validé** par l'utilisateur dans l'application desktop : import MP4 converti en WebM, envoi, annotation, **R-01** (synchronisation en pause, au ralenti, en avance rapide et image par image) et **R-02** (zoom et déplacement pendant la lecture). Correction apportée pendant l'essai : la base H2 locale se fermait après une mise en veille (`DB_CLOSE_DELAY=-1`). |
| Essai de bout en bout ici, avec le vrai serveur et la vraie interface | Import de la vidéo WebM de démonstration (consentement exigé), envoi, ouverture. Un point et une courbe posés à trois images différentes, un marqueur ajouté, enregistrement (Ctrl+S), rechargement : l'annotation est retrouvée. Lecture avec les surimpressions, zoom molette à 6× pendant la lecture. Compte joueur : consultation et lecture, sans import ni outils d'édition. |

## 7. Essai sous Windows

1. Relancer `lancer-backend.cmd`, qui applique la migration V4, puis `lancer-web.cmd` et `lancer-desktop.cmd`. Ce dernier recompile le relais local.
2. Dans le navigateur, se connecter en coach, ouvrir **Analyse vidéo**, puis **Importer une vidéo** : `exemples-videos/exemple-match-pick-and-roll.mp4`. Cocher le consentement et envoyer.
3. Sur la page de la vidéo :
   - cliquer sur **Point**, puis sur un joueur ;
   - appuyer plusieurs fois sur « . » pour avancer de quelques images, puis cliquer de nouveau ; répéter deux ou trois fois ;
   - ajouter une **Courbe** de la même façon, puis un marqueur ;
   - **Enregistrer**.
4. **Recette R-01** : lire en 0,25×, 1× et 2×, mettre en pause, avancer image par image. Le point et la courbe doivent rester sur le joueur.
5. **Recette R-02** : pendant la lecture, zoomer à la molette, puis déplacer la vue. La vidéo doit continuer sans coupure et les surimpressions doivent suivre la vue.
6. Dans l'application desktop, importer la même vidéo : elle est convertie, puis envoyée. L'ouvrir et refaire les essais 4 et 5.
