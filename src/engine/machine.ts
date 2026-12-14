// =====================================================================
// Wolfy — Machine à états (table de transitions + fonction pure)
// =====================================================================
import {
  NIGHT_STEPS,
  NIGHT_STEP_ROLE,
  V1_COMPOSITION,
  type CommandType,
  type Effect,
  type EnginePhase,
  type EngineSnapshot,
  type GameCommand,
  type GameContext,
  type NightStep,
  type PlayerSnapshot,
  type PublicPhase,
  type Role,
  type Team,
  type TransitionError,
  type TransitionResult,
} from './types';

// ---------- Mapping phase moteur -> phase publique ----------------------
export function toPublicPhase(phase: EnginePhase, ctx: GameContext): PublicPhase {
  switch (phase) {
    case 'LOBBY':
    case 'ROLE_DISTRIBUTION':
      return 'lobby';
    case 'ROLE_REVEAL':
      return 'role_reveal';
    case 'NIGHT_FALL':
    case 'NIGHT_CUPID':
    case 'NIGHT_WILD_CHILD':
    case 'NIGHT_SEER':
    case 'NIGHT_SAVIOR':
    case 'NIGHT_WEREWOLVES':
    case 'NIGHT_WITCH':
    case 'NIGHT_RAVEN':
    case 'DAWN_RESOLUTION': // le MJ calcule : les téléphones restent noirs
      return 'night';
    case 'DEATH_REVEAL':
      return 'dawn';
    case 'HUNTER_SHOT':
      return 'hunter_shot';
    case 'DAY_DEBATE':
      return 'day';
    case 'VOTE':
    case 'VOTE_RESOLUTION':
      return 'vote';
    case 'VICTORY_CHECK': // transitoire (quelques ms)
      return ctx.cycle === 'after_night' ? 'dawn' : 'vote';
    case 'GAME_OVER':
      return 'game_over';
  }
}

// ---------- Règles pures ------------------------------------------------
const alive = (s: EngineSnapshot): PlayerSnapshot[] => s.players.filter((p) => p.isAlive);
const roleInPlay = (s: EngineSnapshot, r: Role): boolean => s.players.some((p) => p.role === r);
const hasLivingActor = (s: EngineSnapshot, r: Role): boolean =>
  s.players.some((p) => p.role === r && p.isAlive);

export function computeWinner(players: readonly PlayerSnapshot[]): Team | null {
  const living = players.filter((p) => p.isAlive);
  const wolves = living.filter((p) => p.role === 'werewolf' || (p.role === 'wild_child' && p.transformedToWolf)).length;
  const others = living.length - wolves;

  const [a, b] = living;
  const isWolf = (player: PlayerSnapshot) => player.role === 'werewolf' || (player.role === 'wild_child' && player.transformedToWolf);
  if (a && b && living.length === 2 && a.loverPartnerId === b.id && isWolf(a) !== isWolf(b)) {
    return 'lovers'; // dernier couple mixte loup / villageois
  }
  if (wolves === 0) return 'village';
  if (wolves >= others) return 'werewolves';
  return null;
}

function compositionError(s: EngineSnapshot): TransitionError | null {
  if (s.players.some((p) => p.role === null)) return 'ROLES_NOT_ASSIGNED';
  const count = (r: Role) => s.players.filter((p) => p.role === r).length;
  for (const [role, { min, max }] of Object.entries(V1_COMPOSITION) as [keyof typeof V1_COMPOSITION, { min: number; max: number }][]) {
    const n = count(role);
    if (n < min || n > max) return 'INVALID_COMPOSITION';
  }
  return null;
}

/** Prochaine étape de nuit après `from` ; les rôles absents de la partie sont sautés, les rôles morts restent (leurre). */
function nextNightStep(s: EngineSnapshot, from: EnginePhase): NightStep | 'DAWN_RESOLUTION' {
  const idx = (NIGHT_STEPS as readonly EnginePhase[]).indexOf(from);
  for (const step of NIGHT_STEPS.slice(idx + 1)) {
    if ((step === 'NIGHT_CUPID' || step === 'NIGHT_WILD_CHILD') && s.ctx.round !== 1) continue;
    if (!roleInPlay(s, NIGHT_STEP_ROLE[step])) continue;
    return step;
  }
  return 'DAWN_RESOLUTION';
}

