# Phase 1 — Fondations

Projet BASKETVERSE · Phase 1 (S2–S5) · rédigée le 3 décembre 2026 · jalon visé : **J1 — Fondations** (5 février 2027)

## 1. Critères du jalon J1

| Critère (feuille de route) | État | Preuve |
| --- | --- | --- |
| Design system et maquettes validés par le référent | **Livrés, validation du référent à obtenir** | Composants `basketverse-web/src/components/ui`, maquettes des 9 modules (§4) |
| Profil Basketball chargé | **Fait** | `contracts/sport-profile/profiles/basketball.json`, importé au démarrage, servi par `GET /api/v1/sports/basketball` |
| Connexion JWT et rôles fonctionnels | **Fait** | 16/16 tests d'intégration backend verts sous Windows ; application complète utilisée sur le poste du projet (§7) |
| R-05 (partiel) | **Fait** | Un joueur ne reçoit que sa fiche ; tout autre accès est refusé (403) et journalisé |

## 2. Profil de sport (F-GEN-01, F-GEN-02, préparation de F-GEN-05)

- **Schéma versionné** `contracts/sport-profile/sport-profile.schema.json` (v1, à figer au J1 pour ne pas bloquer le générateur) : postes, taille du cinq, familles de compétences, échelle de notation et seuil de travail, terrain, périodes, vocabulaire, matériel, phases de séance.
- **Profil Basketball v1** : 5 postes (PG, SG, SF, PF, C) et les 4 familles du cahier des charges (9 compétences offensives, 7 défensives, 6 physiques, 5 mentales/collectives), notées de 1 à 10.
- **Source unique** : le backend copie les profils de `contracts/` dans son classpath à la compilation ; il les importe au démarrage. Une version déjà importée n'est jamais réécrite : un profil modifié doit changer de numéro.
- **Tests de contrat** (web, 4 tests) : conformité au schéma, unicité des codes, cohérence de la notation, et un **sport fictif** accepté sans modification de code, ce qui prépare R-08.
- **Interface pilotée par le profil** : postes, familles de compétences, phases de séance et périodes de match sont lus dans le profil, jamais codés en dur.

## 3. Socle backend

| Élément | Choix |
| --- | --- |
| Pile | Spring Boot 4.1.2, Java 21, Spring Security 7, JPA (Hibernate), Flyway |
| Base | PostgreSQL 17 (`docker-compose.yml`) ; profil `h2` pour démarrer sans rien installer ; tests sur H2 en mode PostgreSQL |
| Schéma | `V1__fondations.sql` : `app_user`, `team`, `membership`, `player`, `player_position`, `sport_profile`, `refresh_token`, `audit_log` — clés étrangères, contraintes de vérification, suppression logique (`deleted_at`) pour équipes et joueurs |
| Règle | `ddl-auto=validate` : seul Flyway modifie le schéma |
| Données de démonstration | Profils `dev` et `test` uniquement : équipe U18, 12 joueurs, un compte par rôle du §4 et un compte sans équipe |

## 4. Sécurité (§10)

- **Jeton d'accès** JWT HS256 de 15 minutes, gardé **en mémoire** par le client. Il ne porte que l'identité et le drapeau administrateur ; les rôles d'équipe sont relus à chaque requête, donc un retrait de droits prend effet immédiatement.
- **Jeton de rafraîchissement** opaque de 14 jours, en cookie `HttpOnly`, `SameSite=Strict`, limité à `/api/v1/auth`. Seule son empreinte SHA-256 est stockée. Chaque usage déclenche une rotation ; **la réutilisation d'un jeton déjà échangé révoque toute la session** (vol présumé, journalisé).
- **Protection CSRF** des points d'accès à cookie : en-tête obligatoire `X-Requested-With: basketverse`.
- **Mots de passe** BCrypt (coût 12). Le temps de réponse est identique, que le compte existe ou non (empreinte factice).
- **Limitation de débit** : 5 échecs par minute par couple (IP, e-mail) et 50 par IP, puis réponse 429.
- **Autorisation par rôle et par équipe** : matrice unique `TeamRole` → `Permission` côté serveur (§4). L'API renvoie les droits effectifs ; l'interface ne fait que les afficher. Sans rattachement à une équipe, la réponse est 403, que l'équipe existe ou non.
- **Erreurs normalisées** RFC 9457 (`application/problem+json`, `code`, `traceId`), sans trace de pile. En-têtes CSP, `nosniff` et `frame-options`. CORS restreint.
- **Journal d'audit** : connexions, échecs, rafraîchissements réutilisés, déconnexions, refus d'accès.
- **Desktop** : le serveur local relaie `/api` vers le backend, si bien que l'interface et l'API partagent la même origine, comme avec le proxy Vite en développement.

