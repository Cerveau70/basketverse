# Phase 0 — Note de faisabilité et décisions d'architecture

Projet BASKETVERSE · Phase 0 « Cadrage et prototypes » (S1–S2) · rédigée le 3 décembre 2026

Objectif de la phase (feuille de route) : lever les deux risques techniques majeurs avant d'engager le reste, et préparer le jalon **J0 — Faisabilité** (15 janvier 2027).

## 1. Synthèse

| Critère J0 | État | Preuve |
| --- | --- | --- |
| Un point coloré reste calé sur la vidéo en pause, seek et ralenti | **Validé en navigateur** (Chromium 158) | 21 mesures automatisées, pire écart **0,21 image** (`docs/j0-mesure-synchronisation.json`) |
| Zoom 8× pendant la lecture, surimpressions qui suivent | **Validé en navigateur** | Lecture continue pendant le zoom ; écart ≤ 0,12 image à 4,2× |
| JCEF ouvre React avec une scène WebGL sur Windows, macOS et Linux | **Windows : validé** (3 déc. 2026) · macOS et Linux : à faire | Fenêtre JavaFX chargeant React via JCEF, pont JCEF détecté, menus natifs, vidéo annotée synchronisée (§8) |
| Pont : commande non déclarée rejetée et journalisée (préfigure R-07) | **Validé** côté Java et côté navigateur | Tests JUnit + essai de bout en bout client TypeScript ↔ répartiteur Java |

**Verdict provisoire : faisable.** Le risque « synchronisation vidéo » est levé. Le risque « JCEF multi-OS » est levé sous Windows ; le go J0 exige encore l'exécution sous macOS et Linux, selon la procédure du §6.

## 2. Livrables de la phase

| Livrable (feuille de route) | Emplacement |
| --- | --- |
| Dépôt avec les 3 projets | `basketverse-web/`, `basketverse-backend/`, `basketverse-desktop/` |
| Intégration continue | `.github/workflows/ci.yml` — web, backend, desktop sur Windows/macOS/Linux, lint OpenAPI |
| Conventions (TypeScript strict, revue) | `CONTRIBUTING.md`, `tsconfig.json` (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) |
| Squelette OpenAPI | `contracts/openapi/openapi.yaml` — toutes les ressources du §11, sécurité JWT, erreurs RFC 9457, schéma `Overlay` |
| Schéma JSON partagé du pont | `contracts/bridge/bridge.schema.json` — enveloppe v1, liste blanche, charges utiles typées |
| Prototype vidéo | `basketverse-web/src/prototypes/video/`, moteur `src/engine/` |
| Prototype JCEF | `basketverse-desktop/` + onglet « Scène 3D » du frontend |
| Note de faisabilité | ce document |

## 3. Prototype vidéo — résultats

**Méthode.** Une vidéo synthétique (`public/demo/`, générée par `scripts/gen_demo.py`) montre un ballon orange sur une trajectoire analytique connue. La surimpression « Ballon » (anneau cyan) reprend cette trajectoire. `scripts/sync_check.py` pilote Chromium, capture l'écran *après composition* et mesure l'écart entre le centre du ballon (pixels vidéo) et celui de l'anneau (pixels canvas).

**Résultats (Chromium 158, 21/21 mesures valides) :**

| Situation | Pire écart |
| --- | --- |
| Pause après seek (4 instants) | 0,21 image |
| Image par image (3 pas) | 0,18 image |
| Lecture 0,25× / 1× / 2× | 0,15 / 0,11 / 0,20 image |
| Zoom molette 4,2×, pause puis lecture 0,25× | 0,12 image |

L'écart résiduel (≈ 1 à 2 px vidéo) correspond à l'arrondi de l'encodage et de la détection, pas à un décalage temporel.

**Constat qui a changé l'architecture.** Première version : `<video>` affichée par le navigateur, surimpressions dans un canvas superposé. Mesure : **1,3 à 1,8 image de décalage** en lecture et en image par image. En effet, le compositeur de Chromium présente l'image vidéo avant que le canvas ne soit redessiné. Ce décalage dépasse le seuil d'alerte de la feuille de route (« > 1 image au ralenti »).

## 4. Décisions d'architecture