const isNightStep = (p: EnginePhase): p is NightStep => (NIGHT_STEPS as readonly EnginePhase[]).includes(p);

const newNightCtx = (ctx: GameContext): Partial<GameContext> => ({
  round: ctx.round + 1,
  cycle: 'after_night',
  wolfVictimId: null,
  witchHealed: false,
  witchPoisonTargetId: null,
  pendingDeaths: [],
  voteTally: {},
  voteLeaders: [],
});

// ---------- Définition d'une transition ---------------------------------
interface Def<C extends GameCommand = GameCommand> {
  target: (s: EngineSnapshot, c: C) => EnginePhase;
  guard?: (s: EngineSnapshot, c: C) => TransitionError | null;
  patch?: (s: EngineSnapshot, c: C) => Partial<GameContext>;
  effects?: (s: EngineSnapshot, c: C) => Effect[];
}
const def = <K extends CommandType>(d: Def<Extract<GameCommand, { type: K }>>): Def =>
  d as unknown as Def;

// ---------- Table de transitions ---------------------------------------
const TRANSITIONS: Record<EnginePhase, Partial<Record<CommandType, Def>>> = {
  LOBBY: {
    START_GAME: def<'START_GAME'>({
      target: () => 'ROLE_DISTRIBUTION',
      guard: (s) =>
        s.players.length < s.settings.minPlayers ? 'NOT_ENOUGH_PLAYERS'
        : s.players.length > s.settings.maxPlayers ? 'TOO_MANY_PLAYERS' : null,
      effects: () => [{ type: 'ASSIGN_ROLES_RANDOM' }],
    }),
  },

  ROLE_DISTRIBUTION: {
    REROLL_ROLES: def<'REROLL_ROLES'>({ target: () => 'ROLE_DISTRIBUTION', effects: () => [{ type: 'ASSIGN_ROLES_RANDOM' }] }),
    ASSIGN_ROLE: def<'ASSIGN_ROLE'>({ target: () => 'ROLE_DISTRIBUTION' }), // le runtime applique l'assignation
    CONFIRM_ROLES: def<'CONFIRM_ROLES'>({ target: () => 'ROLE_REVEAL', guard: compositionError }),
  },

  ROLE_REVEAL: {
    BEGIN_NIGHT: def<'BEGIN_NIGHT'>({ target: () => 'NIGHT_FALL', patch: (s) => newNightCtx(s.ctx) }),
  },

  NIGHT_FALL: { WAKE_NEXT: wakeNext() },
  NIGHT_CUPID: { WAKE_NEXT: wakeNext(), VALIDATE_ACTION: validateAction() },
  NIGHT_WILD_CHILD: { WAKE_NEXT: wakeNext(), VALIDATE_ACTION: validateAction() },
  NIGHT_SEER: { WAKE_NEXT: wakeNext(), VALIDATE_ACTION: validateAction() },
  NIGHT_SAVIOR: { WAKE_NEXT: wakeNext(), VALIDATE_ACTION: validateAction() },
  NIGHT_WEREWOLVES: { WAKE_NEXT: wakeNext(), VALIDATE_ACTION: validateAction() },
  NIGHT_WITCH: { WAKE_NEXT: wakeNext(), VALIDATE_ACTION: validateAction() },
  NIGHT_RAVEN: { WAKE_NEXT: wakeNext(), VALIDATE_ACTION: validateAction() },

  DAWN_RESOLUTION: {
    PUBLISH_DEATHS: def<'PUBLISH_DEATHS'>({ target: () => 'DEATH_REVEAL', patch: () => ({ cycle: 'after_night' }) }),
  },

  DEATH_REVEAL: {
    CONTINUE: def<'CONTINUE'>({ target: (s) => (s.ctx.hunterQueue.length > 0 ? 'HUNTER_SHOT' : 'VICTORY_CHECK') }),
  },

  HUNTER_SHOT: {
    // La cible du tir devient pendingDeaths (cause 'hunter') via COMPUTE_HUNTER_SHOT, puis est révélée.
    HUNTER_SHOT_DONE: def<'HUNTER_SHOT_DONE'>({
      target: () => 'DEATH_REVEAL',
      guard: (s) => (s.ctx.hunterQueue.length > 0 ? null : 'HUNTER_NOT_PENDING'),
      patch: (s) => ({ hunterQueue: s.ctx.hunterQueue.slice(1), pendingDeaths: [] }),
      effects: () => [{ type: 'COMPUTE_HUNTER_SHOT' }],
    }),
  },

  VICTORY_CHECK: {
    CHECK_VICTORY: def<'CHECK_VICTORY'>({
      target: (s) =>
        computeWinner(s.players) !== null ? 'GAME_OVER'
        : s.ctx.cycle === 'after_night' ? 'DAY_DEBATE' : 'NIGHT_FALL',
      patch: (s) => {
        const winner = computeWinner(s.players);
        if (winner) return { winner };
        return s.ctx.cycle === 'after_night' ? {} : newNightCtx(s.ctx);
      },
    }),
  },

  DAY_DEBATE: {
    OPEN_VOTE: def<'OPEN_VOTE'>({ target: () => 'VOTE', patch: () => ({ voteTally: {}, voteLeaders: [] }) }),
  },

  VOTE: {
    CLOSE_VOTE: def<'CLOSE_VOTE'>({ target: () => 'VOTE_RESOLUTION', effects: () => [{ type: 'TALLY_VOTES' }] }),
  },

  VOTE_RESOLUTION: {
    REVOTE: def<'REVOTE'>({
      target: () => 'VOTE',
      guard: (s) => (s.ctx.voteLeaders.length > 1 ? null : 'COMMAND_NOT_ALLOWED'),
      patch: () => ({ voteTally: {}, voteLeaders: [] }),
    }),
    ELIMINATE: def<'ELIMINATE'>({
      target: (_s, c) => (c.playerId === null ? 'VICTORY_CHECK' : 'DEATH_REVEAL'),
      guard: (s, c) =>
        c.playerId === null || alive(s).some((p) => p.id === c.playerId) ? null : 'INVALID_ELIMINATION',
      patch: (_s, c) => ({
        cycle: 'after_vote',
        pendingDeaths: c.playerId === null ? [] : [{ playerId: c.playerId, cause: 'vote' }],
      }),
    }),
  },

  GAME_OVER: {
    RESTART: def<'RESTART'>({ target: () => 'LOBBY' }),
  },
};

