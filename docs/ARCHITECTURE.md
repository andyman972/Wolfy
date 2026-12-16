# Wolfy — Architecture (v1)

## 1. Principes anti-triche

| Donnée | Table | Qui peut la lire (RLS) |
|---|---|---|
| État public (code, phase grossière, round, vainqueur) | `games` | MJ + joueurs de la partie |
| État moteur (phase fine, contexte, jeton MJ) | `game_secrets` | MJ uniquement |
| Pseudo, place, vivant/mort, rôle révélé à la mort | `players` | MJ + joueurs de la partie |
| Rôle, marqueurs (amoureux, protégé…), potions | `player_roles` | MJ ; chaque joueur **sa propre ligne** |
| Jeton de reconnexion (hash) | `player_sessions` | personne (RPC uniquement) |
| Actions (nuit, vote, tir) | `actions` | MJ ; chacun les siennes ; loups : `wolf_vote` de la meute **pendant NIGHT_WEREWOLVES** |
| Annonces / animations publiques, audit MJ | `game_logs` | `public` : participants ; `mj` : MJ |
| Messages privés qui pilotent l'écran (carte de rôle, résultat voyante, victime pour la sorcière, carte MORT…) | `player_events` | destinataire + MJ |

* **Identité** : `signInAnonymously()` (aucun compte). La session supabase-js persistée en `localStorage` = reconnexion instantanée ; en secours, `rejoin_game(token)` / `resume_host(game, token)` rattachent le jeton (stocké haché) à une nouvelle identité.
* **Écritures joueurs** : uniquement via RPC `SECURITY DEFINER` (`join_game`, `submit_action`, `ack_event`, `touch_player`) qui valident rôle, phase moteur, vivant, cibles, potions.
* **Écritures MJ** : directes (RLS `is_host`), avec privilèges **par colonne** (`code`, `host_id`, `user_id` jamais modifiables).
* **Phase publique grossière** : `games.phase` ne dit pas quelle étape de nuit est en cours (sinon on déduirait quels rôles sont vivants). Les rôles concernés sont réveillés via leur `player_events` privé.
* **Loups** : la meute se connaît via un event `wolf_pack` émis au début de `NIGHT_WEREWOLVES` (Realtime n'émet rien quand une visibilité RLS change).
* **Limite connue** : les `DELETE` Realtime ne sont pas filtrés par RLS → jamais de suppression sur les tables diffusées côté joueur hors MJ.
* Les migrations ont été exécutées et vérifiées sur Postgres (PGlite) : un joueur voit 1 seule ligne de `player_roles`, 0 `game_secrets`, 0 action d'autrui ; écritures directes refusées.

## Flux d'accueil implémenté

* `src/features/home/HomeScreen.tsx` contient les onglets Joueur/MJ, le préremplissage `?code=XXXX`, le QR Code, le lobby MJ temps réel, l'exclusion des joueurs et la sélection des rôles.
* `src/hooks/useGameSession.ts` garantit l'authentification anonyme, la restauration par jeton, les abonnements Realtime et la reprise du bon écran.
* La RPC `start_game(uuid, jsonb)` vérifie au serveur le nombre de joueurs, la répartition, attribue les rôles, émet les cartes privées et démarre la partie dans une seule transaction.

## Interface joueur

* `PlayerGameScreen.tsx` choisit l'écran depuis la phase publique et les événements privés : sommeil, rôle actif, débat, vote, spectateur, victoire.
* `player_game_snapshot(uuid)` est la seule voie d'accès à la phase fine pour un joueur. Elle retourne uniquement son identité, son propre rôle, son tour actif, ses potions et, pour un Loup pendant sa seule phase, les prénoms de la meute.
* Le compteur de participation au vote est un agrégat anonyme. Aucun joueur ne reçoit les votes ou les cibles d'un autre joueur, sauf les votes des Loups pendant `NIGHT_WEREWOLVES`.
* La carte secrète s'affiche uniquement après activation par le joueur ; un second appui sur le bouton la masque immédiatement.

## Fiabilité et PWA

* `public/manifest.webmanifest` et `public/sw.js` rendent le jeu installable sans dépendance Workbox.
* Le cache se limite au shell, aux assets, aux icônes et aux sons. Les routes `/rest/` et `/auth/` ne sont jamais mises en cache : aucun rôle, jeton ou payload de partie n'est stocké dans le service worker.
* Le MJ utilise le Screen Wake Lock quand le navigateur le permet.
* Les réglages audio sont persistés localement, tandis que le service worker ne conserve aucune donnée Supabase.
* La transition du MJ utilise `game_secrets.version` : un second clic ou un appareil obsolète reçoit `phase_changed` au lieu d'appliquer deux fois une phase.

## Vérification automatique

```bash
npm audit --audit-level=high
npm run lint
npm test
npm run build
```

La suite exécute les tests de la machine à états dans `src/engine/machine.test.ts`,
les migrations PostgreSQL/RLS dans `supabase/tests/security.test.ts`, et les
limites de confidentialité du service worker dans `src/pwa.test.ts`.

Le workflow `.github/workflows/ci.yml` exécute les mêmes contrôles sur chaque
push vers `main` et chaque Pull Request.

## Tableau de bord du MJ

* `src/features/game-master/GameMasterDashboard.tsx` compose l'en-tête fixe, la grille 2 colonnes, le panneau de phase du pouce, l'historique et les bottoms sheets.
* `src/features/game-master/useGameMaster.ts` maintient en temps réel les rôles, marqueurs, actions et logs que seul le MJ peut recevoir.
* `0005_game_master.sql` rend atomiques les transitions, les morts/résurrections, les amoureux, les actions manuelles, la résolution des votes et la détection de victoire.

## 2. Machine à états

Moteur pur `(snapshot, commande) → (phase, contexte, effets)` exécuté chez le MJ — voir [`src/engine/types.ts`](../src/engine/types.ts) et [`src/engine/machine.ts`](../src/engine/machine.ts).

```mermaid
stateDiagram-v2
    [*] --> LOBBY
    LOBBY --> ROLE_DISTRIBUTION: START_GAME [min ≤ joueurs ≤ 20]
    ROLE_DISTRIBUTION --> ROLE_DISTRIBUTION: REROLL_ROLES / ASSIGN_ROLE
    ROLE_DISTRIBUTION --> ROLE_REVEAL: CONFIRM_ROLES [composition v1 valide]
    ROLE_REVEAL --> NIGHT_FALL: BEGIN_NIGHT (round+1)

    state "Nuit (public: night — écrans noirs)" as Night {
        NIGHT_FALL --> NIGHT_CUPID: WAKE_NEXT [round=1]
        NIGHT_FALL --> NIGHT_SEER: WAKE_NEXT
        NIGHT_CUPID --> NIGHT_SEER: WAKE_NEXT
        NIGHT_SEER --> NIGHT_WEREWOLVES: WAKE_NEXT
        NIGHT_WEREWOLVES --> NIGHT_WITCH: WAKE_NEXT
        NIGHT_WITCH --> DAWN_RESOLUTION: WAKE_NEXT
    }

    DAWN_RESOLUTION --> DEATH_REVEAL: PUBLISH_DEATHS
    DEATH_REVEAL --> HUNTER_SHOT: CONTINUE [chasseur mort]
    DEATH_REVEAL --> VICTORY_CHECK: CONTINUE
    HUNTER_SHOT --> DEATH_REVEAL: HUNTER_SHOT_DONE
    VICTORY_CHECK --> GAME_OVER: CHECK_VICTORY [vainqueur]
    VICTORY_CHECK --> DAY_DEBATE: CHECK_VICTORY [après nuit]
    VICTORY_CHECK --> NIGHT_FALL: CHECK_VICTORY [après vote] (round+1)
    DAY_DEBATE --> VOTE: OPEN_VOTE
    VOTE --> VOTE_RESOLUTION: CLOSE_VOTE
    VOTE_RESOLUTION --> VOTE: REVOTE [égalité]
    VOTE_RESOLUTION --> DEATH_REVEAL: ELIMINATE(joueur)
    VOTE_RESOLUTION --> VICTORY_CHECK: ELIMINATE(null)
    GAME_OVER --> LOBBY: RESTART
```

`ABORT` (MJ) est possible depuis toute phase → `GAME_OVER`. `VICTORY_CHECK` est transitoire : le moteur renvoie `auto: CHECK_VICTORY`, redispatché par le runtime après application des effets.

### Mapping phase moteur → phase publique → écran joueur

| Phase moteur | `games.phase` | Écran joueur |
|---|---|---|
| LOBBY, ROLE_DISTRIBUTION | `lobby` | Salle d'attente / **personnalisation de l'avatar** (rôle encore caché) |
| ROLE_REVEAL | `role_reveal` | Carte de rôle + description à côté de l'éditeur d'avatar (dernière édition possible) |
| NIGHT_*, DAWN_RESOLUTION | `night` | **Écran noir uniforme** ; seul le rôle réveillé voit sa carte se révéler (event `wake_up`) |
| DEATH_REVEAL | `dawn` | Carte **MORT** animée sur l'écran du mort ; annonce publique pour les autres |
| HUNTER_SHOT | `hunter_shot` | Écran de tir pour le chasseur (event `hunter_prompt`) ; autres : attente |
| DAY_DEBATE | `day` | **Village autour du feu de camp** (avatars, éliminés en fantôme) |
| VOTE, VOTE_RESOLUTION | `vote` | Choix du vote (vivants) / résultat |
| GAME_OVER | `game_over` | Écran de victoire |

Nuit : Cupidon (1re nuit) → Voyante → Loups → Sorcière. Les rôles absents de la partie sont sautés ; un rôle **mort** reste une étape « leurre » (`ctx.decoyStep`) que le MJ joue normalement pour ne rien trahir par le timing.

## 3. Arborescence du projet

```
wolfy/
├─ public/
│  ├─ icons/                     # icônes PWA (192/512/maskable)
│  └─ cards/                     # visuels des cartes (svg/webp) : 6 rôles + dos + MORT
├─ supabase/
│  ├─ config.toml                # enable_anonymous_sign_ins = true
│  ├─ migrations/
│  │  ├─ 0001_schema.sql         # types, tables, index, triggers, vue MJ
│  │  ├─ 0002_rls.sql            # helpers, privilèges, policies, Realtime
│  │  ├─ 0003_rpc.sql            # create_game, join_game, submit_action…
│  │  ├─ 0004_lobby_actions.sql  # lancement transactionnel + attribution des rôles
│  │  ├─ 0005_game_master.sql    # commandes atomiques MJ
│  │  ├─ 0006_player_snapshot.sql # snapshot strictement personnel du joueur
│  │  ├─ 0007_role_setup_and_replay.sql # préparation MJ + rejouer la même table
│  │  ├─ 0008_bulk_vote_validation.sql # validation groupée des bulletins par le MJ
│  │  ├─ 0009_extended_roles_schema.sql # enum + colonnes Salvateur/Enfant/Corbeau
│  │  ├─ 0010_extended_roles_logic.sql  # phases, actions, conversion et vote maudit
│  │  ├─ 0011_guarded_host_actions.sql  # verrou optimiste des transitions MJ
│  │  └─ 0012_player_avatars.sql        # avatar_config public + RPC update_my_avatar (phases d'attribution) + vue MJ
│  └─ seed.sql                   # partie de démo (20 joueurs)
├─ src/
│  ├─ main.tsx
│  ├─ App.tsx                    # routes : / , /join , /host , /play
│  ├─ index.css                  # Tailwind, thème sombre par défaut
│  ├─ app/
│  │  ├─ router.tsx
│  │  └─ providers/              # AuthProvider (anonymous), GameProvider, ToastProvider
│  ├─ lib/
│  │  ├─ supabase.ts             # client + persistSession
│  │  ├─ database.types.ts       # généré (supabase gen types)
│  │  ├─ session.ts              # jetons localStorage (player/host)
│  │  ├─ rpc.ts                  # wrappers typés des RPC
│  │  ├─ qr.ts                   # QR code (lien /join?code=ABCD)
│  │  └─ wakeLock.ts             # Screen Wake Lock
│  ├─ engine/                    # ← MJ uniquement, pur & testé
│  │  ├─ types.ts                # phases, contexte, commandes, effets
│  │  ├─ machine.ts              # table de transitions + transition()
│  │  ├─ roles.ts                # composition v1, tirage aléatoire
│  │  ├─ nightResolution.ts      # loups / sorcière / amoureux -> morts
│  │  ├─ voting.ts               # dépouillement, égalités
│  │  └─ __tests__/              # machine.test.ts, nightResolution.test.ts
│  ├─ runtime/
│  │  ├─ hostRuntime.ts          # charge snapshot, dispatch(cmd), exécute les effets (Supabase), verrou optimiste
│  │  └─ effects/                # emitEvent, log, applyDeaths, tallyVotes, assignRoles…
│  ├─ features/
│  │  ├─ landing/                # HomePage (Créer / Rejoindre)
│  │  ├─ join/                   # JoinPage (prénom + code), reprise de session
│  │  ├─ host/
│  │  │  ├─ HostLobbyPage.tsx    # code + QR + liste des joueurs
│  │  │  ├─ HostDashboard.tsx    # 20 joueurs : nom, rôle, statut, marqueurs
│  │  │  ├─ PhaseControls.tsx    # boutons = allowedCommands(phase)
│  │  │  ├─ ActionValidator.tsx  # validation des actions de la nuit
│  │  │  ├─ RoleAssigner.tsx     # aléatoire / manuel
│  │  │  └─ components/          # PlayerRow, MarkerBadge, PhaseTimeline, LogFeed
│  │  └─ player/
│  │     ├─ PlayerShell.tsx      # choisit l'écran selon games.phase + player_events
│  │     ├─ screens/             # LobbyScreen, RoleRevealScreen, NightBlackScreen,
│  │     │                       # DayVillagerScreen, DeathScreen, VoteScreen,
│  │     │                       # HunterScreen, GameOverScreen
│  │     ├─ night/               # CupidPanel, SeerPanel, WolfPanel, WitchPanel
│  │     └─ components/          # RoleCard (flip), PlayerPicker, CardReveal
│  ├─ hooks/                     # useGame, usePlayers, usePlayerEvents, useMyRole, useHostSnapshot,
│  │                             # useRealtimeChannel (reconnexion + resync), usePresence
│  ├─ stores/                    # zustand : gameStore, eventsStore
│  ├─ ui/                        # Button, Card, Modal, Sheet, Spinner, animations (framer-motion)
│  └─ types/
├─ index.html
├─ vite.config.ts                # vite-plugin-pwa (manifest, service worker)
├─ tailwind.config.ts
├─ tsconfig.json
├─ package.json
├─ .env.example                  # VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
└─ docs/ARCHITECTURE.md
```
