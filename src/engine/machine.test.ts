import { describe, expect, it } from 'vitest';
import { computeWinner, toPublicPhase, transition } from './machine';
import { INITIAL_CONTEXT, type EngineSnapshot, type PlayerSnapshot, type Role } from './types';

function player(id: string, role: Role, overrides: Partial<PlayerSnapshot> = {}): PlayerSnapshot {
  return {
    id,
    name: id,
    seat: Number(id.replace(/\D/g, '')) || 1,
    isAlive: true,
    role,
    markers: [],
    loverPartnerId: null,
    lifePotionUsed: false,
    deathPotionUsed: false,
    hasShot: false,
    ...overrides,
  };
}

function snapshot(players: PlayerSnapshot[], overrides: Partial<EngineSnapshot> = {}): EngineSnapshot {
  return {
    phase: 'LOBBY',
    ctx: { ...INITIAL_CONTEXT },
    players,
    settings: {
      minPlayers: 4,
      maxPlayers: 20,
      revealRoleOnDeath: true,
      votesPublic: false,
    },
    ...overrides,
  };
}

describe('transition', () => {
  it('keeps fine night phases private while mapping the public phase', () => {
    const state = snapshot([], { phase: 'NIGHT_SAVIOR', ctx: { ...INITIAL_CONTEXT, round: 2 } });
    expect(toPublicPhase(state.phase, state.ctx)).toBe('night');
  });

  it('orders all first-night roles and skips one-shot roles on night two', () => {
    const roles = snapshot([
      player('1', 'werewolf'),
      player('2', 'cupid'),
      player('3', 'wild_child'),
      player('4', 'seer'),
      player('5', 'savior'),
      player('6', 'witch'),
      player('7', 'raven'),
      player('8', 'villager'),
    ], { phase: 'ROLE_REVEAL' });
    const firstNight = transition(roles, { type: 'BEGIN_NIGHT' });
    expect(firstNight.ok && firstNight.ctx.round).toBe(1);

    const phases: string[] = [];
    let state: EngineSnapshot = { ...roles, phase: 'NIGHT_FALL', ctx: { ...roles.ctx, round: 1 } };
    for (let index = 0; index < 8; index += 1) {
      const result = transition(state, { type: 'WAKE_NEXT' });
      if (!result.ok) throw new Error(result.error);
      phases.push(result.phase);
      state = { ...state, phase: result.phase, ctx: result.ctx };
      if (result.phase === 'DAWN_RESOLUTION') break;
    }
    expect(phases).toEqual([
      'NIGHT_CUPID',
      'NIGHT_WILD_CHILD',
      'NIGHT_SEER',
      'NIGHT_SAVIOR',
      'NIGHT_WEREWOLVES',
      'NIGHT_WITCH',
      'NIGHT_RAVEN',
      'DAWN_RESOLUTION',
    ]);

    const nextNight = transition(
      { ...state, phase: 'NIGHT_FALL', ctx: { ...state.ctx, round: 2 } },
      { type: 'WAKE_NEXT' },
    );
    expect(nextNight.ok && nextNight.phase).toBe('NIGHT_SEER');
  });

  it('rejects invalid phase commands and allows force-independent aborts', () => {
    const state = snapshot([player('1', 'werewolf')], { phase: 'VOTE' });
    expect(transition(state, { type: 'WAKE_NEXT' })).toEqual({
      ok: false,
      error: 'COMMAND_NOT_ALLOWED',
    });
    expect(transition(state, { type: 'ABORT' })).toMatchObject({ ok: true, phase: 'GAME_OVER' });
  });
});

describe('computeWinner', () => {
  it('counts a transformed Wild Child as a wolf', () => {
    expect(computeWinner([
      player('1', 'wild_child', { transformedToWolf: true }),
      player('2', 'villager'),
    ])).toBe('werewolves');
  });

  it('awards the village when the last wolf is gone', () => {
    expect(computeWinner([
      player('1', 'werewolf', { isAlive: false }),
      player('2', 'villager'),
    ])).toBe('village');
  });

  it('awards a mixed final couple to the lovers', () => {
    expect(computeWinner([
      player('1', 'werewolf', { loverPartnerId: '2' }),
      player('2', 'villager', { loverPartnerId: '1' }),
    ])).toBe('lovers');
  });
});