**D1 — Vidéo et surimpressions dans le même canvas, avec une horloge unique fournie par l'image elle-même.** À chaque image d'affichage, on capture l'image vidéo courante (`new VideoFrame(video)`, WebCodecs), on prend son horodatage comme temps, puis on dessine l'image et les surimpressions à cet instant exact. La synchronisation est garantie par construction (parade du §17 : « horloge unique basée sur le temps vidéo, rendu canvas »). Repli sans WebCodecs : `drawImage(video)` + `requestVideoFrameCallback`.

**D2 — Coordonnées normalisées du média (0–1) pour toutes les images-clés.** Elles sont indépendantes de la taille d'affichage et du zoom (F-VID-07), et c'est le format du schéma `Overlay` de l'OpenAPI. Les tailles de points et de traits restent constantes à l'écran pour la lisibilité.

**D3 — Moteur commun `src/engine/`** (F-TAC-07) : `timeline.ts` (Catmull-Rom non uniforme, repli linéaire, tracé progressif), `viewport.ts` (zoom 1–8×, panoramique borné, zoom au curseur, zoom sur rectangle), `renderOverlays.ts`. Le tableau tactique et la bibliothèque réutiliseront ce moteur.

**D4 — Tolérance d'une demi-image aux bornes de vie d'un point.** Le WebM horodate à la milliseconde : sans cette tolérance, un point posé sur la dernière image disparaissait sur cette image.

**D5 — JCEF en rendu hors écran recopié dans un `PixelBuffer` JavaFX** (`FxOsrBrowser`, `FxBrowserView`). JCEF est conçu pour Swing ; `SwingNode` n'accepte pas les composants lourds et le rendu OSR standard de JCEF passe par un GLCanvas AWT. On reçoit donc les images BGRA de Chromium et on les affiche en JavaFX natif, avec relais souris, molette, pincement et clavier. `FxOsrBrowser` est placé dans le paquet `org.cef.browser`, car la classe de base y est package-private (même approche que JetBrains). Coût : deux copies mémoire par image. Si la fluidité est insuffisante, on passera au rendu accéléré (`onAcceleratedPaint`, textures partagées), qui n'existe que dans les versions de JCEF postérieures au commit `d3de827` embarqué par jcefmaven 146.0.10. Alternative surveillée : CEFFX, un portage JavaFX de JCEF, pas encore publié sur Maven Central.

**D6 — Frontend servi par un serveur HTTP local (127.0.0.1, port aléatoire), pas en `file://`.** Le frontend a ainsi le même comportement qu'en navigateur (modules ES, fetch, WebCodecs, canvas non teinté). Les médias choisis par la boîte de dialogue native sont servis sous un **jeton opaque** avec requêtes partielles (Range), si bien que React ne voit jamais un chemin disque (§8.2). Une politique CSP stricte est appliquée, la navigation est limitée à cette origine et les fenêtres surgissantes sont bloquées.

**D7 — Pont par `CefMessageRouter` (`window.cefQuery`).** `BridgeDispatcher` est du Java pur, testable sans Chromium. Il valide la version, l'identifiant de corrélation, l'origine et la liste blanche, applique un délai d'expiration et assainit les journaux. La même liste blanche est appliquée côté TypeScript, y compris par l'adaptateur de repli navigateur.

**D8 — Versions retenues :** Java 21, JavaFX 21, jcefmaven 146.0.10 (CEF/Chromium 146), Spring Boot 4.1.2 (starter `webmvc`), React 19, Vite 8, TypeScript 7, Three.js 0.187. Three.js n'est chargé qu'à l'ouverture de la scène 3D, ce qui réduit le paquet initial de 780 Ko à 240 Ko (objectif « ouverture < 2 s »).

## 5. Ce qui n'a pas pu être vérifié dans cette session, et pourquoi

L'environnement de travail n'accède ni à Maven Central ni aux binaires Chromium de jcefmaven. Par conséquent :

- Le code desktop a été compilé contre les **sources réelles de JCEF au commit `d3de827`** (celui de jcefmaven 146.0.10 ; une première version compilée contre la branche principale utilisait une API absente de ce commit, corrigé après le premier essai sous Windows) et de jcefmaven, avec JavaFX 11 et des substituts de compilation pour `PixelBuffer` (API JavaFX 13+). Les 15 tests JUnit passent : pont (9) et serveur local (6). **L'application n'a pas été lancée avec Chromium embarqué.**
- Le backend Spring Boot n'a pas été compilé ici. La CI le compile (`mvn verify`).
- La fluidité mesurée (≈ 60 i/s en 3D, 9 à 11 images vidéo perdues pendant les rafales de zoom) provient d'un Chromium sans affichage avec rendu logiciel. Il faut la remesurer sur des postes réels.

