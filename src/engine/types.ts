// =====================================================================
// Wolfy — Typage de la machine à états du MJ
// Le moteur est PUR : (snapshot, commande) -> (phase, contexte, effets).
// Il s'exécute uniquement chez le MJ ; son état fin vit dans game_secrets
// (engine_phase + context). Les joueurs ne reçoivent que PublicPhase.
// =====================================================================

// ---------- Rôles / équipes ------------------------------------------
export const ROLES = ['werewolf', 'seer', 'witch', 'hunter', 'cupid', 'savior', 'wild_child', 'raven', 'villager'] as const;
export type Role = (typeof ROLES)[number];
export type Team = 'village' | 'werewolves' | 'lovers';
export type Marker = 'lover' | 'targeted' | 'protected' | 'poisoned' | 'raven';
export type DeathCause = 'werewolves' | 'poison' | 'vote' | 'hunter' | 'heartbreak';

/** Bornes v1 : le reste du paquet est composé de simples villageois. */
export const V1_COMPOSITION = {
  werewolf: { min: 1, max: 5 },
  seer: { min: 0, max: 1 },
  witch: { min: 0, max: 1 },
  hunter: { min: 0, max: 1 },
  cupid: { min: 0, max: 1 },
  savior: { min: 0, max: 1 },
  wild_child: { min: 0, max: 1 },
  raven: { min: 0, max: 1 },
} as const;

// ---------- Phases ----------------------------------------------------
export const ENGINE_PHASES = [
  'LOBBY',
  'ROLE_DISTRIBUTION',
  'ROLE_REVEAL',
  'NIGHT_FALL',
  'NIGHT_CUPID',
  'NIGHT_WILD_CHILD',
  'NIGHT_SEER',
  'NIGHT_SAVIOR',
  'NIGHT_WEREWOLVES',
  'NIGHT_WITCH',
  'NIGHT_RAVEN',
  'DAWN_RESOLUTION',
  'DEATH_REVEAL',
  'HUNTER_SHOT',
  'DAY_DEBATE',
  'VOTE',
  'VOTE_RESOLUTION',
  'VICTORY_CHECK', // transitoire : commande CHECK_VICTORY auto-dispatchée par le runtime
  'GAME_OVER',
] as const;
export type EnginePhase = (typeof ENGINE_PHASES)[number];

export const NIGHT_STEPS = ['NIGHT_CUPID', 'NIGHT_WILD_CHILD', 'NIGHT_SEER', 'NIGHT_SAVIOR', 'NIGHT_WEREWOLVES', 'NIGHT_WITCH', 'NIGHT_RAVEN'] as const;
export type NightStep = (typeof NIGHT_STEPS)[number];

/** Rôle qui agit à chaque étape de nuit. */
export const NIGHT_STEP_ROLE: Record<NightStep, Role> = {
  NIGHT_CUPID: 'cupid',
  NIGHT_WILD_CHILD: 'wild_child',
  NIGHT_SEER: 'seer',
  NIGHT_SAVIOR: 'savior',
  NIGHT_WEREWOLVES: 'werewolf',
  NIGHT_WITCH: 'witch',
  NIGHT_RAVEN: 'raven',
};

/** Phase diffusée aux joueurs (games.phase) : volontairement grossière. */
export type PublicPhase =
  | 'lobby' | 'role_reveal' | 'night' | 'dawn' | 'day' | 'vote' | 'hunter_shot' | 'game_over';

// ---------- Contexte (game_secrets.context) ----------------------------
export interface PendingDeath {
  playerId: string;
  cause: DeathCause;
}

export interface GameContext {
  round: number;                          // n° de nuit (1 = première nuit, Cupidon agit)
  cycle: 'after_night' | 'after_vote';    // d'où l'on vient (DEATH_REVEAL / HUNTER_SHOT / VICTORY_CHECK)
  wolfVictimId: string | null;            // consensus validé par le MJ à NIGHT_WEREWOLVES
  witchHealed: boolean;                   // potion de vie utilisée cette nuit
  witchPoisonTargetId: string | null;     // potion de mort utilisée cette nuit
  pendingDeaths: PendingDeath[];          // calculées à DAWN_RESOLUTION, révélées à DEATH_REVEAL
  hunterQueue: string[];                  // chasseurs morts n'ayant pas encore tiré
  voteTally: Record<string, number>;      // playerId -> nb de voix (VOTE_RESOLUTION)
  voteLeaders: string[];                  // ex æquo => MJ tranche
  decoyStep: boolean;                     // étape de nuit jouée "à blanc" (rôle mort) pour ne pas trahir
  winner: Team | null;
}

export const INITIAL_CONTEXT: GameContext = {
  round: 0,
  cycle: 'after_night',
  wolfVictimId: null,
  witchHealed: false,
  witchPoisonTargetId: null,
  pendingDeaths: [],
  hunterQueue: [],
  voteTally: {},
  voteLeaders: [],
  decoyStep: false,
  winner: null,
};