Matrice des rôles :

| Droit | Entraîneur principal | Adjoint | Préparateur physique | Joueur |
| --- | :-: | :-: | :-: | :-: |
| Lire l'effectif | ✓ | ✓ | ✓ | sa fiche |
| Gérer les membres | ✓ | | | |
| Tactique, matchs | ✓ | ✓ | | |
| Séances | ✓ | ✓ | ✓ | |
| Évaluations | ✓ | | physiques | |
| Indisponibilités | ✓ | | ✓ | |
| Rotations | ✓ | | | |

L'administrateur a tous les droits sur toutes les équipes.

## 5. Tests

| Projet | Tests | Résultat |
| --- | --- | --- |
| Web | 17 (moteur vidéo 13, contrats de profil 4) | verts |
| Desktop | 17 (pont 9, serveur local 8, dont le relais API) | verts |
| Backend | 16 (authentification 7, autorisation 5, profils 3, santé 1) | verts (Windows, 3 déc. 2026) |
| Synchronisation vidéo J0 | 21 mesures | pire écart 0,21 image, inchangé |
| Contrat OpenAPI | lint Redocly | valide |

Le backend n'a pas pu être compilé dans l'environnement de développement (Maven Central inaccessible) : il a été vérifié sur le poste du projet (§8).

## 6. Design system et maquettes (§12)

- **Jetons** : noir, blanc et orange ; thème sombre par défaut ; thème clair aux contrastes AA (l'orange et les couleurs d'état sont assombris sur fond clair). Les mêmes valeurs alimentent le thème JavaFX (NF-10).
- **Composants** (shadcn/ui + Radix) : bouton, carte, champ, libellé, badge, onglets, info-bulle, menu, boîte de dialogue, interrupteur, avatar, tableau, squelette, carte statistique.
- **Coque** : barre latérale persistante (repliée par défaut sous 1 024 px), sélecteur d'équipe, rôle affiché, fil d'Ariane, bascule de thème, menu du compte, lien d'évitement « Aller au contenu ».
- **Préférences** (thème, réduction des animations, sons) enregistrées par le pont : préférences natives en desktop, stockage du navigateur sinon.
- **Routage** par ancre (`#/…`), identique en navigateur et dans JCEF ; chaque module est chargé à la demande (158 Ko compressés à l'ouverture).
- **Maquettes à faire valider par le référent**, chacune marquée « Maquette » et rattachée à sa phase :

| Module | Données |
| --- | --- |
| Connexion | réelles |
| Tableau de bord, adapté au rôle (encadrement / joueur) | compteurs réels de l'effectif ; reste fictif |
| Effectif (liste, vue par poste, recherche) | réelles |
| Tableau tactique | maquette (phase 6a) |
| Systèmes de jeu | maquette (phase 6a) |
| Analyse vidéo | lien vers le moteur validé (phase 6a) |
| Entraînements | phases issues du profil ; durées fictives (phase 6a) |
| Matchs | maquette (phase 6b) |
| Rotations | périodes et effectif réels ; répartition fictive (phase 6b) |
| Suivi des joueurs | compétences issues du profil ; notes fictives (phase 6b) |
| Paramètres | réels |

## 7. Essai sur le poste du projet (3 décembre 2026)

Windows, OpenJDK 21, base H2 (`lancer-backend.cmd`), interface en développement (`lancer-web.cmd`).

- `mvnw verify` : **16/16 tests verts** après trois corrections. Le contexte Spring ne démarrait pas à cause d'un constructeur ambigu (`LoginRateLimiter`), puis d'une double source CORS (Spring MVC en expose une) ; un test envoyait un e-mail avec une espace finale, que la validation refuse à juste titre (l'interface supprime désormais ces espaces).
- Application complète : connexion, tableau de bord, effectif réel, maquettes des modules, thème clair : **conforme**.
- Scripts : `lancer-web.cmd` et `lancer-desktop.cmd` synchronisent désormais toujours les dépendances npm.

## 8. Écarts et points ouverts

- **Validation des maquettes** par le référent métier : c'est la condition du go J1.
- **Recharts** (graphiques) sera introduit en phase 6b ; les courbes du tableau de bord sont de simples SVG de maquette.
- **Limitation de débit en mémoire** : suffisante pour un serveur unique ; elle devra être partagée en cas de déploiement multi-instances.
- **JCEF sous macOS et Linux** : l'essai J0 reste à mener.
