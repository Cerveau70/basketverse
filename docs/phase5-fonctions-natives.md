# Phase 5 — Fonctions natives

Projet BASKETVERSE · Phase 5 · rédigée le 5 décembre 2026

Livrable attendu (feuille de route) : *import vidéo et exports PDF/image opérationnels*.

## 1. Contenu de la phase

| Élément de la feuille de route | Réalisation |
| --- | --- |
| `file.open` | Boîte de dialogue native. Le dernier dossier utilisé est retrouvé d'une session à l'autre. React reçoit un identifiant et une URL locale, jamais de chemin. |
| `video.import` | Contrôle, analyse et, si nécessaire, **conversion en WebM** avec progression (§2). |
| `export.save` (PNG, PDF) | Capture de l'image affichée (vidéo, surimpressions et zoom compris) et **fiche d'analyse PDF** A4 paysage. Enregistrement dans la boîte de dialogue native, ou téléchargement dans le navigateur. |
| `notify.show` | Notification du système (Windows, Linux). Sous macOS, ou sans zone de notification, bandeau JavaFX aux couleurs de l'application. Un clic ramène la fenêtre et envoie `notify.clicked`. |
| `prefs.get/set`, `app.info` | Déjà en place (phases 3 et 4). |
| `system.event` | Raccourcis, plus `suspend` / `resume` (fenêtre réduite : la vidéo se met en pause) et `close-requested`. |
| Raccourcis gérés par JavaFX et relayés à React | Nouveau menu **Vidéo** (Ctrl+K, Ctrl+J, Ctrl+L, Ctrl+Maj+J/K, Ctrl+0) et exports dans **Fichier** (Ctrl+E, Ctrl+Maj+E). |

## 2. Décision : conversion des vidéos H.264 à l'import

**Constat.** Le Chromium embarqué par JCEF est compilé sans les codecs propriétaires (H.264, H.265, AAC), pour des raisons de licence de brevets. Une vidéo MP4/H.264, le format le plus courant et exigé par F-VID-01, ne s'y lit donc pas. Chrome et Edge, eux, la lisent dans le navigateur.

**Solution retenue.** À l'import, JavaFX analyse la vidéo avec FFmpeg. Si le Chromium embarqué ne sait pas la lire, il la convertit en **WebM (VP9 + Opus)** dans `~/.basketverse/media` :

- largeur réduite à 1920 px au plus ;
- une image-clé par seconde, pour un déplacement image par image réactif ;
- conversions de plus de 30 jours supprimées au démarrage, en attendant la bibliothèque serveur de la phase 6a.

FFmpeg est embarqué par Maven (`org.bytedeco:ffmpeg` 8.0.1-1.5.13, **build LGPL**, environ 30 Mo par système, seuls les binaires du système courant sont téléchargés).

**Débit mesuré** pour une vidéo 1080p sur 2 cœurs : environ 2,4 fois le temps réel. Un match de 90 minutes se convertit donc en moins de 40 minutes sur cette machine, plus vite sur un poste récent. La conversion tourne en arrière-plan : l'application reste utilisable, une barre de progression s'affiche, et une notification système signale la fin si l'application n'est pas au premier plan.

**Alternatives écartées :**
- Recompiler Chromium avec les codecs propriétaires : licence de brevets à acquérir, plusieurs heures de compilation par système.
- Décoder le H.264 en WebAssembly : trop lent pour de la 1080p en temps réel.
- N'accepter que le WebM en desktop : contraire à F-VID-01.

## 3. Écran « Analyse vidéo »

- Bouton **Importer une vidéo**, ou Ctrl+O depuis n'importe quel écran.
- Liste des vidéos importées pendant la session : durée, résolution, taille, codec, état, avancement de la conversion et mention « converti en WebM ».
- Lecteur du J0 (surimpressions synchronisées, zoom 8× en lecture) branché sur la vidéo sélectionnée, avec **Capture PNG** et **Fiche PDF**.
- La bibliothèque persistante côté serveur et l'éditeur d'annotations arrivent en phase 6a.