// ---------- Snapshot lu par le moteur ----------------------------------
export interface PlayerSnapshot {
  id: string;
  name: string;
  seat: number;
  isAlive: boolean;
  role: Role | null;                      // null tant que non distribué
  markers: Marker[];
  loverPartnerId: string | null;
  lifePotionUsed: boolean;
  deathPotionUsed: boolean;
  hasShot: boolean;                       // chasseur
  roleModelId?: string | null;
  lastProtectedId?: string | null;
  isProtected?: boolean;
  hasRavenCurse?: boolean;
  transformedToWolf?: boolean;
}

export interface EngineSnapshot {
  phase: EnginePhase;
  ctx: GameContext;
  players: PlayerSnapshot[];
  settings: { minPlayers: number; maxPlayers: number; revealRoleOnDeath: boolean; votesPublic: boolean };
}

// ---------- Commandes du MJ --------------------------------------------
export type GameCommand =
  | { type: 'START_GAME' }                                         // LOBBY -> ROLE_DISTRIBUTION
  | { type: 'REROLL_ROLES' }                                       // tirage aléatoire (boucle)
  | { type: 'ASSIGN_ROLE'; playerId: string; role: Role }          // distribution manuelle (boucle)
  | { type: 'CONFIRM_ROLES' }                                      // -> ROLE_REVEAL (cartes envoyées)
  | { type: 'BEGIN_NIGHT' }                                        // -> NIGHT_FALL (round + 1)
  | { type: 'WAKE_NEXT' }                                          // avance dans la nuit
  | { type: 'VALIDATE_ACTION'; actionId: string; accepted: boolean } // boucle : MJ valide une action
  | { type: 'PUBLISH_DEATHS' }                                     // DAWN_RESOLUTION -> DEATH_REVEAL
  | { type: 'CONTINUE' }                                           // DEATH_REVEAL -> HUNTER_SHOT | VICTORY_CHECK
  | { type: 'HUNTER_SHOT_DONE' }                                   // HUNTER_SHOT -> DEATH_REVEAL (révèle la cible du tir)
  | { type: 'CHECK_VICTORY' }                                      // automatique
  | { type: 'OPEN_VOTE' }                                          // DAY_DEBATE -> VOTE
  | { type: 'CLOSE_VOTE' }                                         // VOTE -> VOTE_RESOLUTION
  | { type: 'REVOTE' }                                             // VOTE_RESOLUTION -> VOTE (égalité)
  | { type: 'ELIMINATE'; playerId: string | null }                 // VOTE_RESOLUTION -> DEATH_REVEAL | VICTORY_CHECK
  | { type: 'RESTART' }                                            // GAME_OVER -> LOBBY
  | { type: 'ABORT' };                                             // * -> GAME_OVER
export type CommandType = GameCommand['type'];

// ---------- Effets déclaratifs (exécutés par le runtime MJ -> Supabase) -----
export type Audience =
  | { to: 'all' }
  | { to: 'alive' }
  | { to: 'role'; role: Role }
  | { to: 'players'; ids: string[] };

export type PlayerEventKind =
  | 'role_card' | 'wake_up' | 'sleep' | 'wolf_pack' | 'seer_result' | 'witch_prompt'
  | 'cupid_confirm' | 'lover_notice' | 'death_card' | 'hunter_prompt' | 'vote_open' | 'info';

export type Effect =
  | { type: 'ASSIGN_ROLES_RANDOM' }
  | { type: 'EMIT_EVENT'; audience: Audience; kind: PlayerEventKind; payload?: Record<string, unknown> }
  | { type: 'LOG'; visibility: 'public' | 'mj'; kind: string; payload?: Record<string, unknown> }
  | { type: 'COMPUTE_NIGHT_OUTCOME' }       // loups + sorcière + amoureux -> ctx.pendingDeaths
  | { type: 'APPLY_DEATHS' }                // is_alive=false, revealed_role, cascade amoureux, ctx.hunterQueue
  | { type: 'COMPUTE_HUNTER_SHOT' }         // action hunter_shoot -> ctx.pendingDeaths (cause 'hunter')
  | { type: 'TALLY_VOTES' }                 // actions day_vote -> ctx.voteTally / voteLeaders
  | { type: 'RESET_NIGHT_STATE' };          // ctx night*, markers 'targeted'/'protected'/'poisoned'

// ---------- Résultat ----------------------------------------------------
export type TransitionError =
  | 'COMMAND_NOT_ALLOWED'     // commande inconnue pour la phase courante
  | 'NOT_ENOUGH_PLAYERS'
  | 'TOO_MANY_PLAYERS'
  | 'INVALID_COMPOSITION'     // rôles non conformes à V1_COMPOSITION / non distribués
  | 'ROLES_NOT_ASSIGNED'
  | 'HUNTER_NOT_PENDING'
  | 'INVALID_ELIMINATION'
  | 'TIE_REQUIRES_DECISION';

export type TransitionResult =
  | {
      ok: true;
      phase: EnginePhase;
      ctx: GameContext;
      effects: Effect[];
      /** Commande à redispatcher immédiatement (états transitoires). */
      auto?: GameCommand;
    }
  | { ok: false; error: TransitionError };
