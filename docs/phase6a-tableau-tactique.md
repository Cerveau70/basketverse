# Phase 6a — Moteur d'animation et tableau tactique

Projet BASKETVERSE · Phase 6a, deuxième module · rédigé le 10 décembre 2026

Exigences couvertes : F-TAC-01 à F-TAC-08 (cahier des charges §5.7). Ce module prépare aussi la recette R-03 : séquence de 5 étapes animée, enregistrée, rouverte et exportée en PDF.

## 1. Fonctionnalités

| Exigence | Réalisation |
| --- | --- |
| F-TAC-01 Terrain complet ou demi-terrain, vue de dessus (Konva) | Terrain dessiné avec Konva à partir du **profil de sport** : les dimensions (28 × 15 m) et les marquages (raquette, ligne à 3 points, lancer franc, cercle central, zone de non-charge) sont lus dans le profil. Un sport sans marquage connu obtient un rectangle et sa ligne médiane. Le choix entre terrain complet et demi-terrain se fait dans la fiche du système. |
| F-TAC-02 Éléments | Joueurs de l'équipe (cercles numérotés), adversaires (X1, X2…), ballon (avec son porteur), cônes, zones de positionnement, de tir et de blocage (taille réglable). |
| F-TAC-03 Tracés | Déplacement (trait plein), passe (tirets), dribble (zigzag), ligne de course (pointillés), écran (barre perpendiculaire), annotation texte. Les tracés se font à main levée et sont lissés automatiquement. |
| F-TAC-04 Interactions | Glisser-déposer, déplacement libre, numéro et couleur modifiables, gomme, suppression, **annuler / rétablir** (Ctrl+Z, Ctrl+Y). Une saisie au clavier compte pour une seule annulation. |
| F-TAC-05 Séquences multi-étapes | Chaque étape garde les positions de départ et les tracés joués pendant sa durée. Commandes : lecture, pause, étape précédente et suivante, réinitialisation, vitesse 0,5× à 2×. **Nouvelle étape** crée l'étape suivante en plaçant chaque élément au bout de son tracé et le ballon chez le receveur de la passe. |
| F-TAC-06 Enregistrer, modifier, dupliquer, réutiliser ; export PNG et PDF via JavaFX | Enregistrement sur le serveur (Ctrl+S), duplication, suppression. Export de l'étape affichée en **PNG** et de toutes les étapes en **PDF** (une page par étape, avec la fiche du système). En desktop, l'enregistrement passe par le pont (`export.save`, boîte de dialogue native) ; dans le navigateur, le fichier est téléchargé. Les menus **Fichier › Exporter** de l'application desktop agissent aussi sur le tableau. |
| F-TAC-07 Moteur d'animation commun | `src/engine/tactic/` réutilise le moteur de trajectoires de la vidéo (`timeline.ts`, Catmull-Rom non uniforme). Le dessin d'un tracé et le chemin suivi pendant l'animation sont **la même polyligne** : un joueur suit exactement la flèche dessinée. Même système de coordonnées normalisées (0–1) que les surimpressions vidéo. La bibliothèque des systèmes s'appuiera sur ce module. |
| F-TAC-08 Grand espace de travail, souris et tactile | Terrain sur toute la largeur disponible. Sur tablette (1024 px), les propriétés passent sous le terrain. Souris et tactile utilisent les mêmes événements de pointeur ; placement et tracés testés au toucher. |

### Règles d'animation

- Un tracé **commencé sur un joueur** (ou un cône) est rattaché à cet élément. Pendant l'étape, l'élément suit ce tracé, puis rejoint sa position de l'étape suivante si elle a été modifiée. Un nouveau tracé remplace l'ancien tracé du même élément.
- Une **passe** commencée sur le ballon, sur son porteur ou au bout du déplacement du porteur est rattachée au ballon. Elle part à mi-étape : le porteur termine d'abord son dribble ou son déplacement, puis il passe. En fin de passe, le joueur le plus proche (1,5 m au plus) devient porteur.
- Le ballon suit son porteur. Un ballon déposé à moins de 0,9 m d'un joueur lui est confié.
- Un élément déplacé à la main d'une étape à l'autre, sans tracé, glisse en douceur vers sa nouvelle position.
- Pendant la lecture, les tracés de l'étape apparaissent estompés et se dessinent au fur et à mesure.

### Raccourcis clavier

V sélection · J joueur · A adversaire · B ballon · C cône · D déplacement · P passe · R dribble · L course · S écran · T texte · E gomme · N nouvelle étape · Suppr supprimer · Espace lecture/pause · ← → étapes · Début réinitialiser · Ctrl+Z / Ctrl+Y · Ctrl+S.

## 2. Règles appliquées par le serveur (§7.1)