## 4. Tests

| Suite | Avant | Après | Ajouts |
| --- | --- | --- | --- |
| Desktop (JUnit) | 89 | 107 | Signatures de fichiers, décision « lisible ou à convertir », choix des encodeurs, lecture de la progression, **import de bout en bout avec le vrai FFmpeg** (MP4 non lisible → WebM, progression conforme au contrat, réimport sans conversion), refus d'un faux fichier vidéo |
| Web (Vitest) | 108 | 123 | 8 jeux d'essai de contrat, suivi d'import (événement avant la réponse, annulation, refus, échec), fiche PDF relue par pdf-lib, noms de fichiers d'export |

**Essai de bout en bout ici** (interface React réelle, répartiteur et service d'import Java réels, FFmpeg) :

1. Import d'un MP4 H.264 + AAC 720p de 6 s.
2. Conversion affichée de 1 % à 100 % en 6,8 s.
3. Lecture du WebM converti à 1280×720.
4. Capture PNG et fiche PDF enregistrées. Le PDF a été rendu et contrôlé visuellement.

## 5. Essai sous Windows

1. Lancer `lancer-backend.cmd`, puis `lancer-desktop.cmd`. Le premier lancement télécharge FFmpeg (environ 30 Mo).
2. Se connecter, ouvrir **Analyse vidéo** et importer un MP4 de téléphone ou de caméra.
3. Vérifier la barre de progression, puis la lecture, le zoom, et les raccourcis Ctrl+K, Ctrl+J et Ctrl+L.
4. **Fichier › Exporter en image (PNG)** puis **Exporter en PDF** : ouvrir les deux fichiers.
5. Réduire la fenêtre pendant une conversion : une notification Windows doit annoncer la fin. Un clic sur la notification ramène l'application.

### Résultat sous Windows (10 décembre 2026)

- **Application desktop** : la vidéo d'exemple MP4 H.264 + AAC (`exemples-videos/exemple-match-pick-and-roll.mp4`, générée par `scripts/gen_exemple_match.py`) est importée, convertie en WebM, puis lue dans le lecteur avec ses commandes. La durée de 0:24.01, contre 0:24.00 pour l'original, confirme que c'est bien le fichier converti qui est lu.
- **Navigateur (Chrome)** : la même vidéo est lue directement, sans conversion.
- Exports PNG/PDF, raccourcis et notification : en cours d'essai.

## 6. Incident corrigé : fenêtre blanche (code 21)

Après la mise à jour, la fenêtre restait blanche avec `ContentMainRun failed with exit code 21` : Chromium refusait un profil déjà utilisé. Sans `root_cache_path`, CEF partage le dossier `AppData\Local\CEF\User Data` avec les autres applications CEF du poste et avec d'éventuels processus orphelins. Corrections :

- profil propre à BASKETVERSE (`~/.basketverse/cef-profile`) ;
- arrêt des processus Chromium orphelins de BASKETVERSE au démarrage ;
- une seule instance de l'application ;
- échec de Chromium affiché sur l'écran d'accueil ;
- erreurs JavaScript et de chargement copiées dans le journal, et sortie de `lancer-desktop.cmd` copiée dans `basketverse-desktop\desktop.log`.

**Validé sous Windows le 7 décembre 2026** : l'application s'affiche et la recette R-07 donne encore 11/11.

## 7. Points ouverts

- Les vidéos importées ne sont pas encore enregistrées sur le serveur : c'est la phase 6a (streaming par plages, F-VID-01 à 08).
- L'export de la vidéo annotée (F-VID-10, « Devrait ») est prévu en phase 6b. FFmpeg est désormais disponible pour le réaliser.
- macOS et Linux : à essayer avec le jalon J0. La notification macOS utilise le bandeau JavaFX.
