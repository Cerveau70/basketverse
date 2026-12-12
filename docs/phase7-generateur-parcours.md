# Phase 7 (avancée) — Générateur d'applications, parcours multimédia et piste sonore

Projet BASKETVERSE · rédigé le 11 décembre 2026

Ce lot réalise le cœur de l'énoncé : **un générateur d'applications tous sports** qui produit des **parcours d'auto-entraînement en texte, vidéo et son**. Il a été avancé avant la fin de la phase 6 pour le rapport de projet.

Exigences couvertes :

- F-GEN-03 : éditeur de parcours ;
- F-GEN-04 : assistant de génération et paquet ;
- F-GEN-05 : nouveau sport sans modification du code, vérifié par le test **R-08** ;
- F-GEN-06 : contenus réutilisables et versionnés ;
- F-GEN-07 : suivi de progression ;
- F-VID-09 : piste de commentaire et sous-titres pédagogiques.

## 1. Fonctionnalités

| Exigence | Réalisation |
| --- | --- |
| F-GEN-03 Éditeur de parcours | **Parcours** est un nouveau module. L'encadrement compose des étapes ordonnées à partir de 7 natures de contenu : texte (markdown), vidéo (avec une annotation : points, courbes, commentaire, sous-titres), son (avec transcription), image, quiz, exercice de la bibliothèque, schéma animé du tableau tactique. Pour chaque étape, on peut fixer un titre, un **temps minimal** et une **version figée**. Le parcours est publié ou laissé en brouillon. |
| F-GEN-06 Contenus versionnés | Chaque contenu de la bibliothèque est réutilisable dans plusieurs parcours. Si son corps change, le serveur crée la **version n+1**. Les anciennes versions restent lisibles, et un parcours peut rester figé sur une version donnée. Un contenu utilisé ne peut pas être supprimé (`409 CONTENT_IN_USE`). |
| F-GEN-07 Progression | Le joueur suit les étapes dans l'ordre. Le **temps passé** est envoyé toutes les 10 s, et seulement quand la page est visible. Une étape est **terminée** une fois le temps minimal atteint. Le **quiz est corrigé par le serveur** : il faut 70 % pour valider, le meilleur score et le nombre d'essais sont conservés. L'encadrement voit, pour chaque joueur : étapes terminées, temps passé, réussite aux quiz. |
| F-GEN-04 Assistant de génération | Réservé à l'administrateur, en 4 étapes : 1) profil de sport, nom de l'application, couleur d'accent, première équipe ; 2) modules activés ; 3) contenus : parcours copiés d'une équipe existante et/ou **parcours de découverte construit uniquement à partir du profil** ; 4) génération. Le résultat est une équipe dédiée : l'interface prend le **nom et la couleur** de l'application et masque les modules non retenus. Le **paquet ZIP** `basketverse-app-package/1` contient `manifest.json`, `sport-profile.json`, `contents/`, `paths/` et `media/`. |
| F-GEN-05 / R-08 Nouveau sport | **Ajouter un sport (profil JSON)** passe par les mêmes contrôles qu'au démarrage, et une version existante n'est jamais réécrite. Deux exemples sont fournis dans `contracts/sport-profile/examples/` : **Football**, et **Aérocrosse**, un sport fictif (3 postes, 6 joueurs, notation de 0 à 5, manches). Le test R-08 importe l'Aérocrosse, génère une application, joue le parcours de découverte et exporte le paquet. **Aucune ligne de code métier n'est modifiée.** |
| F-VID-09 Piste sonore et sous-titres | Dans l'éditeur d'annotations, l'onglet **Son et sous-titres** permet d'**enregistrer au micro** (MediaRecorder) ou d'**importer** un son, puis de le **caler** sur la vidéo (décalage). On y place aussi des **sous-titres** sur des intervalles précis. Le son suit la lecture, la pause, la vitesse et les déplacements, avec un recalage au-delà de 0,15 s. Les sous-titres sont peints dans l'image : ils apparaissent donc aussi dans les captures PNG et les fiches PDF. |

## 2. Règles appliquées par le serveur

- **Corps des contenus.** Le serveur valide chaque corps selon sa nature et ne garde que les champs connus.
  - Les médias, exercices et schémas cités doivent appartenir à l'équipe (ou à la bibliothèque, pour les schémas).
  - Un quiz compte de 1 à 30 questions, et chaque question de 2 à 6 propositions.
  - Les **bonnes réponses ne sont jamais envoyées au joueur**.
- **Progression.**
  - Un envoi de temps compte au plus 120 s.
  - Une étape de quiz ne se valide qu'en répondant (`422 QUIZ_REQUIRED`).
  - Une étape terminée trop tôt est refusée (`422 MIN_TIME_NOT_REACHED`).
  - Seul le joueur concerné enregistre sa progression : l'aperçu de l'encadrement ne laisse aucune trace.
