# Spécification du pont React ↔ JavaFX — contrat v1

Projet BASKETVERSE · livrable n° 3 du cahier des charges (§15) · version du contrat : **1** · mise à jour le 12 décembre 2026 (phase 6b : commande `video.export`, export de la vidéo annotée)

Ce document décrit le pont entre le frontend React et le conteneur JavaFX. La référence exécutable est le schéma `contracts/bridge/bridge.schema.json` : en cas d'écart, c'est le schéma qui fait foi.

## 1. Principes (§8)

- Le pont est **distinct** de la communication avec le backend. Les données métier passent par l'API REST (`contracts/openapi/openapi.yaml`), jamais par le pont.
- Le pont n'expose qu'une **liste blanche** de huit commandes. Il ne contient aucune logique métier (§7.1).
- Chaque message est du JSON **typé et versionné**. Il est **validé des deux côtés à partir du même schéma** :

| Côté | Validation | Origine du code |
| --- | --- | --- |
| Java (JavaFX) | `BridgeSchemaValidator` lit `bridge.schema.json`, copié dans le classpath par Maven | Validateur générique. Il refuse de démarrer si le schéma contient un mot-clé qu'il ne sait pas appliquer. |
| TypeScript (React) | `src/bridge/validate.ts` | Code généré par `npm run gen:bridge` (Ajv, sans `eval`). La CI échoue si ce code n'est pas à jour. |

- **Jeux d'essai partagés** : `contracts/bridge/fixtures.json` contient 45 messages valides et invalides, avec le code d'erreur attendu pour chacun. Ils sont exécutés à l'identique par JUnit (`BridgeContractTest`) et par Vitest (`contract.test.ts`).

## 2. Transport

| Sens | Mécanisme desktop (JCEF) | Mécanisme navigateur (repli) |
| --- | --- | --- |
| React → JavaFX (commande) | `window.cefQuery` (CefMessageRouter) | Adaptateur de repli dans la page |
| JavaFX → React (réponse) | Rappel `onSuccess` / `onFailure` de `cefQuery` | Promesse locale |
| JavaFX → React (événement) | `window.__bvBridgeEvent(json)` appelé par JavaFX | — |

Le client détecte l'environnement au démarrage : présence de `window.cefQuery` → JCEF, sinon adaptateur de repli. L'application n'a pas d'autre code spécifique au desktop.

## 3. Enveloppe

```json
{ "v": 1, "id": "3f0c1d2e-…", "kind": "command", "type": "prefs.set", "timeoutMs": 15000, "payload": { "key": "theme", "value": "light" } }
```

| Champ | Règle |
| --- | --- |
| `v` | Version du contrat. Toute autre valeur → `UNSUPPORTED_VERSION`. |
| `id` | Identifiant de corrélation, 8 à 64 caractères `[A-Za-z0-9-]`, unique par commande. Il est repris tel quel dans la réponse. |
| `kind` | `command`, `reply` ou `event`. |
| `type` | Commande de la liste blanche, ou type de réponse ou d'événement du §4. |
| `timeoutMs` | Facultatif, de 100 ms à 10 min. 15 s par défaut ; 10 min pour un dialogue de fichier. |
| `payload` | Objet typé selon `type`. |
| `error` | Réponses d'erreur uniquement : `{ code, message }`. |

**Aucun champ supplémentaire n'est accepté**, ni dans l'enveloppe ni dans les charges utiles (`additionalProperties: false`).

## 4. Commandes, réponses et événements

| Commande (React → JavaFX) | Charge utile | Réponse (JavaFX → React) |
| --- | --- | --- |
| `file.open` | `{ accept?: string[] (extensions ou types MIME), multiple?: boolean }` | `file.selected { files: [{ handle, name, size, mime, url }] }` |
| `video.import` | `{ source: handle }` | `video.imported { id, metadata: VideoMetadata }` (voir §4.1) |
| `export.save` | `{ type: "png" \| "pdf", payload: base64, suggestedName }` | `export.done { path: nom du fichier }` |
| `video.export` (v1, ajout F-VID-10) | `{ exportId, index, last, chunk: base64 ≤ 48 M caractères, format: "webm" \| "mp4", suggestedName }` | `video.exported { exportId, received, path? }` (voir §4.3) |
| `notify.show` | `{ title ≤ 120, body ≤ 500, level: info \| success \| warning \| error }` | `notify.shown { id }` |
| `prefs.get` | `{ key }` | `prefs.value { key, value }` |
| `prefs.set` | `{ key, value: scalaire }` | `prefs.changed { key, value }` |
| `app.info` | `{}` | `app.info { version, os, runtime, bridgeVersion, chromium? }` |

