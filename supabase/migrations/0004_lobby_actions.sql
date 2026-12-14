-- =====================================================================
-- Wolfy — 0004 : lancement atomique depuis le lobby MJ
-- =====================================================================

create function public.start_game(p_game uuid, p_role_counts jsonb)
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
    if p_role_counts ? v_role then
      v_count := greatest(0, (p_role_counts ->> v_role)::int);
    else
      v_count := 0;
    end if;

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

  insert into public.player_events (game_id, player_id, kind, payload)
  select r.game_id, r.player_id, 'role_card'::public.event_kind,
         jsonb_build_object('role', r.role)
  from public.player_roles r
  where r.game_id = p_game;

  update public.game_secrets
  set engine_phase = 'ROLE_REVEAL',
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
      phase = 'role_reveal',
      settings = settings || jsonb_build_object('role_counts', p_role_counts)
  where id = p_game;
end $$;

revoke execute on function public.start_game(uuid, jsonb) from public, anon;
grant execute on function public.start_game(uuid, jsonb) to authenticated;
