import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const migrations = [
  '0001_schema.sql',
  '0002_rls.sql',
  '0003_rpc.sql',
  '0004_lobby_actions.sql',
  '0005_game_master.sql',
  '0006_player_snapshot.sql',
  '0007_role_setup_and_replay.sql',
  '0008_bulk_vote_validation.sql',
  '0009_extended_roles_schema.sql',
  '0010_extended_roles_logic.sql',
  '0011_guarded_host_actions.sql',
  '0012_player_avatars.sql',
];

describe('Supabase RLS and phase engine', () => {
  let db: PGlite;
  const ids: Record<string, string> = {};
  const game: { id: string; code: string } = { id: '', code: '' };
  const players: Array<{ id: string; role: string; who: string }> = [];

  beforeAll(async () => {
    db = new PGlite({ extensions: { pgcrypto } });
    await db.exec(`
      create role anon nologin;
      create role authenticated nologin;
      create schema auth;
      create schema extensions;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.sub', true), '')::uuid
      $$;
      create publication supabase_realtime;
      grant usage on schema public, auth, extensions to anon, authenticated;
      create extension if not exists pgcrypto with schema extensions;
    `);
    for (const migration of migrations) {
      const path = resolve(process.cwd(), 'supabase', 'migrations', migration);
      await db.exec(readFileSync(path, 'utf8'));
    }

    for (const who of ['host', 'p0', 'p1', 'p2', 'p3']) {
      ids[who] = (await db.query('insert into auth.users values (gen_random_uuid()) returning id')).rows[0].id as string;
    }
    game.code = (await as('host', 'select public.create_game() as result')).rows[0].result.code;
    game.id = (await as('host', `select id from public.games where code=$1`, [game.code])).rows[0].id as string;
    for (let index = 0; index < 4; index += 1) {
      await as(`p${index}`, 'select public.join_game($1,$2)', [game.code, `Player${index}`]);
    }
    await as('host', 'select public.start_game($1,$2)', [
      game.id,
      { werewolf: 2, seer: 1, witch: 0, hunter: 0, cupid: 0, savior: 1, wild_child: 0, raven: 0 },
    ]);
    const rows = (await as('host', `
      select hp.id, hp.role, p.user_id
      from public.host_players_view hp
      join public.players p on p.id=hp.id
      where hp.game_id=$1
    `, [game.id])).rows as Array<{ id: string; role: string; user_id: string }>;
    for (const row of rows) {
      players.push({
        id: row.id,
        role: row.role,
        who: Object.entries(ids).find(([, id]) => id === row.user_id)?.[0] ?? '',
      });
    }
  });

  afterAll(async () => {
    await db.close();
  });

  async function as(who: string, sql: string, params?: unknown[]) {
    await db.exec(`reset role; select set_config('request.jwt.sub', '${ids[who]}', false); set role authenticated;`);
    return db.query(sql, params);
  }

  it('keeps roles hidden until the MJ reveals the cards', async () => {
    const snapshot = (await as('p0', 'select public.player_game_snapshot($1) result', [game.id])).rows[0].result;
    expect(snapshot.player.role).toBeNull();

    const directRows = (await as('p0', 'select count(*)::int count from public.player_roles where game_id=$1', [game.id])).rows[0].count;
    expect(directRows).toBe(0);
  });

  it('exposes every role only to the host', async () => {
    const count = (await as('host', 'select count(*)::int count from public.player_roles where game_id=$1', [game.id])).rows[0].count;
    expect(count).toBe(4);

    await as('host', 'select public.gm_reveal_roles($1)', [game.id]);
    for (const player of players) {
      const rows = (await as(player.who, 'select role from public.player_roles where game_id=$1', [game.id])).rows;
      expect(rows).toHaveLength(1);
      expect(rows[0].role).toBe(player.role);
    }
  });

  it('prevents players from mutating life state directly', async () => {
    const result = await as('p0', 'update public.players set is_alive=false returning id');
    expect(result.rows).toHaveLength(0);
  });

  it('returns the wolf pack only during the wolf phase', async () => {
    await as('host', 'select public.gm_advance_phase($1,false,null)', [game.id]); // NIGHT_FALL
    await as('host', 'select public.gm_advance_phase($1,true,null)', [game.id]); // to seer
    await as('host', 'select public.gm_advance_phase($1,true,null)', [game.id]); // to savior
    await as('host', 'select public.gm_advance_phase($1,true,null)', [game.id]); // to wolves

    const wolf = players.find((entry) => entry.role === 'werewolf')!;
    const nonWolf = players.find((entry) => entry.role !== 'werewolf')!;
    const wolfSnapshot = (await as(wolf.who, 'select public.player_game_snapshot($1) result', [game.id])).rows[0].result;
    const nonWolfSnapshot = (await as(nonWolf.who, 'select public.player_game_snapshot($1) result', [game.id])).rows[0].result;
    expect(wolfSnapshot.turn.wolfMates).toHaveLength(1);
    expect(nonWolfSnapshot.turn.wolfMates).toHaveLength(0);
  });

  it('rejects protecting the same Salvateur target twice', async () => {
    const savior = players.find((entry) => entry.role === 'savior')!;
    const nonWolf = players.find((entry) => entry.role !== 'werewolf' && entry.role !== 'savior')!;
    await as('host', 'update public.player_roles set last_protected_id=$1 where player_id=$2', [nonWolf.id, savior.id]);
    await as('host', `update public.game_secrets set engine_phase='NIGHT_SAVIOR' where game_id=$1`, [game.id]);
    await expect(
      as(savior.who, 'select public.submit_action($1,$2,$3,$4)', [game.id, 'savior_protect', [nonWolf.id], {}]),
    ).rejects.toThrow();
  });

  it('rejects two MJ transitions from the same stale version', async () => {
    const current = (await as('host', `
      select version, engine_phase from public.game_secrets where game_id=$1
    `, [game.id])).rows[0] as { version: number; engine_phase: string };
    const first = as('host', 'select public.gm_advance_phase_guarded($1,true,null,$2)', [game.id, current.version]);
    await expect(first).resolves.toBeDefined();
    await expect(
      as('host', 'select public.gm_advance_phase_guarded($1,true,null,$2)', [game.id, current.version]),
    ).rejects.toThrow(/phase_changed/i);
  });

  it('allows a player to update an avatar only during role distribution', async () => {
    const avatar = {
      skinTone: '#E9A879',
      hairStyle: 'bob',
      hairColor: '#6B3E26',
      eyes: 'wink',
      accessory: 'glasses',
      outfitColor: '#8B5CF6',
      bgColor: '#3F1D5C',
    };
    await as('host', `update public.game_secrets set engine_phase='ROLE_DISTRIBUTION' where game_id=$1`, [game.id]);
    const updated = (await as('p0', 'select public.update_my_avatar($1,$2) result', [game.id, avatar])).rows[0].result;
    expect(updated).toEqual(avatar);

    const stored = (await as('host', `select avatar_config from public.players where game_id=$1 and user_id=$2`, [game.id, ids.p0])).rows[0].avatar_config;
    expect(stored).toEqual(avatar);

    await as('host', `update public.game_secrets set engine_phase='ROLE_REVEAL' where game_id=$1`, [game.id]);
    expect((await as('p0', 'select public.update_my_avatar($1,$2) result', [game.id, avatar])).rows[0].result).toEqual(avatar);

    await as('host', `update public.game_secrets set engine_phase='NIGHT_FALL' where game_id=$1`, [game.id]);
    await expect(
      as('p0', 'select public.update_my_avatar($1,$2)', [game.id, avatar]),
    ).rejects.toThrow(/avatar_locked/i);

    const hostView = (await as('host', `select avatar_config from public.host_players_view where game_id=$1 and id is not null limit 1`, [game.id])).rows;
    expect(hostView[0].avatar_config).toBeTruthy();
  });

  it('rejects invalid avatar shapes before exposing them to the room', async () => {
    await as('host', `update public.game_secrets set engine_phase='ROLE_DISTRIBUTION' where game_id=$1`, [game.id]);
    await expect(
      as('p0', 'select public.update_my_avatar($1,$2)', [
        game.id,
        { ...JSON.parse(JSON.stringify({})), unknown: true },
      ]),
    ).rejects.toThrow();
  });
});
