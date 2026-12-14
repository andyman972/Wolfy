-- =====================================================================
-- Wolfy — 0005 : commandes MJ atomiques (phases, actions, états joueurs)
-- =====================================================================

-- Les transitions touchent games, game_secrets, players, roles, actions et
-- player_events dans la même transaction. Aucune écriture multi-table partielle
-- ne dépend donc du réseau du téléphone du MJ.

create function app.assert_host(p_game uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.games g
    where g.id = p_game and g.host_id = auth.uid()
  ) then
    raise exception 'not_host' using errcode = '42501';
  end if;
end $$;

create function app.player_name(p_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select p.name from public.players p where p.id = p_id;
$$;

create function app.push_event(
  p_game uuid,
  p_player uuid,
  p_kind public.event_kind,
  p_payload jsonb default '{}'::jsonb
) returns void
language sql security definer set search_path = '' as $$
  insert into public.player_events (game_id, player_id, kind, payload)
  values (p_game, p_player, p_kind, p_payload);
$$;

create function public.gm_validate_action(p_action uuid, p_accepted boolean)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_action public.actions;
begin
  select * into v_action from public.actions where id = p_action for update;
  if not found then
    raise exception 'action_not_found' using errcode = 'P0001';
  end if;
  perform app.assert_host(v_action.game_id);
  if v_action.status not in ('pending', 'validated', 'rejected') then
    raise exception 'action_locked' using errcode = 'P0001';
  end if;

  update public.actions
  set status = case when p_accepted then 'validated'::public.action_status else 'rejected'::public.action_status end,
      resolved_at = now()
  where id = p_action;
end $$;

create function public.gm_manual_action(
  p_game uuid,
  p_actor uuid,
  p_kind public.action_kind,
  p_targets uuid[] default '{}'
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_game public.games;
  v_phase public.engine_phase;
  v_id uuid;
begin
  perform app.assert_host(p_game);
  select g.* into v_game from public.games g where g.id = p_game for update;
  select s.engine_phase into v_phase from public.game_secrets s where s.game_id = p_game;

  if v_game.status <> 'running' then
    raise exception 'game_not_running' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.players p where p.id = p_actor and p.game_id = p_game) then
    raise exception 'invalid_targets' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from unnest(coalesce(p_targets, '{}')) target_id
    where not exists (
      select 1 from public.players p
      where p.id = target_id and p.game_id = p_game
    )
  ) then
    raise exception 'invalid_targets' using errcode = 'P0001';
  end if;

  insert into public.actions as a (game_id, round, step, actor_id, kind, target_ids, payload, status, resolved_at)
  values (p_game, v_game.round, v_phase, p_actor, p_kind, coalesce(p_targets, '{}'),
          '{"manual":true}'::jsonb, 'validated', now())
  on conflict (game_id, round, kind, actor_id) do update
  set target_ids = excluded.target_ids,
      payload = excluded.payload,
      status = 'validated',
      resolved_at = now(),
      created_at = now()
  where a.status in ('pending', 'validated', 'rejected')
  returning id into v_id;

  if v_id is null then
    raise exception 'action_locked' using errcode = 'P0001';
  end if;
  return v_id;
end $$;

create function public.gm_set_player_alive(p_game uuid, p_player uuid, p_alive boolean)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.role_type;
  v_ctx jsonb;
begin
  perform app.assert_host(p_game);

  select r.role into v_role
  from public.player_roles r
  where r.game_id = p_game and r.player_id = p_player;

  update public.players
  set is_alive = p_alive,
      revealed_role = case when p_alive then null else v_role end
  where game_id = p_game and id = p_player;

  if not found then
    raise exception 'player_not_found' using errcode = 'P0001';
  end if;

  if not p_alive then
    perform app.push_event(
      p_game, p_player, 'death_card',
      jsonb_build_object('manual', true, 'revealedRole', v_role)
    );
  end if;

  insert into public.game_logs (game_id, round, step, visibility, kind, actor_id, payload)
  select p_game, g.round, s.engine_phase, 'public', case when p_alive then 'player_revived' else 'player_killed' end,
         p_player, jsonb_build_object('name', app.player_name(p_player), 'manual', true)
  from public.games g
  join public.game_secrets s on s.game_id = g.id
  where g.id = p_game;

  -- Une modification manuelle recalcule immédiatement la victoire.
  select s.context into v_ctx from public.game_secrets s where s.game_id = p_game;
  perform public.gm_check_victory(p_game, v_ctx);