| Événement (JavaFX → React) | Charge utile | Origine |
| --- | --- | --- |
| `system.event` | `{ type: shortcut \| suspend \| resume \| close-requested, shortcut? }` | Menus, raccourcis clavier, fermeture de la fenêtre |
| `prefs.changed` | `{ key, value }` | Réglage modifié par un menu natif (thème, animations) |
| `notify.clicked` | `{ id }` | Clic sur une notification |
| `video.progress` | `{ id, status, progress 0..1, metadata?, message? }` | Avancement de la conversion d'une vidéo importée |

### 4.1 Import vidéo

`VideoMetadata` = `{ name, sizeBytes, status: processing | ready | failed, transcoded, url?, durationMs?, width?, height?, fps?, videoCodec?, audioCodec? }`. `url` n'est présente que lorsque `status` vaut `ready`.

1. React appelle `file.open`, puis `video.import` avec le `handle` reçu.
2. JavaFX contrôle le fichier : 8 Go au plus, signature MP4/MOV ou WebM/Matroska, analyse par ffprobe, présence d'une piste vidéo.
3. **Vidéo lisible par le Chromium embarqué** (VP8, VP9 ou AV1, avec Opus, Vorbis ou sans son) : la réponse porte `status: ready` et l'`url` du fichier d'origine.
4. **Sinon** (H.264, H.265, AAC… : codecs propriétaires absents de Chromium) : la réponse porte `status: processing` et `transcoded: true`. JavaFX convertit en WebM VP9 + Opus, réduit à 1920 px de large au plus, avec une image-clé par seconde. L'avancement arrive par `video.progress`, puis un dernier événement `ready` (avec `metadata.url`) ou `failed` (avec `message`).
5. Dans le navigateur, l'adaptateur de repli ne convertit pas : la vidéo doit être lisible telle quelle (Chrome et Edge lisent MP4/H.264 et WebM), sinon `INVALID_PAYLOAD`.

Un événement `video.progress` peut arriver avant la réponse `video.imported` : le client le garde jusqu'à la réponse.

### 4.2 Raccourcis relayés (`system.event`, type `shortcut`)

| Raccourci | Valeur de `shortcut` |
| --- | --- |
| Ctrl+O | `import-video` |
| Ctrl+E / Ctrl+Maj+E | `export-png` / `export-pdf` |
| Ctrl+K / Ctrl+J / Ctrl+L | `video-play-pause` / `video-prev-frame` / `video-next-frame` |
| Ctrl+Maj+J / Ctrl+Maj+K | `video-slower` / `video-faster` |
| Ctrl+0 | `video-reset-zoom` |
| Ctrl+1 à Ctrl+9, Ctrl+, | `navigate:/route` (destination acceptée seulement si visible pour le rôle) |

Les types `suspend` et `resume` sont envoyés quand la fenêtre est réduite puis restaurée ; `close-requested` à la fermeture.

Clés de préférence autorisées : `theme`, `reducedMotion`, `sounds`, `locale`, `lastTeamId`. Une valeur est toujours un scalaire (texte, booléen, nombre ou `null`).

### 4.3 Export de la vidéo annotée (`video.export`, F-VID-10)

Commande ajoutée sans changer de version du protocole : elle est additive, et une commande inconnue reste refusée par `UNKNOWN_COMMAND`.

1. React rend la séquence choisie en WebM avec le moteur de surimpression commun (`renderOverlays`, `renderCaptions`), au temps exact de chaque image, avec le son d'origine et la piste de commentaire mixés.
2. React envoie le fichier **par morceaux de 32 Mo** (avant base64), dans l'ordre : `index` 0, 1, 2…, `last: true` sur le dernier. Chaque morceau reçoit `video.exported { exportId, received }`.
3. JavaFX assemble les morceaux dans un fichier temporaire (`~/.basketverse/exports-tmp`). Il refuse un morceau hors d'ordre (`INVALID_PAYLOAD`), limite l'export à 4 Go et supprime un export abandonné au bout de 15 min.
4. Au dernier morceau, JavaFX ouvre la boîte de dialogue native (`CANCELLED` si elle est annulée), puis enregistre le fichier tel quel en WebM, ou le **convertit en MP4 avec FFmpeg**. Pour la conversion, il prend un encodeur H.264 du système s'il y en a un (Media Foundation sous Windows, VideoToolbox sous macOS, OpenH264…), sinon l'encodeur MPEG-4 intégré, avec un repli automatique en cas d'échec ; le son est en AAC. La réponse porte `path`, le nom du fichier seulement. Délai : 10 min au plus pour le dernier morceau.
5. Dans le navigateur, l'adaptateur de repli assemble les morceaux en mémoire et télécharge le fichier en WebM. `format: "mp4"` y est refusé (`INVALID_PAYLOAD`), car il n'y a pas de FFmpeg.

### Écarts assumés avec le tableau du §8.1

Ces écarts appliquent les règles du §8.2, qui priment sur le tableau du §8.1 :

