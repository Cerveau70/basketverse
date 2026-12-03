# Phase 3 — Conteneur JavaFX + JCEF

Projet BASKETVERSE · Phase 3 (S6–S8) · rédigée le 3 décembre 2026 · contribue au jalon **J2 — Socle desktop** (12 mars 2027)

Livrable attendu (feuille de route) : *application desktop qui s'ouvre et charge le frontend*.

## 1. Contenu de la phase

| Élément de la feuille de route | Réalisation |
| --- | --- |
| Démarrage JavaFX, initialisation de Chromium embarqué | Écran d'accueil immédiat ; Chromium démarre en arrière-plan avec la progression affichée (téléchargement d'environ 100 Mo au premier lancement) ; message d'erreur lisible en cas d'échec |
| Chargement du build local ou du serveur Vite (§7.4) | Build servi en 127.0.0.1 (port aléatoire), ou serveur Vite avec `-Dbasketverse.devUrl` ; l'API est relayée sur la même origine |
| Thème AtlantaFX aligné sur le design system (NF-10) | Base AtlantaFX Primer (2.1.0) dont les couleurs sont remplacées par les jetons partagés `contracts/design-tokens/tokens.json` |
| Menus natifs (NF-10) | Fichier, Affichage, Aller à, Aide ; barre de menus du système sous macOS |
| Restriction de navigation à l'origine de l'application | Toute autre adresse est bloquée dans le conteneur ; un lien web cliqué par l'utilisateur s'ouvre dans le navigateur du système (jamais `file:` ni `javascript:`) |

## 2. Une seule identité visuelle (NF-10, R-09)

- **Source unique** : `contracts/design-tokens/tokens.json` (marque, thèmes sombre et clair, rayon, polices).
- **Côté React** : un test (34 vérifications) échoue si `styles/globals.css` s'écarte d'un seul jeton.
- **Côté JavaFX** : les jetons sont copiés dans le classpath par Maven, puis traduits en variables AtlantaFX (`-color-bg-default`, `-color-accent-emphasis`, etc.). Menus, boîtes de dialogue et écran d'accueil ont exactement les couleurs de l'interface.
- **Synchronisation du thème dans les deux sens** :
  - si l'utilisateur change le thème dans React, `prefs.set` l'enregistre et JavaFX change de thème ;
  - s'il le change par le menu *Affichage › Thème sombre* (Ctrl+Maj+L), JavaFX l'enregistre et envoie l'événement `prefs.changed` à React ;
  - une valeur inchangée n'est jamais renvoyée, donc il n'y a pas de boucle.
- Le réglage « Réduire les animations » suit le même circuit et désactive aussi le fondu de l'écran d'accueil.

## 3. Menus et raccourcis (§12)

| Menu | Entrées |
| --- | --- |
| Fichier | Importer une vidéo… (Ctrl+O), Quitter (Ctrl+Q) |
| Affichage | Thème sombre (Ctrl+Maj+L), Réduire les animations, Plein écran (F11), Plan général vidéo (Ctrl+0), Recharger (mode développeur) |
| Aller à | Tableau de bord, Effectif… Suivi (Ctrl+1 à Ctrl+9), Paramètres (Ctrl+,) |
| Aide | Visite guidée (phase 7), À propos (versions de l'application, de Chromium, de Java et de JavaFX) |

- Les raccourcis des menus restent à JavaFX même quand la vue web a le focus, puis sont relayés à React (`system.event`).
- **React n'accepte une destination « Aller à » que si elle est visible pour le rôle de l'utilisateur.** Par exemple, un joueur qui tape Ctrl+3 (tableau tactique) reste sur sa page. Le serveur contrôle de toute façon l'accès.

## 4. Confort

- La taille, la position et l'état agrandi de la fenêtre sont mémorisés. Si l'écran d'origine a disparu (écran externe débranché), la fenêtre est recentrée sur l'écran principal.
- Icônes de l'application de 16 à 256 px.
- La barre de diagnostic des images par seconde n'apparaît qu'en mode développeur (`-Dbasketverse.devTools=true`, utilisé par `lancer-desktop.cmd`).

## 5. Tests

| Projet | Tests | Résultat |
| --- | --- | --- |
| Desktop | 28 : pont 9, serveur local 8, thème 4, fenêtre 3, navigation 2, préférences 2 | verts (environnement de développement) |
| Web | 51 : moteur vidéo 13, profil de sport 4, jetons de design 34 | verts |
| Événements JavaFX → React | thème, animations, « Aller à », destination refusée pour un joueur | conformes dans Chrome, avec un pont simulé |

Comme en phase 0, AtlantaFX et Chromium ne sont pas téléchargeables dans l'environnement de développement : la compilation y a été vérifiée contre les vraies API de JCEF 146, et l'exécution réelle se fait sur le poste du projet (§6).

## 6. Essai sur le poste du projet

1. `lancer-backend.cmd`
2. `lancer-desktop.cmd`

À vérifier :
- l'écran d'accueil s'affiche aussitôt ;
- la fenêtre s'ouvre sur la page de connexion ;
- *Affichage › Thème sombre* bascule l'interface **et** les menus ;
- Ctrl+2 ouvre l'Effectif ;
- *Aide › À propos* affiche les versions ;
- à la réouverture, la fenêtre revient à sa taille et à sa position.

## 7. Points ouverts

- **JCEF sous macOS** : partage du fil principal entre AWT et JavaFX, à tester en premier.
- **Packaging** (`jpackage`, installateurs) : à tester dès S8 selon la feuille de route ; les installateurs sont livrés en phase 7.
- **Phase 4** : spécification complète du pont et scénario R-07 de bout en bout dans l'application desktop.
