# Phase 4 — Pont sécurisé

Projet BASKETVERSE · Phase 4 · rédigée le 5 décembre 2026

Livrable attendu (feuille de route) : *spécification du pont, tests automatisés, scénario R-07 validé*.

## 1. Contenu de la phase

| Élément de la feuille de route | Réalisation |
| --- | --- |
| Schéma JSON partagé, messages versionnés | `contracts/bridge/bridge.schema.json`. Toutes les réponses et tous les événements sont maintenant typés, en plus des commandes. |
| Validation des deux côtés (§8.2) | Java : `BridgeSchemaValidator`. TypeScript : validateurs générés depuis le même fichier. Les deux côtés appliquent le même ordre de contrôles et renvoient les mêmes codes. |
| Liste blanche, rejet et journalisation | Journal persistant `~/.basketverse/logs/bridge-AAAA-MM-JJ.log`, ouvert par *Aide › Ouvrir le dossier des journaux*. |
| Corrélation, délais, erreurs normalisées | Déjà en place depuis la phase 0, désormais couverts par les jeux d'essai partagés. |
| Adaptateur de repli navigateur | Il applique les mêmes contrôles que JavaFX. |
| Spécification du pont | `docs/pont-specification.md` (livrable n° 3 du §15). |

## 2. Ce qui change concrètement

- **Une réponse JavaFX hors contrat ne sort pas.** Le répartiteur la remplace par une erreur `INTERNAL` et la journalise. Exemple : un gestionnaire défectueux qui renverrait un chemin disque. Les événements envoyés par JavaFX sont contrôlés de la même façon.
- **Une commande non conforme est arrêtée dès React**, avant tout aller-retour. Java la refuserait de toute façon.
- Côté React, **un événement ou une réponse inattendus sont ignorés**. Par exemple, un raccourci `navigate:javascript:…` est refusé par le schéma avant même d'atteindre le routeur.
- `app.info` renvoie maintenant `runtime` et `bridgeVersion`.

## 3. Tests automatisés

| Suite | Avant | Après | Ajouts |
| --- | --- | --- | --- |
| Desktop (JUnit) | 30 | 89 | 32 jeux d'essai contre le schéma, 22 commandes contre le répartiteur, liste blanche identique au schéma, mot-clé inconnu refusé, journal fichier sans charge utile, purge à 14 jours, réponse hors contrat bloquée |
| Web (Vitest) | 51 | 108 | Mêmes 32 jeux d'essai, mêmes 22 codes d'erreur, code généré à jour, sans `eval` ni `require` |
| CI | — | — | `npm run check:bridge` échoue si les validateurs générés ne correspondent plus au schéma |

## 4. Recette R-07

Recette intégrée : *Prototypes J0 › Pont › Lancer la recette R-07*. Elle envoie 9 attaques sans validation côté client, puis 2 commandes déclarées.

| Environnement | Résultat | Journalisation |
| --- | --- | --- |
| Navigateur, adaptateur de repli (Chromium) | **11/11** | 9 rejets dans la console |
| Client React ↔ répartiteur Java réel (cefQuery simulé) | **11/11** | 9 lignes `REJECTED` dans `bridge-2026-12-05.log` |
| Application desktop sous Windows (JCEF, Chromium 146.0.7680.179), 5 décembre 2026 | **11/11** | `bridge-2026-12-05.log` |

Procédure desktop :

1. Lancer `lancer-desktop.cmd`.
2. Se connecter (par exemple `coach@basketverse.local`), ouvrir **Prototypes J0** dans la barre latérale, onglet **Pont**, puis cliquer **Lancer la recette R-07**. Le verdict attendu est « R-07 réussie (11/11) ».
3. Ouvrir *Aide › Ouvrir le dossier des journaux*. Le fichier du jour doit contenir 9 lignes `REJECTED`, sans aucune charge utile (pas de `passwd`, pas de `calc.exe`).
4. Dans un navigateur, ouvrir le frontend (`lancer-web.cmd`) et refaire l'étape 2 : même verdict. C'est la seconde moitié de R-07.

## 5. Suite

La phase 5 (fonctions natives) pourra s'appuyer sur ce contrat : `file.open`, `video.import` et `export.save` PNG/PDF de bout en bout, notifications système et raccourcis.
