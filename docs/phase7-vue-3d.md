# Vue 3D réaliste (F-IMM-02, avancée de la phase 7)

## Ce qui est livré

Bouton **2D / 3D** dans le tableau tactique, dans la fiche d'un système de la bibliothèque et dans le contenu « schéma » des parcours.

- **2D (vue de dessus, Konva)** : la vue d'édition imposée par F-TAC-01 ; elle reste la seule où l'on modifie.
- **3D** : relecture réaliste du même système, avec les mêmes données et **le même moteur d'animation** (`frameAt`, F-TAC-07). Les positions au sol ne sont jamais recalculées par la 3D.

| Élément | Réalisation |
|---|---|
| Terrain 3D | Parquet vernis en lames d'érable : teintes variées, joints décalés et veinage, avec une carte de relief et des reflets de l'éclairage. Les tracés (lignes de 5 cm) et les raquettes peintes sont **lus dans le profil de sport**, comme en 2D. Marge teintée et logo central. |
| Paniers | Embase rembourrée, poteau, potence, panneau en verre avec cadre et carré de visée, arceau à 3,05 m, filet maillé. Ils n'apparaissent que si le profil comporte des marquages de basket. |
| Salle | Tribunes en gradins garnies de spectateurs (instanciés pour rester fluide), panneaux le long du terrain, rampes d'éclairage, ombres portées, brouillard de profondeur. Les reflets viennent d'un environnement procédural, sans fichier à télécharger. |
| Joueurs | Athlètes articulés : hanches, cuisses, genoux, chaussures, short, maillot numéroté au dos et sur la poitrine, bras avec coudes, tête et cheveux ; teinte de peau stable par joueur. La foulée (cuisses, genoux, bras opposés) et l'orientation suivent la vitesse mesurée. À l'arrêt, un joueur regarde le ballon et un défenseur se met en position fléchie. |
| Ballon | Texture à grain et coutures, avec un état calculé à chaque image : **en main**, **dribble** (rebonds), **passe en l'air** (trajectoire en cloche selon la longueur de la passe) ou **au sol**. |
| Tracés | Rubans posés au sol (déplacement, passe en tirets, dribble en zigzag, course, écran avec sa barre, flèches) ; ils se dessinent progressivement pendant la lecture. |
| Caméras | Tribune (vue télé), derrière le panier, vue du dessus, hauteur de joueur, suivi du ballon. Rotation et zoom à la souris ou au doigt. |
| Mode dégradé (F-IMM-05) | Qualité haute : ombres 4096 px, anticrénelage, résolution ×2. Qualité basse : textures et ombres allégées, moins de spectateurs. « Réduire les animations » : rendu à la demande. Sans WebGL, un message renvoie vers la 2D. |
| Performance | Le moteur 3D (three.js, environ 190 Ko compressés) n'est téléchargé qu'à la première ouverture de la vue 3D. |

## Limites honnêtes

- Les athlètes sont des **modèles procéduraux** (formes géométriques articulées), pas des personnages scannés ni animés par capture de mouvement : réalistes dans leurs proportions et leur foulée, pas photoréalistes.
- La **carte de chaleur des tirs** (dernier point de F-IMM-02) demande des tirs saisis avec leur position, ce qui viendra avec la saisie des matchs (F-MAT-02 à 05).
- Les visites guidées (F-IMM-03) restent à faire en phase 7.

## Correctif associé (application desktop)

La fenêtre restaurée au lancement pouvait **déborder de l'écran** (bord droit coupé). Désormais, `WindowState.fitOn` la ramène entièrement dans l'écran qui la contient, ou la recentre si cet écran a disparu. Test ajouté.

## Fichiers

`basketverse-web/src/three/` contient :
- `scene3d.ts` (calculs purs, testés) ;
- `textures.ts` ;
- `Arena.tsx` ;
- `Athlete.tsx` ;
- `Tactic3DView.tsx` ;
- `ViewModeToggle.tsx`.

## Vérifications

- tsc strict, 160 tests vitest (dont `scene3d.test.ts`), build.
- Rendu vérifié dans Chromium (WebGL logiciel), en qualité haute et basse : bibliothèque (Spain Pick and Roll) et tableau tactique (Horns), en lecture, sous plusieurs caméras.
- Desktop : `WindowStateTest`, 4 tests.
- **À faire** : essai sous Windows avec la carte graphique du PC.
