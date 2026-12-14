-- =====================================================================
-- Wolfy — 0007 : préparation secrète des rôles et nouvelle manche
-- =====================================================================

-- Un rôle distribué n'est pas encore « révélé ». Pendant ROLE_DISTRIBUTION,
-- même son propriétaire ne peut pas lire la ligne player_roles via SELECT.
drop policy if exists player_roles_select_self on public.player_roles;
create policy player_roles_select_self on public.player_roles
  for select to authenticated
  using (
    player_id = app.my_player_id(game_id)
    and app.engine_phase(game_id) <> 'ROLE_DISTRIBUTION'
  );

-- Le snapshot personnel doit lui aussi masquer son rôle pendant la préparation.
create or replace function public.player_game_snapshot(p_game uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_player public.players;
  v_role public.player_roles;
  v_game public.games;
  v_phase public.engine_phase;
  v_ctx jsonb;
  v_active boolean := false;
  v_pack jsonb := '[]'::jsonb;
  v_witch_victim jsonb;
  v_alive int;
  v_voted int;
begin
  select p.* into v_player from public.players p
  where p.game_id = p_game and p.user_id = auth.uid();
  if not found then raise exception 'not_in_game' using errcode = '42501'; end if;

  select * into v_game from public.games g where g.id = p_game;
  select * into v_role from public.player_roles r where r.player_id = v_player.id;
  select s.engine_phase, s.context into v_phase, v_ctx
  from public.game_secrets s where s.game_id = p_game;

  v_active := v_player.is_alive and (
    (v_phase = 'NIGHT_CUPID' and v_role.role = 'cupid') or
    (v_phase = 'NIGHT_SEER' and v_role.role = 'seer') or
    (v_phase = 'NIGHT_WEREWOLVES' and v_role.role = 'werewolf') or
    (v_phase = 'NIGHT_WITCH' and v_role.role = 'witch')
  );
  if v_phase = 'HUNTER_SHOT' and v_role.role = 'hunter'
     and v_player.id::text = any (
       select jsonb_array_elements_text(coalesce(v_ctx->'hunterQueue', '[]'::jsonb))
     ) then
    v_active := true;
  end if;

  if v_phase = 'NIGHT_WEREWOLVES' and v_role.role = 'werewolf' and v_player.is_alive then
    select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by p.seat), '[]'::jsonb)
    into v_pack
    from public.players p
    join public.player_roles r on r.player_id = p.id
    where p.game_id = p_game and p.id <> v_player.id and r.role = 'werewolf' and p.is_alive;
  end if;
  if v_phase = 'NIGHT_WITCH' and v_role.role = 'witch' and v_player.is_alive then
    select case when p.id is null then null else jsonb_build_object('id', p.id, 'name', p.name) end
    into v_witch_victim
    from (values (nullif(v_ctx->>'wolfVictimId', '')::uuid)) victim(id)
    left join public.players p on p.id = victim.id and p.game_id = p_game;
  end if;

  select count(*) into v_alive from public.players p where p.game_id = p_game and p.is_alive;
  select count(distinct a.actor_id) into v_voted
  from public.actions a
  join public.players p on p.id = a.actor_id and p.game_id = a.game_id
  where a.game_id = p_game and a.round = v_game.round and a.step = 'VOTE'
    and a.kind = 'day_vote' and a.status in ('pending', 'validated') and p.is_alive;

  return jsonb_build_object(
    'player', jsonb_build_object(
      'id', v_player.id, 'name', v_player.name, 'seat', v_player.seat,
      'isAlive', v_player.is_alive,
      'role', case when v_phase = 'ROLE_DISTRIBUTION' then null else v_role.role end,
      'markers', coalesce(v_role.markers, '{}'),
      'loverPartnerId', v_role.lover_partner_id,
      'loverPartnerName', case when v_role.lover_partner_id is null then null else app.player_name(v_role.lover_partner_id) end,
      'state', coalesce(v_role.state, '{}'::jsonb)
    ),
    'turn', jsonb_build_object(
      'phase', coalesce(v_phase, 'ROLE_REVEAL'), 'isActive', v_active,
      'wolfMates', v_pack, 'witchVictim', v_witch_victim
    ),
    'vote', jsonb_build_object('recorded', v_voted, 'eligible', v_alive)
  );
end $$;