## 6. Procédure de validation J0 (à exécuter sur Windows, macOS et Linux)

1. `cd basketverse-web && npm ci && npm run build`
2. `cd basketverse-desktop && mvn -Dbasketverse.devTools=true javafx:run` (premier lancement : téléchargement de Chromium, environ 100 Mo)
3. Onglet **Scène 3D** : « WebGL 2 : Oui », fluidité ≥ 55 i/s.
4. Barre d'état : « Chromium → » et « JavaFX ← » ≥ 55 i/s pendant la lecture vidéo.
5. Onglet **Vidéo annotée** : importer une vidéo par le menu *Fichier › Importer* (Ctrl/Cmd+O), zoomer à la molette, au pincement et sur une zone pendant la lecture.
6. Mesure automatisée dans JCEF : `python3 basketverse-web/scripts/sync_check.py --cdp http://127.0.0.1:9222`. Critère : `pire_ecart_en_images` < 1.
7. Onglet **Pont** : « Envoyer une commande non déclarée » doit afficher « refusé (UNKNOWN_COMMAND) » et une ligne `REJETÉ` dans le journal Java.

Repli prévu par la feuille de route si un OS échoue : livrer la version navigateur, et le desktop sur deux OS d'abord.

## 7. Points de vigilance

- **macOS** : JCEF (AWT) et JavaFX se disputent le fil principal d'AppKit. C'est le point le plus susceptible d'échouer au J0 ; il faut le tester en premier.
- **Clavier dans JCEF** : les événements sont synthétiques (sans scancode sous Windows). À tester : accents, saisie IME, raccourcis. Les raccourcis applicatifs passent de toute façon par les menus JavaFX, puis `system.event`.
- **Écrans 4K** : chaque copie OSR pèse 33 Mo par image ; il faut mesurer avant d'arbitrer D5.
- **Premier lancement hors ligne** : jcefmaven télécharge Chromium ; l'installateur (phase 7) devra l'embarquer.
- **Vidéos réelles** : la démo est synthétique (30 i/s, sans B-frames). Il faut valider avec des vidéos de match H.264 en 50/60 i/s fournies par le référent (consentement des joueurs, §17).

## 8. Essai sous Windows (3 décembre 2026)

Poste du projet : Windows, Intel UHD Graphics, OpenJDK 21.0.13 (Microsoft), lancement par `lancer-desktop.cmd` (Maven Wrapper, sans Maven installé).

- **Navigateur** : WebGL 2 actif (ANGLE / Direct3D 11), scène 3D à 144 i/s ; pont en repli navigateur conforme (`fs.readAny` refusé, `UNKNOWN_COMMAND`).
- **Desktop, premier essai** : la fenêtre s'ouvre, React est chargé par JCEF, le badge « Desktop » confirme le pont `cefQuery`, la vidéo annotée reste synchronisée. Fluidité insuffisante : Chromium 30 i/s, JavaFX 21 i/s.
- **Corrections** : cadence hors écran réglée à 60 i/s (`windowless_frame_rate`, 30 par défaut dans CEF) et transfert vers JavaFX limité aux zones modifiées de chaque image.
- **Second essai** : jugé satisfaisant par l'équipe (« c'est ok »). Les valeurs i/s exactes restent à relever dans le rapport de recette J0.
- **Corrections annexes** : alignement de `FxOsrBrowser` sur JCEF `d3de827` (le rendu accéléré n'existe pas dans ce commit), Maven Wrapper et script de lancement Windows (gestion de la politique d'exécution PowerShell et des fichiers verrouillés par OneDrive).

## 9. Suite : phase 1 — Fondations (S2–S5)

Design system (Tailwind, shadcn/ui, Radix) repris des jetons actuels ; schéma du profil de sport et profil Basketball (F-GEN-01/02) ; socle Spring Boot (PostgreSQL, Flyway, entités `user`, `membership`, `team`, `player`, `sport_profile`) ; JWT court avec rafraîchissement, autorisation par rôle et par équipe.
