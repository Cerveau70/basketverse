# BASKETVERSE

Plateforme immersive de coaching et d'auto-entraînement sportif — boîte à outils générique, instanciée sur le basketball.

Référentiels : *Cahier des charges — BASKETVERSE* (v1.0) et *Feuille de route — BASKETVERSE* (30 semaines, J0 → J5).

## Structure (§7.2)

```
basketverse/
├── basketverse-desktop/   # JavaFX + JCEF, fenêtres, services système, pont
├── basketverse-web/       # React + TypeScript (strict) + Vite + Tailwind + shadcn/ui (Radix)
├── basketverse-backend/   # Spring Boot 4, Spring Security, JPA, Flyway, PostgreSQL
├── contracts/
│   ├── bridge/            # Schéma JSON versionné du pont React ↔ JavaFX (§8)
│   ├── design-tokens/     # Jetons de design partagés React ↔ JavaFX (NF-10)
│   ├── openapi/           # Contrat de l'API REST (§11)
│   └── sport-profile/     # Schéma des profils de sport + profils livrés (F-GEN-01/02)
├── docs/                  # Notes de phase, décisions d'architecture, mesures
└── docker-compose.yml     # PostgreSQL de développement
```

## Démarrer sous Windows

Prérequis : JDK 21 et Node 20 ou plus. Maven n'a pas besoin d'être installé (Maven Wrapper).

1. `lancer-backend.cmd` — API sur http://localhost:8080 avec une base H2 locale (`lancer-backend.cmd postgres` pour PostgreSQL après `docker compose up -d`).
2. Puis, au choix :
   - `lancer-web.cmd` → http://localhost:5173 (navigateur) ;
   - `lancer-desktop.cmd` → application desktop JavaFX.

Comptes de démonstration (profil `dev` uniquement), mot de passe `Basket2027!` :
`coach@`, `adjoint@`, `prepa@`, `joueur@`, `admin@`, `visiteur@basketverse.local`.

## Autres systèmes

| Projet | Commandes |
| --- | --- |
| Backend | `cd basketverse-backend && ./mvnw spring-boot:run -Dspring-boot.run.profiles=dev,h2` |
| Web | `cd basketverse-web && npm ci && npm run dev` |
| Desktop | `cd basketverse-web && npm run build && cd ../basketverse-desktop && ./mvnw javafx:run` |
| Tests | `./mvnw verify` (backend, desktop) · `npm test` (web) |

Prototypes J0 sans connexion : `#/labo/video`, `#/labo/scene`, `#/labo/pont`.
Mesure de synchronisation : `python3 basketverse-web/scripts/sync_check.py http://localhost:4173/`.

## État d'avancement

| Phase | Statut |
| --- | --- |
| Phase 0 — Cadrage et prototypes (S1–S2) | Livrée — J0 validé sous Windows ; macOS et Linux à faire (`docs/phase0-note-faisabilite.md`) |
| Phase 1 — Fondations (S2–S5) | Livrée — en attente de validation des maquettes par le référent (`docs/phase1-fondations.md`) |
| Phase 3 — Conteneur JavaFX + JCEF (S6–S8) | Livrée — validée sous Windows (`docs/phase3-conteneur-desktop.md`) |
| Phase 4 — Pont sécurisé | Livrée — R-07 validée en navigateur et dans l'application desktop sous Windows (`docs/phase4-pont-securise.md`, spécification `docs/pont-specification.md`) |
| Phase 5 — Fonctions natives | Livrée — import vidéo avec conversion H.264 → WebM validé sous Windows ; exports PNG/PDF, notifications, raccourcis en essai (`docs/phase5-fonctions-natives.md`) |
| Phase 6a — Modules « Doit » | Livrée — **Effectif** (`docs/phase6a-effectif.md`) **moteur d'animation + tableau tactique** (`docs/phase6a-tableau-tactique.md`) **module vidéo** (`docs/phase6a-video.md`) **entraînements** (`docs/phase6a-entrainements.md`) et **bibliothèque des systèmes** (`docs/phase6a-bibliotheque-systemes.md`) |
| Phase 6b — Modules « Devrait » | Terminée (jalon J4) — **suivi des joueurs**, **rotations**, **matchs et statistiques**, **export de la vidéo annotée** (F-VID-10) et **tableau de bord temps réel** par WebSocket (`docs/phase6b-*.md`) |
| Vue 3D réaliste (F-IMM-02, avancée) | Livrée — bascule 2D / 3D du tableau tactique, de la bibliothèque et des parcours (`docs/phase7-vue-3d.md`) |
| Visites guidées et sons (F-IMM-03, F-IMM-04) | Livrés — visite d'accueil par rôle, relançable à tout moment ; retours sonores réels (`docs/phase7-visites-guidees.md`) |
| Optimisation et accessibilité AA (NF-01, NF-07) | Livrées — 60 i/s avec 30 éléments, modules < 0,6 s même processeur ÷4, aucune non-conformité WCAG 2.1 AA ; `npm run audit:a11y` (`docs/phase7-optimisation-accessibilite.md`) |
| Phase 7 (avancée) — Générateur, parcours multimédia, piste sonore | Livré — F-GEN-03 à 07, F-VID-09, R-08 (sport fictif) ; essai Windows à faire (`docs/phase7-generateur-parcours.md`) |
| Phase 2 — Landing immersive et tableau de bord (S6–S9) | Livrée — landing GSAP + 3D, mode dégradé, tableau de bord branché sur l'API ; essai Windows à faire (`docs/phase2-landing-tableau-de-bord.md`) |

## Conventions

Voir [CONTRIBUTING.md](CONTRIBUTING.md).