-- Remplace le lancement : rôles disponibles au MJ uniquement.
create or replace function public.start_game(p_game uuid, p_role_counts jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_game public.games;
  v_player_ids uuid[];
  v_roles public.role_type[];
  v_count int;
  v_total int := 0;
  v_role text;
begin
  select g.* into v_game
  from public.games g
  where g.id = p_game
  for update;

  if not found or v_game.host_id is distinct from auth.uid() then
    raise exception 'not_host' using errcode = '42501';
  end if;
  if v_game.status <> 'lobby' then
    raise exception 'game_already_started' using errcode = 'P0001';
  end if;

  select array_agg(p.id order by random()) into v_player_ids
  from public.players p
  where p.game_id = p_game;

  if coalesce(cardinality(v_player_ids), 0) < 4 then
    raise exception 'not_enough_players' using errcode = 'P0001';
  end if;
  if cardinality(v_player_ids) > 20 then
    raise exception 'game_full' using errcode = 'P0001';
  end if;

  foreach v_role in array array['werewolf','seer','witch','hunter','cupid'] loop
    v_count := greatest(0, coalesce((p_role_counts ->> v_role)::int, 0));
    if v_role = 'werewolf' and v_count not between 1 and 5 then
      raise exception 'invalid_role_counts' using errcode = 'P0001';
    end if;
    if v_role <> 'werewolf' and v_count not between 0 and 1 then
      raise exception 'invalid_role_counts' using errcode = 'P0001';
    end if;
    v_total := v_total + v_count;
    v_roles := v_roles || array_fill(v_role::public.role_type, array[v_count]);
  end loop;

  if v_total > cardinality(v_player_ids) then
    raise exception 'invalid_role_counts' using errcode = 'P0001';
  end if;
  v_roles := v_roles || array_fill(
    'villager'::public.role_type,
    array[cardinality(v_player_ids) - v_total]
  );

  insert into public.player_roles (player_id, game_id, role)
  select player_id, p_game, role
  from unnest(v_player_ids, v_roles) as shuffled(player_id, role);

  update public.game_secrets
  set engine_phase = 'ROLE_DISTRIBUTION',
      context = jsonb_build_object(
        'round', 0,
        'cycle', 'after_night',
        'wolfVictimId', null,
        'witchHealed', false,
        'witchPoisonTargetId', null,
        'pendingDeaths', '[]'::jsonb,
        'hunterQueue', '[]'::jsonb,
        'voteTally', '{}'::jsonb,
        'voteLeaders', '[]'::jsonb,
        'decoyStep', false,
        'winner', null
      )
  where game_id = p_game;

  update public.games
  set status = 'running',
      phase = 'lobby',
      round = 0,
      winner = null,
      settings = settings || jsonb_build_object('role_counts', p_role_counts)
  where id = p_game;
end $$;

-- Modification d'une carte avant révélation, strictement MJ.
create function public.gm_set_player_role(p_game uuid, p_player uuid, p_role public.role_type)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_counts jsonb;
begin
  perform app.assert_host(p_game);
  if not exists (
    select 1 from public.game_secrets s
    where s.game_id = p_game and s.engine_phase = 'ROLE_DISTRIBUTION'
  ) then
    raise exception 'roles_locked' using errcode = 'P0001';
  end if;

  update public.player_roles
  set role = p_role,
      state = '{}'::jsonb,
      markers = '{}',
      lover_partner_id = null
  where game_id = p_game and player_id = p_player;
  if not found then
    raise exception 'player_not_found' using errcode = 'P0001';
  end if;

  select jsonb_object_agg(role, count)
  into v_counts
  from (
    select r.role, count(*)::int count
    from public.player_roles r
    where r.game_id = p_game
    group by r.role
  ) role_counts;

  update public.games
  set settings = settings || jsonb_build_object('role_counts', v_counts)
  where id = p_game;
end $$;

-- Envoie toutes les cartes une seule fois, après contrôle de la composition.
create function public.gm_reveal_roles(p_game uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.assert_host(p_game);
  if not exists (
    select 1 from public.game_secrets s
    where s.game_id = p_game and s.engine_phase = 'ROLE_DISTRIBUTION'
  ) then
    raise exception 'roles_locked' using errcode = 'P0001';
  end if;
  if (
    select count(*) from public.player_roles r
    where r.game_id = p_game and r.role = 'werewolf'
  ) not between 1 and 5 then
    raise exception 'invalid_role_counts' using errcode = 'P0001';
  end if;
  if exists (
    select 1
    from (values ('seer'::public.role_type), ('witch'), ('hunter'), ('cupid')) special(role)
    group by role
    having (
      select count(*) from public.player_roles r where r.game_id = p_game and r.role = special.role
    ) > 1
  ) then
    raise exception 'invalid_role_counts' using errcode = 'P0001';
  end if;

  insert into public.player_events (game_id, player_id, kind, payload)
  select r.game_id, r.player_id, 'role_card', jsonb_build_object('role', r.role)
  from public.player_roles r
  where r.game_id = p_game;

  update public.game_secrets
  set engine_phase = 'ROLE_REVEAL'
  where game_id = p_game;
  update public.games
  set phase = 'role_reveal'
  where id = p_game;
  insert into public.game_logs (game_id, round, step, visibility, kind)
  values (p_game, 0, 'ROLE_REVEAL', 'mj', 'roles_revealed');
end $$;

-- Conserve le code, les joueurs et leurs sessions ; remet l'ensemble du jeu au lobby.
create function public.gm_replay_game(p_game uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.assert_host(p_game);
  if not exists (
    select 1 from public.games g
    where g.id = p_game and g.status in ('finished','aborted')
  ) then
    raise exception 'game_not_finished' using errcode = 'P0001';
  end if;

  delete from public.actions where game_id = p_game;
  delete from public.player_events where game_id = p_game;
  delete from public.player_roles where game_id = p_game;

  update public.players
  set is_alive = true,
      revealed_role = null,
      is_connected = false
  where game_id = p_game;

  update public.game_secrets
  set engine_phase = 'LOBBY',
      context = jsonb_build_object(
        'round', 0, 'cycle', 'after_night', 'wolfVictimId', null,
        'witchHealed', false, 'witchPoisonTargetId', null,
        'pendingDeaths', '[]'::jsonb, 'hunterQueue', '[]'::jsonb,
        'voteTally', '{}'::jsonb, 'voteLeaders', '[]'::jsonb,
        'decoyStep', false, 'winner', null
      )
  where game_id = p_game;

  update public.games
  set status = 'lobby',
      phase = 'lobby',
      round = 0,
      winner = null
  where id = p_game;

  insert into public.game_logs (game_id, round, step, visibility, kind)
  values (p_game, 0, 'LOBBY', 'mj', 'new_match');
end $$;

revoke execute on function
  public.start_game(uuid, jsonb),
  public.gm_set_player_role(uuid, uuid, public.role_type),
  public.gm_reveal_roles(uuid),
  public.gm_replay_game(uuid)
from public, anon;
grant execute on function
  public.start_game(uuid, jsonb),
  public.gm_set_player_role(uuid, uuid, public.role_type),
  public.gm_reveal_roles(uuid),
  public.gm_replay_game(uuid)
to authenticated;