end $$;

create function public.gm_set_lovers(p_game uuid, p_first uuid, p_second uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.assert_host(p_game);
  if p_first = p_second then
    raise exception 'invalid_targets' using errcode = 'P0001';
  end if;
  if (
    select count(*)
    from public.players p
    where p.game_id = p_game and p.id in (p_first, p_second)
  ) <> 2 then
    raise exception 'invalid_targets' using errcode = 'P0001';
  end if;

  -- Un seul couple est actif en v1.
  update public.player_roles
  set lover_partner_id = null,
      markers = array_remove(markers, 'lover'::public.marker_type)
  where game_id = p_game;

  update public.player_roles
  set lover_partner_id = case when player_id = p_first then p_second else p_first end,
      markers = array_append(array_remove(markers, 'lover'::public.marker_type), 'lover'::public.marker_type)
  where game_id = p_game and player_id in (p_first, p_second);

  perform app.push_event(
    p_game, p_first, 'lover_notice',
    jsonb_build_object('partnerId', p_second, 'partnerName', app.player_name(p_second))
  );
  perform app.push_event(
    p_game, p_second, 'lover_notice',
    jsonb_build_object('partnerId', p_first, 'partnerName', app.player_name(p_first))
  );
  insert into public.game_logs (game_id, round, visibility, kind, payload)
  select p_game, g.round, 'mj', 'lovers_linked',
         jsonb_build_object('players', jsonb_build_array(p_first, p_second))
  from public.games g where g.id = p_game;
end $$;

create function public.gm_clear_lovers(p_game uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.assert_host(p_game);
  update public.player_roles
  set lover_partner_id = null,
      markers = array_remove(markers, 'lover'::public.marker_type)
  where game_id = p_game;
end $$;

-- Calcule la victoire sans transitionner. L'appelant peut passer le contexte
-- courant ; une valeur actualisée est relue après les kill/resurrection.
create function public.gm_check_victory(p_game uuid, p_context jsonb)
returns public.team_type
language plpgsql security definer set search_path = '' as $$
declare
  v_alive int;
  v_wolves int;
  v_lovers boolean;
  v_winner public.team_type;
begin
  perform app.assert_host(p_game);
  select
    count(*),
    count(*) filter (where r.role = 'werewolf')
  into v_alive, v_wolves
  from public.players p
  join public.player_roles r on r.player_id = p.id
  where p.game_id = p_game and p.is_alive;

  select exists (
    select 1
    from public.players p1
    join public.player_roles r1 on r1.player_id = p1.id
    join public.players p2 on p2.id = r1.lover_partner_id and p2.game_id = p1.game_id
    join public.player_roles r2 on r2.player_id = p2.id
    where p1.game_id = p_game
      and p1.is_alive and p2.is_alive
      and v_alive = 2
      and (r1.role = 'werewolf') <> (r2.role = 'werewolf')
  ) into v_lovers;

  if v_lovers then v_winner := 'lovers';
  elsif v_wolves = 0 then v_winner := 'village';
  elsif v_wolves >= v_alive - v_wolves then v_winner := 'werewolves';
  end if;

  if v_winner is not null then
    update public.game_secrets
    set engine_phase = 'GAME_OVER',
        context = coalesce(p_context, '{}'::jsonb) || jsonb_build_object('winner', v_winner)
    where game_id = p_game;
    update public.games
    set status = 'finished', phase = 'game_over', winner = v_winner
    where id = p_game;
    insert into public.game_logs (game_id, round, step, visibility, kind, payload)
    select p_game, g.round, 'GAME_OVER', 'public', 'game_over', jsonb_build_object('winner', v_winner)
    from public.games g where g.id = p_game;
  end if;
  return v_winner;
end $$;

-- Avance d'une phase dans l'ordre du moteur. p_force autorise une action non
-- reçue ; p_target permet au MJ de trancher une égalité du vote.
create function public.gm_advance_phase(
  p_game uuid,
  p_force boolean default false,
  p_target uuid default null
) returns public.engine_phase
language plpgsql security definer set search_path = '' as $$
declare
  v_game public.games;
  v_secret public.game_secrets;
  v_ctx jsonb;
  v_phase public.engine_phase;
  v_next public.engine_phase;
  v_public public.public_phase;
  v_action record;
  v_vote record;
  v_winner public.team_type;
  v_deaths uuid[] := '{}';
  v_target uuid;
  v_hunters uuid[] := '{}';
  v_has_heal boolean := false;
  v_has_kill boolean := false;
  v_role public.role_type;
begin
  perform app.assert_host(p_game);
  select g.* into v_game from public.games g where g.id = p_game for update;
  select s.* into v_secret from public.game_secrets s where s.game_id = p_game for update;
  if not found then raise exception 'game_not_found' using errcode = 'P0001'; end if;
  if v_game.status not in ('lobby','running') then return v_secret.engine_phase; end if;

  v_ctx := coalesce(v_secret.context, '{}'::jsonb);
  v_phase := v_secret.engine_phase;
  v_public := v_game.phase;
  v_next := v_phase;

  if v_phase in ('NIGHT_CUPID','NIGHT_SEER','NIGHT_WEREWOLVES','NIGHT_WITCH') then
    perform app.push_event(p_game, r.player_id, 'sleep', jsonb_build_object('from', v_phase))
    from public.player_roles r
    where r.game_id = p_game
      and r.role = case v_phase
        when 'NIGHT_CUPID' then 'cupid'::public.role_type
        when 'NIGHT_SEER' then 'seer'::public.role_type
        when 'NIGHT_WEREWOLVES' then 'werewolf'::public.role_type
        when 'NIGHT_WITCH' then 'witch'::public.role_type
      end
      and exists (select 1 from public.players p where p.id = r.player_id and p.is_alive);
  end if;

  case v_phase
    when 'ROLE_REVEAL' then
      v_next := 'NIGHT_FALL';
      update public.player_roles
      set markers = array_remove(
        array_remove(
          array_remove(markers, 'targeted'::public.marker_type),
          'protected'::public.marker_type
        ),
        'poisoned'::public.marker_type
      )
      where game_id = p_game;
      v_ctx := v_ctx || jsonb_build_object(
        'round', v_game.round + 1,
        'cycle', 'after_night',
        'wolfVictimId', null,
        'witchHealed', false,
        'witchPoisonTargetId', null,
        'pendingDeaths', '[]'::jsonb
      );
      v_public := 'night';

    when 'NIGHT_FALL' then
      if (v_game.round <= 1 or coalesce((v_ctx->>'round')::int, 1) <= 1)
         and exists (select 1 from public.player_roles r where r.game_id = p_game and r.role = 'cupid') then
        v_next := 'NIGHT_CUPID';
      elsif exists (select 1 from public.player_roles r where r.game_id = p_game and r.role = 'seer') then
        v_next := 'NIGHT_SEER';
      elsif exists (select 1 from public.player_roles r where r.game_id = p_game and r.role = 'werewolf') then
        v_next := 'NIGHT_WEREWOLVES';
      else
        v_next := 'DAWN_RESOLUTION';
      end if;
      v_public := 'night';

    when 'NIGHT_CUPID' then
      select * into v_action from public.actions
      where game_id = p_game and round = v_game.round and kind = 'cupid_link'
        and status = 'validated'
      order by created_at desc limit 1;
      if found then
        if cardinality(v_action.target_ids) = 2 then
          perform public.gm_set_lovers(p_game, v_action.target_ids[1], v_action.target_ids[2]);
        end if;
      elsif not p_force then
        raise exception 'action_required' using errcode = 'P0001';
      end if;
      if exists (select 1 from public.player_roles r where r.game_id = p_game and r.role = 'seer') then
        v_next := 'NIGHT_SEER';
      else
        v_next := 'NIGHT_WEREWOLVES';
      end if;

    when 'NIGHT_SEER' then
      select * into v_action from public.actions
      where game_id = p_game and round = v_game.round and kind = 'seer_probe'
        and status = 'validated'
      order by created_at desc limit 1;
      if found and cardinality(v_action.target_ids) = 1 then
        select r.role into v_role from public.player_roles r where r.game_id = p_game and r.player_id = v_action.target_ids[1];
        perform app.push_event(
          p_game, v_action.actor_id, 'seer_result',
          jsonb_build_object('targetId', v_action.target_ids[1], 'targetName', app.player_name(v_action.target_ids[1]), 'role', v_role)
        );
      elsif not p_force then
        raise exception 'action_required' using errcode = 'P0001';
      end if;
      v_next := 'NIGHT_WEREWOLVES';

    when 'NIGHT_WEREWOLVES' then
      select a.target_ids[1] as target_id, count(*) votes
      into v_vote
      from public.actions a
      where a.game_id = p_game and a.round = v_game.round
        and a.kind = 'wolf_vote' and a.status = 'validated'
        and cardinality(a.target_ids) = 1
      group by a.target_ids[1]
      order by count(*) desc, a.target_ids[1]
      limit 1;
      if not found and not p_force then
        raise exception 'action_required' using errcode = 'P0001';
      end if;
      v_ctx := v_ctx || jsonb_build_object('wolfVictimId', coalesce(v_vote.target_id, p_target));
      if coalesce(v_vote.target_id, p_target) is not null then
        update public.player_roles
        set markers = array_append(array_remove(markers, 'targeted'::public.marker_type), 'targeted'::public.marker_type)
        where game_id = p_game and player_id = coalesce(v_vote.target_id, p_target);
      end if;
      if exists (select 1 from public.player_roles r where r.game_id = p_game and r.role = 'witch') then
        v_next := 'NIGHT_WITCH';
      else
        v_next := 'DAWN_RESOLUTION';
      end if;

    when 'NIGHT_WITCH' then
      select exists (
        select 1 from public.actions
        where game_id = p_game and round = v_game.round and kind = 'witch_heal' and status = 'validated'
      ) into v_has_heal;
      select * into v_action from public.actions
      where game_id = p_game and round = v_game.round and kind = 'witch_kill' and status = 'validated'
      order by created_at desc limit 1;
      v_has_kill := found;
      if v_has_kill and cardinality(v_action.target_ids) = 1 then
        v_ctx := v_ctx || jsonb_build_object('witchPoisonTargetId', v_action.target_ids[1]);
      end if;
      if v_has_heal then
        update public.player_roles r
        set state = coalesce(r.state, '{}'::jsonb) || jsonb_build_object('life_potion_used', true)
        where r.game_id = p_game and r.role = 'witch';
        update public.player_roles
        set markers = array_append(array_remove(markers, 'protected'::public.marker_type), 'protected'::public.marker_type)
        where game_id = p_game and player_id = nullif(v_ctx->>'wolfVictimId', '')::uuid;
      end if;
      if v_has_kill then
        update public.player_roles r
        set state = coalesce(r.state, '{}'::jsonb) || jsonb_build_object('death_potion_used', true)
        where r.game_id = p_game and r.role = 'witch';
        update public.player_roles
        set markers = array_append(array_remove(markers, 'poisoned'::public.marker_type), 'poisoned'::public.marker_type)
        where game_id = p_game and player_id = nullif(v_ctx->>'witchPoisonTargetId', '')::uuid;
      end if;
      if not p_force and not v_has_heal and not v_has_kill and not exists (
        select 1 from public.actions
        where game_id = p_game and round = v_game.round and kind = 'witch_pass' and status = 'validated'
      ) then
        raise exception 'action_required' using errcode = 'P0001';
      end if;
      v_ctx := v_ctx || jsonb_build_object('witchHealed', v_has_heal);
      v_next := 'DAWN_RESOLUTION';

    when 'DAWN_RESOLUTION' then
      v_target := nullif(v_ctx->>'wolfVictimId', '')::uuid;
      if v_target is not null and not coalesce((v_ctx->>'witchHealed')::boolean, false) then
        v_deaths := array_append(v_deaths, v_target);
      end if;
      v_target := nullif(v_ctx->>'witchPoisonTargetId', '')::uuid;
      if v_target is not null then v_deaths := array_append(v_deaths, v_target); end if;

      -- Cascade des amoureux + chasseurs.
      select array_cat(v_deaths, coalesce(array_agg(distinct r.lover_partner_id), '{}'))
      into v_deaths
      from public.player_roles r
      where r.game_id = p_game and r.player_id = any(v_deaths) and r.lover_partner_id is not null;

      update public.players p
      set is_alive = false, revealed_role = r.role
      from public.player_roles r
      where p.id = r.player_id and p.game_id = p_game and p.id = any(v_deaths);

      select coalesce(array_agg(r.player_id), '{}')
      into v_hunters
      from public.player_roles r
      where r.game_id = p_game and r.player_id = any(v_deaths) and r.role = 'hunter';
      v_ctx := v_ctx || jsonb_build_object('pendingDeaths', to_jsonb(v_deaths), 'hunterQueue', to_jsonb(v_hunters), 'cycle', 'after_night');

      for v_target in select unnest(v_deaths) loop
        perform app.push_event(p_game, v_target, 'death_card', jsonb_build_object('manual', false));
      end loop;
      v_next := 'DEATH_REVEAL';
      v_public := 'dawn';

    when 'DEATH_REVEAL' then
      if jsonb_array_length(coalesce(v_ctx->'hunterQueue', '[]')) > 0 then
        v_next := 'HUNTER_SHOT';
        v_public := 'hunter_shot';
        perform app.push_event(
          p_game, (v_ctx->'hunterQueue'->>0)::uuid, 'hunter_prompt', '{}'::jsonb
        );
      else
        v_winner := public.gm_check_victory(p_game, v_ctx);
        if v_winner is not null then return 'GAME_OVER'::public.engine_phase; end if;
        if coalesce(v_ctx->>'cycle', 'after_night') = 'after_night' then
          v_next := 'DAY_DEBATE';
          v_public := 'day';
        else
          v_next := 'NIGHT_FALL';
          v_public := 'night';
          update public.player_roles
          set markers = array_remove(
            array_remove(
              array_remove(markers, 'targeted'::public.marker_type),
              'protected'::public.marker_type
            ),
            'poisoned'::public.marker_type
          )
          where game_id = p_game;
          v_ctx := v_ctx || jsonb_build_object(
            'round', coalesce((v_ctx->>'round')::int, v_game.round) + 1,
            'wolfVictimId', null,
            'witchHealed', false,
            'witchPoisonTargetId', null
          );
        end if;
      end if;

    when 'HUNTER_SHOT' then
      select * into v_action from public.actions
      where game_id = p_game and round = v_game.round and kind = 'hunter_shoot'
        and status = 'validated' and actor_id = (v_ctx->'hunterQueue'->>0)::uuid
      order by created_at desc limit 1;
      if (not found or cardinality(v_action.target_ids) <> 1) and not p_force then
        raise exception 'action_required' using errcode = 'P0001';
      end if;
      v_target := coalesce(v_action.target_ids[1], p_target);
      if v_target is not null then
        update public.players p set is_alive = false, revealed_role = r.role
        from public.player_roles r where p.id = r.player_id and p.id = v_target and p.game_id = p_game;
        perform app.push_event(p_game, v_target, 'death_card', jsonb_build_object('cause', 'hunter'));
        v_ctx := v_ctx || jsonb_build_object('pendingDeaths', jsonb_build_array(v_target));
      end if;
      v_ctx := v_ctx || jsonb_build_object('hunterQueue', coalesce(v_ctx->'hunterQueue', '[]') - 0);
      v_next := 'DEATH_REVEAL';
      v_public := 'dawn';

    when 'DAY_DEBATE' then
      v_next := 'VOTE';
      v_public := 'vote';

    when 'VOTE' then
      v_next := 'VOTE_RESOLUTION';
      v_public := 'vote';

    when 'VOTE_RESOLUTION' then
      select a.target_ids[1] as target_id, count(*) votes
      into v_vote
      from public.actions a
      where a.game_id = p_game and a.round = v_game.round
        and a.kind = 'day_vote' and cardinality(a.target_ids) = 1
        and a.status in ('pending','validated')
      group by a.target_ids[1]
      order by count(*) desc
      limit 1;
      if p_target is not null then
        v_target := p_target;
      else
        v_target := v_vote.target_id;
      end if;
      if v_target is not null then
        update public.players p set is_alive = false, revealed_role = r.role
        from public.player_roles r
        where p.id = r.player_id and p.id = v_target and p.game_id = p_game;
        select coalesce(array_agg(r.lover_partner_id), '{}') into v_deaths
        from public.player_roles r
        where r.game_id = p_game and r.player_id = v_target and r.lover_partner_id is not null;
        update public.players p set is_alive = false, revealed_role = r.role
        from public.player_roles r
        where p.id = r.player_id and p.id = any(v_deaths) and p.game_id = p_game;
        v_deaths := array_prepend(v_target, coalesce(v_deaths, '{}'));
        select coalesce(array_agg(r.player_id), '{}') into v_hunters
        from public.player_roles r where r.game_id = p_game and r.player_id = any(v_deaths) and r.role = 'hunter';
        v_ctx := v_ctx || jsonb_build_object('pendingDeaths', to_jsonb(v_deaths), 'hunterQueue', to_jsonb(v_hunters), 'cycle', 'after_vote');
        for v_target in select unnest(v_deaths) loop
          perform app.push_event(p_game, v_target, 'death_card', jsonb_build_object('cause', 'vote'));
        end loop;
        v_next := 'DEATH_REVEAL';
        v_public := 'dawn';
      else
        v_ctx := v_ctx || jsonb_build_object('cycle', 'after_vote', 'hunterQueue', '[]'::jsonb);
        v_next := 'DEATH_REVEAL';
        v_public := 'dawn';
      end if;

    when 'VICTORY_CHECK' then
      v_winner := public.gm_check_victory(p_game, v_ctx);
      if v_winner is not null then return 'GAME_OVER'::public.engine_phase; end if;
      v_next := case when coalesce(v_ctx->>'cycle', 'after_night') = 'after_night' then 'DAY_DEBATE' else 'NIGHT_FALL' end;
      v_public := case when v_next = 'DAY_DEBATE' then 'day' else 'night' end;

    else
      return v_phase;
  end case;

  update public.game_secrets
  set engine_phase = v_next,
      context = v_ctx
  where game_id = p_game;

  update public.games
  set phase = v_public,
      round = coalesce((v_ctx->>'round')::int, v_game.round)
  where id = p_game;

  insert into public.game_logs (game_id, round, step, visibility, kind, payload)
  values (p_game, coalesce((v_ctx->>'round')::int, v_game.round), v_phase, 'mj', 'phase_advanced',
          jsonb_build_object('from', v_phase, 'to', v_next, 'forced', p_force));

  -- Réveils privés : ils n'apparaissent jamais dans games.phase.
  if v_next in ('NIGHT_CUPID','NIGHT_SEER','NIGHT_WEREWOLVES','NIGHT_WITCH') then
    perform app.push_event(p_game, r.player_id, (case when v_next = 'NIGHT_WEREWOLVES' then 'wolf_pack' else 'wake_up' end)::public.event_kind,
      jsonb_build_object('phase', v_next, 'round', v_game.round))
    from public.player_roles r
    where r.game_id = p_game
      and r.role = case v_next
        when 'NIGHT_CUPID' then 'cupid'::public.role_type
        when 'NIGHT_SEER' then 'seer'::public.role_type
        when 'NIGHT_WEREWOLVES' then 'werewolf'::public.role_type
        when 'NIGHT_WITCH' then 'witch'::public.role_type
      end
      and exists (select 1 from public.players p where p.id = r.player_id and p.is_alive);

    if v_next = 'NIGHT_WITCH' then
      perform app.push_event(
        p_game, r.player_id, 'witch_prompt',
        jsonb_build_object('victimId', v_ctx->>'wolfVictimId', 'canHeal', not coalesce((r.state->>'life_potion_used')::boolean, false),
          'canKill', not coalesce((r.state->>'death_potion_used')::boolean, false))
      )
      from public.player_roles r
      where r.game_id = p_game and r.role = 'witch' and exists (
        select 1 from public.players p where p.id = r.player_id and p.is_alive
      );
    end if;
  end if;

  return v_next;
end $$;

revoke execute on function
  app.assert_host(uuid),
  app.player_name(uuid),
  app.push_event(uuid, uuid, public.event_kind, jsonb),
  public.gm_check_victory(uuid, jsonb),
  public.gm_validate_action(uuid, boolean),
  public.gm_manual_action(uuid, uuid, public.action_kind, uuid[]),
  public.gm_set_player_alive(uuid, uuid, boolean),
  public.gm_set_lovers(uuid, uuid, uuid),
  public.gm_clear_lovers(uuid),
  public.gm_advance_phase(uuid, boolean, uuid)
from public, anon;

grant execute on function
  public.gm_validate_action(uuid, boolean),
  public.gm_manual_action(uuid, uuid, public.action_kind, uuid[]),
  public.gm_set_player_alive(uuid, uuid, boolean),
  public.gm_set_lovers(uuid, uuid, uuid),
  public.gm_clear_lovers(uuid),
  public.gm_advance_phase(uuid, boolean, uuid)
to authenticated;
