# Phase 6b — Rotations (F-ROT-01 à 05) et base des matchs (F-MAT-01)

## Périmètre livré

| Exigence | Réalisation |
|---|---|
| F-ROT-01 Cinq de départ, remplaçants par poste, changements sur les périodes, minute par minute | Une case par minute sur toute la durée du match (4 × 10 min pour le basket). Le format vient du **profil de sport** (`periods`, `lineupSize`), sans valeur codée en dur (F-GEN-05). Le cinq de départ est facultatif (sinon choisi par le moteur). Les remplaçants se règlent par poste, dans l'ordre de préférence. |
| F-ROT-02 Temps de jeu souhaité, temps total et temps sur le banc | Temps souhaité par joueur (vide = réparti par le moteur) avec une tolérance (±2 min par défaut). Pour chaque joueur, la chronologie affiche le temps prévu, le temps sur le banc, le temps réel et l'écart à la cible. Tout est calculé par le serveur. |
| F-ROT-03 Combinaisons et contraintes tactiques | Combinaisons « toujours ensemble » et « jamais ensemble ». Contraintes tactiques : nombre minimal de joueurs d'un poste sur le terrain (un joueur polyvalent compte pour tous ses postes) et temps de jeu consécutif maximal. |
| F-ROT-04 Moteur de proposition sous contraintes ; contraintes impossibles signalées | `RotationEngine`, côté serveur et déterministe (voir ci-dessous). Les impossibilités sont listées : celles qui bloquent n'aboutissent à aucune proposition, celles qui sont ajustées sont expliquées. |
| F-ROT-05 Chronologie, changements prévus et effectués, modification manuelle | Une grille par joueur et par minute, avec les périodes séparées et un contrôle « sur le terrain » sous chaque minute. Clic sur une case → remplacement sur une plage de minutes. Mode **Réalisé** : changements effectués, « joué comme prévu jusqu'à… », écarts entourés. La liste des changements par période indique s'ils sont prévus, effectués ou non effectués, ainsi que les changements non prévus. |
| F-EFF-04 Indisponibilités reflétées dans les rotations | Un joueur absent **à la date du match** est exclu du moteur. Le serveur refuse tout plan qui le contient (`422 UNAVAILABLE_PLAYER`). Un plan enregistré avant une blessure le signale comme « À corriger ». |

**Recette R-04** : le moteur génère une proposition qui respecte temps de jeu, combinaisons et indisponibilités. Le coach la modifie à la main : la modification est réanalysée aussitôt par le serveur, puis enregistrée. Ce parcours est couvert par `RotationApiTest.r04PropositionPuisModificationManuelle` et vérifié dans le navigateur.

## Moteur de proposition

1. **Analyse des contraintes**.
   - Bloquent : trop peu de joueurs disponibles ; joueurs à la fois « ensemble » et « jamais ensemble » ; groupe « ensemble » plus grand que le cinq ; poste exigé sans assez de titulaires possibles ; cinq de départ indisponible ou contraire aux règles ; aucun cinq valide.
   - Sont ajustées et signalées : une combinaison contenant un blessé ; des cibles différentes dans un groupe « ensemble » ; une somme des cibles incompatible avec les 200 minutes ; une cible supérieure à ce que permet le temps consécutif maximal ; des joueurs « jamais ensemble » dont les cibles dépassent la durée du match.
2. **Cinq possibles** : énumération des cinq qui respectent les règles d'une minute.
3. **Construction minute par minute** : le cinq retenu maximise le retard de ses joueurs sur leur rythme cible, moins un coût par changement. Ce coût est plus faible entre deux périodes, donc les changements s'y regroupent. Le moteur préfère aussi les remplaçants désignés pour le poste du sortant et respecte le temps consécutif maximal.
4. **Réparation** par échanges simples ou doubles, tant qu'un temps de jeu est hors tolérance, puis **lissage** des changements isolés.

Mêmes entrées, même proposition. Sur l'effectif de démonstration : 18 à 19 moments de changement, cibles tenues à ±2 min.

## Matchs

Les entités `opponent` et `game` forment la base de F-MAT-01 : adversaire réutilisé par son nom, date, heure, lieu, domicile ou extérieur, compétition. La page **Matchs** liste les matchs à venir et joués. Le **tableau de bord** affiche le vrai prochain match, avec un lien vers sa rotation ; seuls les « derniers résultats » restent en maquette, en attendant F-MAT-02 à 05.

## Droits

- Lecture des matchs : tout membre de l'équipe.
- Écriture des matchs : `MATCHES_WRITE`.
- Lecture des rotations : encadrement (`ROSTER_READ`).
- Proposition et enregistrement des rotations : `ROTATIONS_WRITE` (entraîneur principal). L'adjoint les consulte en lecture seule ; un joueur reçoit un 403.

## Données et API

Migration `V9__matchs_rotations.sql` : tables `opponent`, `game` et `rotation_plan`. Le plan est un document JSON validé par le serveur, avec verrouillage optimiste.

OpenAPI 0.11.0 :
- `GET/POST /teams/{id}/games`, `GET /teams/{id}/opponents`, `GET/PUT/DELETE /games/{id}` ;
- `GET/PUT /games/{id}/rotation`, `POST /games/{id}/rotation/proposal`, `POST /games/{id}/rotation/analysis`.

Données de démonstration : deux matchs à venir. Le premier a une rotation proposée par le moteur à partir de ces contraintes :
- 30, 28, 26 et 10 min souhaitées pour quatre joueurs ;
- #5 et #10 toujours ensemble, #8 et #13 jamais ensemble ;
- un meneur et un pivot toujours sur le terrain ;
- 8 min d'affilée au plus.

## Vérifications

- Backend : 54 tests, dont `RotationEngineTest` (contraintes, impossibilités, joueurs « jamais ensemble ») et `RotationApiTest` (droits, R-04, conflit de version, indisponible refusé).
- Web : tsc strict, 155 tests vitest, build.
- Navigateur :
  - proposition, remplacement manuel réanalysé, enregistrement ;
  - saisie du réalisé ;
  - contraintes ;
  - lecture seule pour l'adjoint.
- **À faire** : essai sous Windows.
