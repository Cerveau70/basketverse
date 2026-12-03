# BASKETVERSE

Plateforme immersive de coaching et d'auto-entraînement sportif — boîte à outils générique, instanciée sur le basketball.

Référentiels : *Cahier des charges — BASKETVERSE* (v1.0) et *Feuille de route — BASKETVERSE* (30 semaines, J0 → J5).

## Structure (§7.2)

```
basketverse/
├── basketverse-desktop/   # JavaFX + JCEF, fenêtres, services système, pont
├── basketverse-web/       # React + TypeScript (strict) + Vite
├── basketverse-backend/   # Spring Boot, API REST, services, entités
├── contracts/
│   ├── bridge/            # Schéma JSON versionné du pont React ↔ JavaFX (§8)
│   └── openapi/           # Contrat de l'API REST (§11)
└── docs/                  # Notes de faisabilité, décisions d'architecture (ADR)
```

## Démarrage rapide

| Projet | Prérequis | Commandes |
| --- | --- | --- |
| Web | Node 20+ | `cd basketverse-web && npm ci && npm run dev` |
| Backend | JDK 21 | `cd basketverse-backend && ./mvnw spring-boot:run` (Windows : `mvnw.cmd`) |
| Desktop | JDK 21, Node 20+ | Windows : double-cliquer `lancer-desktop.cmd` — sinon `cd basketverse-web && npm run build` puis `cd basketverse-desktop && ./mvnw javafx:run` |

Maven n'a pas besoin d'être installé : le Maven Wrapper (`mvnw`, `mvnw.cmd`) le télécharge au premier lancement.

Prototypes : onglets *Vidéo annotée*, *Scène 3D* et *Pont*. Mesure de synchronisation : `python3 basketverse-web/scripts/sync_check.py http://localhost:4173/` (après `npm run build && npm run preview -- --port 4173`).

Le desktop charge le build local (`basketverse-web/dist`) ou, avec `-Dbasketverse.devUrl=http://localhost:5173`, le serveur Vite (§7.4).

## État d'avancement

| Phase | Statut |
| --- | --- |
| Phase 0 — Cadrage et prototypes (S1–S2) | Livrée — synchronisation vidéo validée ; exécution JCEF à valider sur les 3 OS (`docs/phase0-note-faisabilite.md` §6) |
| Phase 1 — Fondations (S2–S5) | À démarrer |

## Conventions

Voir [CONTRIBUTING.md](CONTRIBUTING.md).
