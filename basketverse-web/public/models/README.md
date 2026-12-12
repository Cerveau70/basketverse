# Modèles 3D facultatifs

Déposez ici `basketball-player.glb` pour remplacer le basketteur procédural (`src/three/player/`).
Sans ce fichier, l'application affiche le joueur procédural articulé : aucune erreur, aucun réglage.

Attendu :

- glTF binaire (`.glb`), un personnage riggé, debout, regardant vers +Z ; l'échelle est recalculée (2,00 m) ;
- clips d'animation nommés (insensible à la casse) : `idle`, `run`, `dribble`, `shoot` (ou `shot`, `jumpshot`),
  `pass`, `defend` ; un clip manquant est remplacé par le premier du fichier ;
- matériau du maillot nommé `jersey` (ou `maillot`, `shirt`, `uniform`) : il prend la couleur de l'équipe.

Vérifiez la licence du modèle avant de le livrer (CC0 ou licence commerciale).