- **Parcours.**
  - Les modifications sont protégées par un **verrou optimiste** (`409 STALE_VERSION`).
  - Les étapes conservées gardent leur identifiant, donc la progression déjà acquise.
  - Un parcours dépublié disparaît pour les joueurs.
- **Médias (sons et images).**
  - Le type est reconnu par la **signature du fichier** : MP3, OGG, WAV, M4A, WebM, PNG, JPEG, WebP. Sinon : `415 UNSUPPORTED_MEDIA`.
  - Taille maximale et quota de l'équipe s'appliquent comme pour les vidéos.
  - La lecture passe par la même adresse signée (6 h) avec plages HTTP.
- **Sous-titres et commentaire.**
  - Un sous-titre doit finir après son début et commencer avant la fin de la vidéo.
  - Le commentaire doit être un **son** de la même équipe.
- **Génération.**
  - Les modules et la couleur (`#RRGGBB`) sont vérifiés.
  - Textes, quiz, vidéos, sons et images sont copiés avec leurs fichiers.
  - Les exercices et schémas, liés au terrain du sport d'origine, ne sont pas transposés et sont listés dans le résultat.

## 3. Droits

| Rôle | Contenus et parcours | Lecture des parcours | Progression | Générateur et ajout de sport |
| --- | --- | --- | --- | --- |
| Administrateur | ✔ | ✔ | — | ✔ |
| Entraîneurs, préparateur physique | ✔ (SESSIONS_WRITE) | ✔ (aperçu) | Suivi de toute l'équipe | — (403) |
| Joueur | — (403) | Parcours **publiés** | **La sienne uniquement** | — (403) |

## 4. API et données

- OpenAPI **0.8.0** :
  - médias : `GET` et `POST /teams/{id}/media` ;
  - contenus : `GET` et `POST /teams/{id}/contents`, `GET`, `PUT` et `DELETE /contents/{id}`, `GET /contents/{id}/versions/{n}` ;
  - parcours : `GET` et `POST /teams/{id}/paths`, `GET`, `PUT` et `DELETE /paths/{id}` ;
  - progression : `GET /paths/{id}/play`, `POST /paths/{id}/steps/{step}/time | complete | quiz`, `GET /paths/{id}/progress` ;
  - générateur : `POST /sports`, `GET /generator/options`, `GET` et `POST /generated-apps`, `GET /generated-apps/{id}/package` ;
  - annotations : champs `commentaryMediaId`, `commentaryOffset` et `captions`.
- Migration **V6** :
  - `content` et `content_version`, `learning_path` et `path_step`, `path_progress`, `generated_app` ;
  - colonnes de commentaire et de sous-titres sur `video_annotation`.
- Données de démonstration : le parcours **« Attaquer la zone 2-3 »** (texte, schéma animé Horns, exercice, quiz de 3 questions), publié pour l'équipe U18.

## 5. Tests

- Backend : **41/41** (4 nouveaux).
  - `LearningApiTest` couvre trois cas :
    - contenus versionnés et réutilisés ;
    - progression et quiz corrigés par le serveur, avec les droits ;
    - piste de commentaire et sous-titres.
  - `GeneratorApiTest` (**R-08**) : sport fictif, application générée, paquet ZIP vérifié.
- Web : **147/147** (4 nouveaux).
  - Sous-titres et synchronisation du commentaire.
  - Rendu markdown sûr, sans HTML injecté.
- Parcours de bout en bout (navigateur) :
  - **Vidéo.** Import d'un son, ajout de 2 sous-titres, enregistrement. Le son joue pendant la lecture et s'arrête à la pause.
  - **Encadrement.** Contenu vidéo créé à partir de l'annotation commentée, puis ajouté au parcours.
  - **Joueur.** Il suit le parcours : texte (temps minimal), schéma animé, vidéo commentée, exercice. Il échoue au quiz (1/3), puis le réussit (3/3).
  - **Suivi.** L'encadrement voit « 2/5 étapes, 100 % aux quiz ».
  - **Administrateur.** Il importe l'Aérocrosse et génère « Aérocrosse Académie » : couleur bleue, 5 modules, 2 parcours. Il télécharge le paquet (10 fichiers, vidéo comprise).

## 6. Limites connues

- Le paquet se télécharge depuis le **client web**. Le conteneur desktop n'a pas encore de gestionnaire de téléchargement JCEF, et le contrat du pont (`export.save`) n'accepte que PNG et PDF.
- L'**export de la vidéo annotée** en fichier vidéo (F-VID-10, seconde moitié) reste prévu en phase 6b. La capture d'image et la fiche PDF existent déjà.
- La réimportation d'un paquet dans une autre installation n'est pas demandée par le cahier des charges. Elle est réservée à une évolution.