// ABORT : le MJ peut tout interrompre
for (const phase of Object.keys(TRANSITIONS) as EnginePhase[]) {
  if (phase !== 'GAME_OVER') {
    TRANSITIONS[phase].ABORT = def<'ABORT'>({
      target: () => 'GAME_OVER',
      patch: () => ({ winner: null }),
    });
  }
}

function wakeNext(): Def {
  return def<'WAKE_NEXT'>({
    target: (s) => nextNightStep(s, s.phase),
    patch: (s) => {
      const next = nextNightStep(s, s.phase);
      return { decoyStep: isNightStep(next) ? !hasLivingActor(s, NIGHT_STEP_ROLE[next]) : false };
    },
    effects: (s) =>
      isNightStep(s.phase)
        ? [{ type: 'EMIT_EVENT', audience: { to: 'role', role: NIGHT_STEP_ROLE[s.phase] }, kind: 'sleep' }]
        : [],
  });
}

function validateAction(): Def {
  return def<'VALIDATE_ACTION'>({ target: (s) => s.phase }); // boucle ; effet appliqué par le runtime
}

// ---------- Effets d'entrée de phase -----------------------------------
const ENTER: Partial<Record<EnginePhase, (s: EngineSnapshot) => Effect[]>> = {
  ROLE_REVEAL: () => [
    // payload personnalisé par le runtime : { role } du destinataire
    { type: 'EMIT_EVENT', audience: { to: 'all' }, kind: 'role_card' },
    { type: 'LOG', visibility: 'mj', kind: 'roles_distributed' },
  ],
  NIGHT_FALL: () => [
    { type: 'RESET_NIGHT_STATE' },
    { type: 'EMIT_EVENT', audience: { to: 'all' }, kind: 'sleep' },
    { type: 'LOG', visibility: 'public', kind: 'night_started' },
  ],
  NIGHT_CUPID: (s) => [{ type: 'EMIT_EVENT', audience: { to: 'role', role: 'cupid' }, kind: 'wake_up', payload: { round: s.ctx.round } }],
  NIGHT_SEER: () => [{ type: 'EMIT_EVENT', audience: { to: 'role', role: 'seer' }, kind: 'wake_up' }],
  NIGHT_WILD_CHILD: () => [{ type: 'EMIT_EVENT', audience: { to: 'role', role: 'wild_child' }, kind: 'wake_up' }],
  NIGHT_SAVIOR: () => [{ type: 'EMIT_EVENT', audience: { to: 'role', role: 'savior' }, kind: 'wake_up' }],
  NIGHT_WEREWOLVES: () => [
    { type: 'EMIT_EVENT', audience: { to: 'role', role: 'werewolf' }, kind: 'wolf_pack' }, // liste des loups
    { type: 'EMIT_EVENT', audience: { to: 'role', role: 'werewolf' }, kind: 'wake_up' },
  ],
  NIGHT_WITCH: (s) => [
    {
      type: 'EMIT_EVENT',
      audience: { to: 'role', role: 'witch' },
      kind: 'witch_prompt',
      payload: { victimId: s.ctx.wolfVictimId }, // la victime n'est révélée qu'à la sorcière
    },
  ],
  NIGHT_RAVEN: () => [{ type: 'EMIT_EVENT', audience: { to: 'role', role: 'raven' }, kind: 'wake_up' }],
  DAWN_RESOLUTION: () => [{ type: 'COMPUTE_NIGHT_OUTCOME' }, { type: 'LOG', visibility: 'mj', kind: 'night_resolved' }],
  DEATH_REVEAL: () => [
    { type: 'APPLY_DEATHS' },
    { type: 'EMIT_EVENT', audience: { to: 'all' }, kind: 'death_card' }, // seuls les morts du moment reçoivent la carte MORT
    { type: 'LOG', visibility: 'public', kind: 'death_announced' },
  ],
  HUNTER_SHOT: (s) => [
    { type: 'EMIT_EVENT', audience: { to: 'players', ids: s.ctx.hunterQueue.slice(0, 1) }, kind: 'hunter_prompt' },
    { type: 'LOG', visibility: 'public', kind: 'hunter_shot_started' },
  ],
  DAY_DEBATE: () => [{ type: 'LOG', visibility: 'public', kind: 'day_started' }], // carte Villageois pour tous (UI)
  VOTE: () => [{ type: 'EMIT_EVENT', audience: { to: 'alive' }, kind: 'vote_open' }],
  GAME_OVER: (s) => [{ type: 'LOG', visibility: 'public', kind: 'game_over', payload: { winner: s.ctx.winner } }],
};

// ---------- API ---------------------------------------------------------
/** Commandes proposables dans l'UI du MJ pour la phase courante (hors automatiques). */
export function allowedCommands(phase: EnginePhase): CommandType[] {
  return (Object.keys(TRANSITIONS[phase]) as CommandType[]).filter((c) => c !== 'CHECK_VICTORY');
}

export function transition(snapshot: EngineSnapshot, command: GameCommand): TransitionResult {
  const d = TRANSITIONS[snapshot.phase][command.type];
  if (!d) return { ok: false, error: 'COMMAND_NOT_ALLOWED' };

  const error = d.guard?.(snapshot, command) ?? null;
  if (error) return { ok: false, error };

  const phase = d.target(snapshot, command);
  const ctx: GameContext = { ...snapshot.ctx, ...(d.patch?.(snapshot, command) ?? {}) };
  const next: EngineSnapshot = { ...snapshot, phase, ctx };
  const effects = [...(d.effects?.(snapshot, command) ?? []), ...(ENTER[phase]?.(next) ?? [])];

  return {
    ok: true,
    phase,
    ctx,
    effects,
    ...(phase === 'VICTORY_CHECK' ? { auto: { type: 'CHECK_VICTORY' } as const } : {}),
  };
}