- **`file.selected` ne transmet pas de `path`.** La règle « React reçoit un identifiant ou des métadonnées plutôt qu'un accès libre » s'applique ici. JavaFX remet un `handle` opaque et une `url` servie par le serveur local de l'application. Le schéma interdit tout champ `path`. Une réponse qui en contiendrait un est bloquée par Java avant l'envoi.
- **`export.failed({ code })` est porté par la réponse d'erreur normalisée** (`bridge.error` avec `error.code`), commune à toutes les commandes (« gestion d'erreurs normalisée »).
- **`export.done.path` contient seulement le nom du fichier écrit**, jamais le chemin complet.

## 5. Erreurs normalisées

| Code | Cause |
| --- | --- |
| `UNKNOWN_COMMAND` | Commande hors liste blanche, ou message venu d'une origine autre que celle de l'application. |
| `INVALID_PAYLOAD` | Enveloppe ou charge utile non conforme au schéma ; identifiant de corrélation invalide. |
| `UNSUPPORTED_VERSION` | `v` différent de 1. |
| `TIMEOUT` | Pas de réponse dans le délai. |
| `CANCELLED` | Dialogue fermé par l'utilisateur. |
| `IO_ERROR` | Lecture ou écriture de fichier impossible. |
| `INTERNAL` | Défaut de l'application, y compris une réponse Java qui sortirait du contrat (elle est alors bloquée). |

### Ordre des contrôles

L'ordre est identique en Java (`BridgeDispatcher`) et en TypeScript (`checkCommand`), donc un même message reçoit le même code des deux côtés :

1. Origine de la page.
2. Taille.
3. JSON valide.
4. Identifiant de corrélation.
5. Version.
6. `kind`.
7. Liste blanche.
8. `payload` objet.
9. Schéma complet.

## 6. Sécurité (§8.2)

| Règle | Mise en œuvre |
| --- | --- |
| Liste blanche | Le répartiteur Java refuse au démarrage tout gestionnaire hors liste. Un test vérifie que la liste Java, la liste TypeScript et le schéma sont identiques. |
| Rejet et journalisation | Chaque rejet est écrit dans `~/.basketverse/logs/bridge-AAAA-MM-JJ.log` (une ligne JSON par rejet, 14 jours conservés). On peut ouvrir le dossier par *Aide › Ouvrir le dossier des journaux*. Le journal ne contient jamais la charge utile, et le type est assaini, ce qui empêche d'injecter de fausses lignes. En navigateur, les rejets sont écrits dans la console. |
| Validation des deux côtés | Côté React : commandes avant envoi, réponses et événements à la réception. Côté Java : commandes à la réception, réponses et événements avant envoi. |
| Pas d'accès disque arbitraire | Les fichiers sont choisis dans la boîte de dialogue native. Les noms d'export sont contraints par le schéma (ni séparateur de dossier ni caractère interdit sous Windows, donc aucun chemin) et écrits dans le dossier choisi par l'utilisateur. |
| Origine unique | `NavigationGuard` refuse toute navigation hors de l'origine de l'application. Le pont refuse les messages des autres origines et des outils de développement. |
| Taille | Message de 72 Mo au plus. Exports encodés de 70 Mo au plus ; vidéo annotée par morceaux de 48 M caractères, 4 Go au plus une fois assemblée. |
| Corrélation et délai | Identifiant obligatoire et délai d'expiration, côté client comme côté Java. |
| Code généré sans `eval` | Les validateurs TypeScript sont du code statique. Un test le vérifie. |

## 7. Faire évoluer le contrat

1. Modifier `contracts/bridge/bridge.schema.json`. Pour un changement incompatible, incrémenter `Version` et `BRIDGE_VERSION`.
2. Ajouter les jeux d'essai correspondants dans `contracts/bridge/fixtures.json`.
3. `cd basketverse-web && npm run gen:bridge`, puis mettre à jour les types de `src/bridge/protocol.ts`.
4. Côté Java : ajouter le gestionnaire dans `NativeCommands` et la commande dans `BridgeDispatcher.WHITELIST`.
5. `npm test` et `mvnw verify` doivent être verts. Si le schéma utilise un nouveau mot-clé, le validateur Java le signale au premier test.

## 8. Recette R-07

> « Une commande de pont non déclarée est rejetée et journalisée ; le même frontend fonctionne en navigateur avec l'adaptateur de repli. »

La recette est intégrée à l'application, dans *Prototypes J0 › Pont › Lancer la recette R-07* (`src/bridge/r07.ts`) :

- **neuf attaques** sont envoyées sans validation côté client ; l'autre côté doit renvoyer le code attendu ;
- **deux commandes déclarées** sont ensuite exécutées dans le même environnement.

Automatisation : `python3 scripts/r07_recette.py` en navigateur, ou avec `--cdp` sur l'application desktop.
