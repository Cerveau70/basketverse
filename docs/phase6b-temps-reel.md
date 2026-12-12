# Phase 6b — Tableau de bord temps réel (WebSocket)

Feuille de route, phase 6b : « tableau de bord temps réel via WebSocket ». Dernier livrable de la phase 6b (jalon J4).

## Principe

Quand un membre de l'équipe modifie une donnée (effectif, séance, évaluation, match, saisie de la feuille de match, rotation…), les écrans ouverts par les autres membres se mettent à jour seuls, sans recharger la page.

- **Aucune donnée métier ne circule sur le canal.** Le serveur envoie seulement un signal : telle équipe, tel domaine, à telle heure. L'écran recharge ensuite ses données par l'API REST, avec les contrôles de droits habituels. Un joueur abonné ne reçoit donc rien de plus que ce que l'API lui donne déjà (R-05).
- **Diffusion automatique, côté serveur.** Toute écriture réussie (POST, PUT, PATCH ou DELETE terminé sans erreur) qui est passée par le contrôle d'accès d'une équipe (`TeamAccess`) déclenche le signal. Aucun module n'a de code à ajouter : un module futur est couvert d'office. Les écritures refusées (400, 403, 409, 422) ne déclenchent rien.
- **Aucune dépendance ajoutée.** Le canal utilise l'API standard Jakarta WebSocket, fournie par le Tomcat embarqué.

## Sécurité

| Point | Choix |
|---|---|
| Authentification | `POST /api/v1/realtime/ticket` (authentifié) délivre un ticket aléatoire de 192 bits, **à usage unique**, valable **30 s**. Le jeton d'accès ne figure jamais dans une URL, donc jamais dans les journaux ni dans l'historique. |
| Ticket invalide, expiré ou déjà utilisé | La connexion est fermée avec le code 1008 (violation de politique). |
| Abonnement | `{"type":"subscribe","teamId"}` : même contrôle d'appartenance que l'API (`TEAM_READ`). Sinon la réponse est `{"type":"error","code":"ACCESS_DENIED"}`. |
| Messages entrants | 512 octets au plus. Seuls `subscribe` et `ping` sont acceptés. |
| CORS | La poignée de main `/api/v1/realtime` accepte toutes les origines, sans cookie : elle n'est authentifiée que par le ticket, ce qui exclut toute requête intersite. Le reste de `/api/**` garde le CORS restreint (§10). |
| Desktop | Le relais local ne transporte pas les WebSocket. La page se connecte donc directement au backend, à l'adresse que celui-ci renvoie. La politique CSP du desktop autorise uniquement cette adresse (`connect-src 'self' ws://<backend>`). |

## Protocole

```
client → POST /api/v1/realtime/ticket            ← {ticket, url, expiresInMs}
client → WebSocket url (ws(s)://hôte/api/v1/realtime?ticket=…)
client → {"type":"subscribe","teamId":"…"}       ← {"type":"subscribed","teamId":"…"}
                                                 ← {"type":"changed","teamId":"…","topic":"games","at":"…"}
client → {"type":"ping"}                         ← {"type":"pong"}
```

Le `topic` est déduit de l'adresse modifiée :

- `/teams/{id}/players` donne `players` ;
- `/games/{id}/events` donne `games` ;
- `/game-events/{id}` donne `game-events`.

## Côté interface

- `src/realtime/realtime.ts` : une connexion unique, partagée par tous les écrans. Le client se reconnecte automatiquement (1 s, 2 s, 4 s… jusqu'à 30 s au plus), se réabonne à l'équipe active et ferme la connexion 2 s après le départ du dernier écran abonné.
- `useLiveRefresh(teamId, topics?)` : un compteur à placer dans les dépendances d'un chargement. Les rafales sont regroupées (600 ms), ce qui évite les rechargements en série pendant la saisie rapide d'un match.
- **Tableau de bord**, encadrement comme joueur : rechargé en direct sans effacer l'affichage. Un badge « En direct » signale la connexion, « Reconnexion… » sa perte.
- **Fiche de match** : la feuille de match, les tirs, les minutes et le score se mettent à jour quand un autre poste les modifie, par exemple un adjoint qui saisit pendant que l'entraîneur suit.

## Vérifications

- **Backend.** `RealtimeIntegrationTest` démarre un vrai serveur sur un port aléatoire et utilise le client WebSocket du JDK, avec une origine étrangère comme sur le desktop. Il vérifie :
  - le ticket ;
  - le refus d'abonnement à une équipe étrangère ;
  - le signal `games` après la création d'un match ;
  - l'absence de signal après une écriture refusée (403) ;
  - le signal après une suppression ;
  - le refus d'un ticket réutilisé (1008).
  - La suite backend complète passe : 61/61.
- **Web.** `realtime.test.ts` couvre le délai de reconnexion et la lecture défensive des messages. La suite vitest passe : 181.
- **Desktop.** `LocalAppServerTest` passe (10/10), y compris la politique CSP.
- **Navigateur réel**, deux sessions simultanées :
  - un score saisi depuis le second poste apparaît sur le tableau de bord du premier en environ 1 s, sans action ;
  - une interception enregistrée depuis le second poste met à jour la feuille de match ouverte sur le premier.

## Limites

- Les abonnements sont tenus en mémoire : une seule instance de backend, comme le prévoit le déploiement actuel. Plusieurs instances demanderaient un relais commun, par exemple PostgreSQL LISTEN/NOTIFY.
- Le signal suit l'écriture de la requête. Une modification faite hors API (tâche planifiée, script SQL) n'est pas diffusée.
