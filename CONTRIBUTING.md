# Conventions BASKETVERSE

## Règles d'architecture (non négociables)

1. **Aucune règle métier dans React ni dans JavaFX** (§7.1). Calculs de statistiques, rotations, droits, durées de séance : uniquement dans Spring Boot. Toute règle codée côté client est refusée en revue.
2. **Le pont React ↔ JavaFX est distinct de l'API backend** (§8). Seules les commandes du schéma `contracts/bridge/bridge.schema.json` existent.
3. **Le profil de sport pilote les entités** (F-GEN-05) : aucun poste ni compétence basketball codé en dur hors du profil.

## Code

- TypeScript en mode `strict` (+ `noUncheckedIndexedAccess`), pas de `any`.
- Java 21, packages `com.basketverse.<projet>.<module>`.
- Interface en français ; libellés regroupés pour l'internationalisation (NF-09).
- Commits : `type(portée): message` — types `feat`, `fix`, `docs`, `test`, `refactor`, `chore`, `proto`.

## Branches et revue

- `main` protégée ; une branche par tâche (`feat/vid-03-point-overlay`), fusion après revue et CI verte.
- Référencer l'exigence du cahier des charges dans la PR (ex. `F-VID-06`, `R-02`).

## Définition de terminé (feuille de route — Pilotage)

- [ ] Code revu
- [ ] Tests automatisés verts
- [ ] Endpoint décrit dans `contracts/openapi/openapi.yaml`
- [ ] Accessible au clavier
- [ ] Fonctionne en desktop **et** en navigateur
