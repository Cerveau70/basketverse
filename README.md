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
| Phase 5 — Fonctions natives | Livrée — import vidéo (conversion H.264 → WebM), exports PNG/PDF, notifications, raccourcis ; essai Windows à faire (`docs/phase5-fonctions-natives.md`) |
| Phase 2 — Landing immersive et tableau de bord (S6–S9) | À démarrer |

## Conventions

Voir [CONTRIBUTING.md](CONTRIBUTING.md).