- Les coordonnées sont comprises entre 0 et 1. Les identifiants, couleurs (`#rrggbb`) et longueurs de texte sont bornés. Sinon : `400 VALIDATION_ERROR`.
- Un système compte 1 à 30 étapes, chacune d'une durée de 0,3 à 20 s, avec au plus 60 éléments et 80 tracés.
- Chaque étape doit être cohérente :
  - pas d'identifiant en double ;
  - les zones ont des dimensions ;
  - seul le ballon a un porteur, et ce porteur est un joueur présent sur l'étape ;
  - un tracé suit un élément présent ;
  - une annotation a un texte.

  Sinon : `422 INVALID_SCENE`, avec un message en français qui indique l'étape fautive.
- **Verrouillage optimiste** : un enregistrement porte la version lue. Si quelqu'un a enregistré entre-temps : `409 STALE_VERSION`. L'interface propose alors de recharger ou de dupliquer.
- La durée totale est calculée par le serveur.
- La suppression est logique.
- Une duplication garde la trace de l'original (`sourceId`). C'est la base de la personnalisation des systèmes livrés (F-SYS-04).

## 3. Droits

| Rôle | Lire les systèmes de l'équipe | Créer, modifier, dupliquer, supprimer |
| --- | --- | --- |
| Entraîneur principal | ✔ | ✔ |
| Entraîneur adjoint | ✔ | ✔ |
| Préparateur physique | ✔ | — |
| Joueur | ✔ (consultation, animation et export) | — |
| Sans équipe | — (403, journalisé) | — |

## 4. API et données

- Endpoints (OpenAPI 0.5.0) :
  - `GET` et `POST /teams/{id}/tactics` ;
  - `GET`, `PUT` et `DELETE /tactics/{id}` ;
  - `POST /tactics/{id}/duplicate`.

  Schémas : `TacticElement`, `TacticDrawing`, `TacticStep`, `TacticInput`, `TacticView`, `TacticSummary`.
- Migration Flyway **V3** :
  - table `tactic_system`, qui contient la fiche (F-SYS-01), la version et le lien vers l'original ;
  - table `tactic_step`, dont les éléments et les tracés sont stockés en JSON après validation.

  Un `team_id` vide est réservé aux systèmes livrés de la bibliothèque, qui viendront avec le module Bibliothèque.
- Tableau de bord : la carte « Systèmes récemment utilisés » affiche maintenant les vrais systèmes de l'équipe (les plus récemment modifiés) et n'est plus une donnée de démonstration.
- Démonstration : le système **« Horns — pick and roll »** (demi-terrain, 4 étapes) est ajouté à l'équipe de démonstration, y compris sur une base déjà créée.

## 5. Vérifications

| Vérification | Résultat |
| --- | --- |
| Tests backend | **28/28**, dont `TacticApiTest` (4 scénarios) : système de démonstration, cycle complet avec version périmée et duplication, cohérence des étapes, droits par rôle |
| Tests web | 139/139, dont 13 pour le moteur du tableau : tracés, zigzag, écran, simplification, lecture, passe, étape suivante, annuler/rétablir, terrain piloté par le profil |
| Essai de bout en bout ici, avec le vrai serveur et la vraie interface | Placement d'un adversaire, tracés (déplacement, dribble, passe), annuler/rétablir, glisser d'un joueur, nouvelle étape, lecture, Ctrl+S, rechargement (2 étapes retrouvées), export PDF (une page par étape). Joueur et préparatrice : consultation sans outils de modification. Tablette tactile : placement au toucher. |
| Essai sous Windows (10 décembre 2026) | **Validé** par l'utilisateur sur son poste : tests backend, tableau de bord, tableau tactique |
| Fluidité (seuil de la feuille de route : 60 i/s avec 30 éléments) | **59 i/s** pendant la lecture d'une étape à 30 éléments et 20 tracés, dans un Chromium sans carte graphique sur 2 cœurs |

## 6. Essai sous Windows

1. Lancer `lancer-backend.cmd`. La migration V3 et le système de démonstration s'ajoutent tout seuls.
2. Lancer `lancer-web.cmd` (ou `lancer-desktop.cmd`), puis se connecter en coach et ouvrir **Tableau tactique**. Le système « Horns — pick and roll » s'ouvre ; appuyer sur **Lecture**.
3. Recette R-03 :
   - cliquer sur **Nouveau** ;
   - tracer quelques déplacements et une passe depuis le porteur ;
   - appuyer sur **N** pour créer l'étape suivante, et recommencer jusqu'à 5 étapes ;
   - lancer la lecture, puis **Enregistrer** ;
   - fermer l'application et la rouvrir : le système est retrouvé ;
   - **Exporter › Toutes les étapes (PDF)**.
4. En desktop, vérifier aussi **Fichier › Exporter en PDF** (Ctrl+Maj+E).
