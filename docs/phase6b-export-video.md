# Phase 6b — Export de la vidéo annotée (F-VID-10)

F-VID-10 demande la « sauvegarde et réutilisation des annotations par vidéo ; export de la vidéo annotée (via JavaFX) ou capture d'image ». La sauvegarde des annotations (phase 6a), la capture PNG et la fiche PDF (phase 5) existaient déjà. Cette étape ajoute **l'export de la vidéo annotée**.

## Utilisation

Dans **Analyse vidéo**, menu **Exporter › Vidéo annotée…** :
- **séquence** : début et fin, en secondes ; le bouton « Ici » reprend la position actuelle. 1 s au minimum, 15 min au maximum ;
- **résolution** : 1080p (1920 px au plus), 720p ou 480p ;
- **son** : son d'origine, piste de commentaire (F-VID-09) si l'analyse en a une ;
- **format** : **MP4**, lisible partout, ou WebM dans l'application desktop ; WebM dans le navigateur.

La progression s'affiche et l'export peut être annulé.

## Fonctionnement

1. **Rendu par React, avec le moteur commun** (F-TAC-07). Chaque image de la vidéo est peinte avec `renderOverlays` (points, courbes, flèches) et `renderCaptions` (sous-titres), au temps exact de l'image (`requestVideoFrameCallback`), exactement comme dans le lecteur. Le dessin des sous-titres a été sorti du lecteur vers `engine/renderCaptions.ts` pour être partagé. Les tailles gardent les proportions vues à l'écran (mise en page logique de 1280 px).
2. **Son** : le son d'origine et la piste de commentaire sont mixés (Web Audio). Le commentaire suit la même règle de synchronisation que le lecteur (`commentaryTime`).
3. **Enregistrement** en temps réel en WebM (VP9 + Opus si possible, débit adapté à la résolution). La fenêtre doit rester visible pendant le rendu.
4. **Enregistrement du fichier par le pont**, avec la nouvelle commande `video.export`, envoyée par morceaux de 32 Mo (spécification du pont, §4.2).
   - Desktop : JavaFX assemble les morceaux, ouvre la boîte de dialogue native et, en MP4, convertit avec FFmpeg. Il utilise H.264 du système s'il est disponible (Media Foundation sous Windows), sinon MPEG-4, avec un repli automatique ; le son est en AAC et l'index est placé en tête de fichier.
   - Navigateur : téléchargement en WebM.

## Vérifications

- Web : tests de `videoExport` (dimensions, séquence, découpage, format, sous-titres). 74 tests du pont, dont les nouveaux jeux d'essai `video.export` du contrat partagé.
- Desktop (Java) :
  - `VideoExportServiceTest` : ordre des morceaux, export abandonné, choix de l'encodeur, et **conversion réelle par FFmpeg** d'un WebM envoyé en 3 morceaux → MP4 avec son AAC, fichiers temporaires supprimés ;
  - `BridgeContractTest` : 75 cas ;
  - `BridgeDispatcherTest` : 10 cas.
- Navigateur, de bout en bout : vidéo de 8 s avec un point mobile, une passe progressive et un sous-titre, exportée en 480p. Le fichier reçu est un WebM VP9 + Opus, et une image extraite montre le point à la bonne position, la passe en cours de tracé et le sous-titre.
- **À faire sous Windows** : export MP4 dans l'application desktop (boîte de dialogue native, conversion avec Media Foundation).

## Limites

- Le rendu se fait en temps réel : exporter 2 minutes prend 2 minutes.
- Un WebM enregistré par le navigateur n'indique pas sa durée dans l'en-tête. Il se lit normalement, mais le déplacement dans le fichier peut être moins précis. Le MP4 du desktop n'a pas ce défaut.
- La vue exportée est le plan général : le zoom de lecture n'est pas reproduit.
