-- =====================================================================
-- Wolfy — 0010 : logique Salvateur, Enfant Sauvage et Corbeau
-- =====================================================================

create or replace function app.my_role(p_game uuid) returns public.role_type
language sql stable security definer set search_path = '' as $$
  select case
    when r.role = 'wild_child' and r.transformed_to_wolf then 'werewolf'::public.role_type
    else r.role
  end
  from public.player_roles r
  join public.players p on p.id = r.player_id
  where p.game_id = p_game and p.user_id = auth.uid();
$$;

create or replace view public.host_players_view with (security_invoker = true) as
  select p.id,p.game_id,p.seat,p.name,p.is_alive,p.is_connected,p.revealed_role,
         r.role,r.markers,r.lover_partner_id,r.state,
         r.role_model_id,r.last_protected_id,r.is_protected,r.has_raven_curse,r.transformed_to_wolf
  from public.players p
  left join public.player_roles r on r.player_id=p.id;

create or replace function public.submit_action(
  p_game uuid,
  p_kind public.action_kind,
  p_targets uuid[] default '{}',
  p_payload jsonb default '{}'::jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_game public.games;
  v_player public.players;
  v_role_record public.player_roles;
  v_phase public.engine_phase;
  v_need_role public.role_type;
  v_need_phase public.engine_phase;
  v_min int;
  v_max int;
  v_n int := coalesce(cardinality(p_targets), 0);
  v_id uuid;
begin
  select * into v_game from public.games where id = p_game and status = 'running';
  if not found then raise exception 'game_not_running' using errcode = 'P0001'; end if;
  select * into v_player from public.players where game_id = p_game and user_id = auth.uid();
  if not found then raise exception 'not_in_game' using errcode = '42501'; end if;
  select * into v_role_record from public.player_roles where player_id = v_player.id;
  select s.engine_phase into v_phase from public.game_secrets s where s.game_id = p_game;

  case p_kind
    when 'cupid_link' then v_need_role:='cupid'; v_need_phase:='NIGHT_CUPID'; v_min:=2; v_max:=2;
    when 'wild_child_model' then v_need_role:='wild_child'; v_need_phase:='NIGHT_WILD_CHILD'; v_min:=1; v_max:=1;
    when 'seer_probe' then v_need_role:='seer'; v_need_phase:='NIGHT_SEER'; v_min:=1; v_max:=1;
    when 'savior_protect' then v_need_role:='savior'; v_need_phase:='NIGHT_SAVIOR'; v_min:=1; v_max:=1;
    when 'wolf_vote' then
      v_need_role:='werewolf'; v_need_phase:='NIGHT_WEREWOLVES'; v_min:=1; v_max:=1;
    when 'witch_heal' then v_need_role:='witch'; v_need_phase:='NIGHT_WITCH'; v_min:=0; v_max:=0;
    when 'witch_kill' then v_need_role:='witch'; v_need_phase:='NIGHT_WITCH'; v_min:=1; v_max:=1;
    when 'witch_pass' then v_need_role:='witch'; v_need_phase:='NIGHT_WITCH'; v_min:=0; v_max:=0;
    when 'raven_curse' then v_need_role:='raven'; v_need_phase:='NIGHT_RAVEN'; v_min:=1; v_max:=1;
    when 'raven_pass' then v_need_role:='raven'; v_need_phase:='NIGHT_RAVEN'; v_min:=0; v_max:=0;
    when 'hunter_shoot' then v_need_role:='hunter'; v_need_phase:='HUNTER_SHOT'; v_min:=1; v_max:=1;
    when 'day_vote' then v_need_role:=null; v_need_phase:='VOTE'; v_min:=0; v_max:=1;
  end case;

  if v_need_role is not null then
    if v_need_role = 'werewolf' then
      if not (v_role_record.role = 'werewolf'
              or (v_role_record.role = 'wild_child' and v_role_record.transformed_to_wolf)) then
        raise exception 'wrong_role' using errcode='42501';
      end if;
    elsif v_role_record.role is distinct from v_need_role then
      raise exception 'wrong_role' using errcode='42501';
    end if;
  end if;
  if v_phase is distinct from v_need_phase then raise exception 'wrong_phase' using errcode='P0001'; end if;
  if not v_player.is_alive and p_kind <> 'hunter_shoot' then raise exception 'player_dead' using errcode='P0001'; end if;
  if v_n < v_min or v_n > v_max
     or (select count(distinct x) from unnest(p_targets) x) <> v_n then
    raise exception 'invalid_targets' using errcode='P0001';
  end if;
  if exists (
    select 1 from unnest(p_targets) target_id
    where not exists (
      select 1 from public.players p where p.id=target_id and p.game_id=p_game and p.is_alive
    )
  ) then raise exception 'invalid_targets' using errcode='P0001'; end if;
  if p_kind in ('seer_probe','hunter_shoot') and v_player.id = any(p_targets) then
    raise exception 'invalid_targets' using errcode='P0001';
  end if;
  if p_kind = 'wild_child_model' and v_player.id = any(p_targets) then
    raise exception 'invalid_targets' using errcode='P0001';
  end if;
  if p_kind = 'savior_protect' and v_role_record.last_protected_id = any(p_targets) then
    raise exception 'same_protection_forbidden' using errcode='P0001';
  end if;
  if p_kind = 'wolf_vote' and exists (
    select 1 from public.player_roles r
    where r.player_id=any(p_targets)
      and (r.role='werewolf' or (r.role='wild_child' and r.transformed_to_wolf))
  ) then raise exception 'invalid_targets' using errcode='P0001'; end if;
  if p_kind='cupid_link' and v_game.round<>1 then raise exception 'wrong_phase' using errcode='P0001'; end if;
  if p_kind='witch_heal' and coalesce((v_role_record.state->>'life_potion_used')::boolean,false) then raise exception 'potion_used' using errcode='P0001'; end if;
  if p_kind='witch_kill' and coalesce((v_role_record.state->>'death_potion_used')::boolean,false) then raise exception 'potion_used' using errcode='P0001'; end if;

  insert into public.actions as a (game_id,round,step,actor_id,kind,target_ids,payload)
  values (p_game,v_game.round,v_phase,v_player.id,p_kind,coalesce(p_targets,'{}'),coalesce(p_payload,'{}'))
  on conflict (game_id,round,kind,actor_id) do update
    set target_ids=excluded.target_ids,payload=excluded.payload,created_at=now()
  where a.status='pending'
  returning a.id into v_id;
  if v_id is null then raise exception 'action_locked' using errcode='P0001'; end if;
  return v_id;
end $$;

-- Start distribuable avec les neuf rôles.
create or replace function public.start_game(p_game uuid,p_role_counts jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_game public.games;
  v_player_ids uuid[];
  v_roles public.role_type[] := '{}';
  v_role text;
  v_count int;
  v_total int:=0;
begin
  select * into v_game from public.games where id=p_game for update;
  if not found or v_game.host_id is distinct from auth.uid() then raise exception 'not_host' using errcode='42501'; end if;
  if v_game.status<>'lobby' then raise exception 'game_already_started' using errcode='P0001'; end if;
  select array_agg(p.id order by random()) into v_player_ids from public.players p where p.game_id=p_game;
  if coalesce(cardinality(v_player_ids),0)<4 or coalesce(cardinality(v_player_ids),0)>20 then raise exception 'invalid_players' using errcode='P0001'; end if;

  foreach v_role in array array['werewolf','seer','witch','hunter','cupid','savior','wild_child','raven'] loop
    v_count:=greatest(0,coalesce((p_role_counts->>v_role)::int,0));
    if v_role='werewolf' and v_count not between 1 and 5 then raise exception 'invalid_role_counts' using errcode='P0001'; end if;
    if v_role<>'werewolf' and v_count not between 0 and 1 then raise exception 'invalid_role_counts' using errcode='P0001'; end if;
    v_total:=v_total+v_count;
    v_roles:=v_roles||array_fill(v_role::public.role_type,array[v_count]);
  end loop;
  if v_total>cardinality(v_player_ids) then raise exception 'invalid_role_counts' using errcode='P0001'; end if;
  v_roles:=v_roles||array_fill('villager'::public.role_type,array[cardinality(v_player_ids)-v_total]);

  insert into public.player_roles(player_id,game_id,role)
  select id,p_game,role from unnest(v_player_ids,v_roles) shuffled(id,role);
  update public.game_secrets set engine_phase='ROLE_DISTRIBUTION',context=jsonb_build_object(
    'round',0,'cycle','after_night','wolfVictimId',null,'witchHealed',false,'witchPoisonTargetId',null,
    'pendingDeaths','[]'::jsonb,'hunterQueue','[]'::jsonb,'voteTally','{}'::jsonb,
    'voteLeaders','[]'::jsonb,'decoyStep',false,'winner',null
  ) where game_id=p_game;
  update public.games set status='running',phase='lobby',round=0,winner=null,
    settings=settings||jsonb_build_object('role_counts',p_role_counts) where id=p_game;
end $$;

create or replace function public.gm_reveal_roles(p_game uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.assert_host(p_game);
  if not exists(select 1 from public.game_secrets where game_id=p_game and engine_phase='ROLE_DISTRIBUTION') then
    raise exception 'roles_locked' using errcode='P0001';
  end if;
  if (select count(*) from public.player_roles where game_id=p_game and role='werewolf') not between 1 and 5
     or exists(
       select 1 from public.player_roles
       where game_id=p_game and role in ('seer','witch','hunter','cupid','savior','wild_child','raven')
       group by role having count(*)>1
     ) then
    raise exception 'invalid_role_counts' using errcode='P0001';
  end if;
  insert into public.player_events(game_id,player_id,kind,payload)
  select p_game,player_id,'role_card',jsonb_build_object('role',role)
  from public.player_roles where game_id=p_game;
  update public.game_secrets set engine_phase='ROLE_REVEAL' where game_id=p_game;
  update public.games set phase='role_reveal' where id=p_game;
end $$;

create or replace function public.gm_check_victory(p_game uuid,p_context jsonb)
returns public.team_type
language plpgsql security definer set search_path = '' as $$
declare v_alive int; v_wolves int; v_lovers boolean; v_winner public.team_type;
begin
  perform app.assert_host(p_game);
  select count(*),count(*) filter(where r.role='werewolf' or (r.role='wild_child' and r.transformed_to_wolf))
  into v_alive,v_wolves
  from public.players p join public.player_roles r on r.player_id=p.id
  where p.game_id=p_game and p.is_alive;
  select exists(
    select 1 from public.player_roles r1
    join public.players p1 on p1.id=r1.player_id
    join public.players p2 on p2.id=r1.lover_partner_id
    join public.player_roles r2 on r2.player_id=p2.id
    where r1.game_id=p_game and p1.is_alive and p2.is_alive and v_alive=2
      and (r1.role='werewolf' or (r1.role='wild_child' and r1.transformed_to_wolf))
          <> (r2.role='werewolf' or (r2.role='wild_child' and r2.transformed_to_wolf))
  ) into v_lovers;
  if v_lovers then v_winner:='lovers'; elsif v_wolves=0 then v_winner:='village';
  elsif v_wolves>=v_alive-v_wolves then v_winner:='werewolves'; end if;
  if v_winner is not null then
    update public.game_secrets set engine_phase='GAME_OVER',
      context=coalesce(p_context,'{}'::jsonb)||jsonb_build_object('winner',v_winner) where game_id=p_game;
    update public.games set status='finished',phase='game_over',winner=v_winner where id=p_game;
    insert into public.game_logs(game_id,round,step,visibility,kind,payload)
    select p_game,g.round,'GAME_OVER','public','game_over',jsonb_build_object('winner',v_winner)
    from public.games g where g.id=p_game;
  end if;
  return v_winner;
end $$;

-- Wrapper autour de la transition historique. Les nouvelles phases sont
-- résolues ici ; les écrans inchangés restent confiés au moteur v1.
create function public.gm_advance_phase(p_game uuid,p_force boolean default false,p_target uuid default null)
returns public.engine_phase
language plpgsql security definer set search_path = '' as $$
declare
  v_game public.games;
  v_phase public.engine_phase;
  v_next public.engine_phase;
  v_ctx jsonb;
  v_action record;
  v_target uuid;
  v_vote record;
begin
  perform app.assert_host(p_game);
  select * into v_game from public.games where id=p_game for update;
  select s.engine_phase,s.context into v_phase,v_ctx from public.game_secrets s where s.game_id=p_game for update;

  if v_phase in ('NIGHT_WILD_CHILD','NIGHT_SAVIOR','NIGHT_RAVEN') then
    if v_phase='NIGHT_WILD_CHILD' then
      select * into v_action from public.actions
      where game_id=p_game and round=v_game.round and kind='wild_child_model' and status='validated';
      if not found and not p_force then raise exception 'action_required' using errcode='P0001'; end if;
      if found then
        update public.player_roles set role_model_id=v_action.target_ids[1]
        where game_id=p_game and player_id=v_action.actor_id;
      end if;
      v_next:=case
        when exists(select 1 from public.player_roles where game_id=p_game and role='seer') then 'NIGHT_SEER'
        when exists(select 1 from public.player_roles where game_id=p_game and role='savior') then 'NIGHT_SAVIOR'
        else 'NIGHT_WEREWOLVES' end;
    elsif v_phase='NIGHT_SAVIOR' then
      select * into v_action from public.actions
      where game_id=p_game and round=v_game.round and kind='savior_protect' and status='validated';
      if not found and not p_force then raise exception 'action_required' using errcode='P0001'; end if;
      if found then
        update public.player_roles set is_protected=true,markers=array_append(array_remove(markers,'protected'::public.marker_type),'protected'::public.marker_type)
        where game_id=p_game and player_id=v_action.target_ids[1];
        update public.player_roles set last_protected_id=v_action.target_ids[1]
        where game_id=p_game and player_id=v_action.actor_id;
      end if;
      v_next:='NIGHT_WEREWOLVES';
    else
      select * into v_action from public.actions
      where game_id=p_game and round=v_game.round and kind='raven_curse' and status='validated';
      if not found and not p_force and not exists(
        select 1 from public.actions where game_id=p_game and round=v_game.round and kind='raven_pass' and status='validated'
      ) then raise exception 'action_required' using errcode='P0001'; end if;
      if found then
        update public.player_roles set has_raven_curse=true,markers=array_append(array_remove(markers,'raven'::public.marker_type),'raven'::public.marker_type)
        where game_id=p_game and player_id=v_action.target_ids[1];
        insert into public.game_logs(game_id,round,step,visibility,kind,payload)
        values(p_game,v_game.round,'NIGHT_RAVEN','mj','raven_cursed',
          jsonb_build_object('targetId',v_action.target_ids[1],'name',app.player_name(v_action.target_ids[1])));
      end if;
      v_next:='DAWN_RESOLUTION';
    end if;

    update public.game_secrets set engine_phase=v_next,context=v_ctx where game_id=p_game;
    insert into public.game_logs(game_id,round,step,visibility,kind,payload)
    values(p_game,v_game.round,v_phase,'mj','phase_advanced',
      jsonb_build_object('from',v_phase,'to',v_next,'forced',p_force));
    perform app.push_event(p_game,r.player_id,(case when v_next='NIGHT_WEREWOLVES' then 'wolf_pack' else 'wake_up' end)::public.event_kind,
      jsonb_build_object('phase',v_next,'round',v_game.round))
    from public.player_roles r
    where r.game_id=p_game and (
      (v_next='NIGHT_SEER' and r.role='seer') or
      (v_next='NIGHT_SAVIOR' and r.role='savior') or
      (v_next='NIGHT_WEREWOLVES' and (r.role='werewolf' or (r.role='wild_child' and r.transformed_to_wolf)))
    ) and exists(select 1 from public.players p where p.id=r.player_id and p.is_alive);
    return v_next;
  end if;

  if v_phase='NIGHT_FALL' then
    update public.player_roles set is_protected=false,has_raven_curse=false,
      markers=array_remove(array_remove(markers,'protected'::public.marker_type),'raven'::public.marker_type)
    where game_id=p_game;
  end if;
  if v_phase='DAWN_RESOLUTION' and exists(
    select 1 from public.player_roles target
    where target.game_id=p_game and target.player_id=nullif(v_ctx->>'wolfVictimId','')::uuid and target.is_protected
  ) then
    v_ctx:=v_ctx||jsonb_build_object('witchHealed',true);
    update public.game_secrets set context=v_ctx where game_id=p_game;
  end if;
  if v_phase='DAWN_RESOLUTION' then
    insert into public.player_events(game_id,player_id,kind,payload)
    select p_game,p.id,'info',
      jsonb_build_object(
        'announcement','raven_cursed',
        'targetId',r.player_id,
        'targetName',target.name
      )
    from public.player_roles r
    join public.players target on target.id=r.player_id
    cross join public.players p
    where r.game_id=p_game and p.game_id=p_game and r.has_raven_curse;
    insert into public.game_logs(game_id,round,step,visibility,kind,payload)
    select p_game,v_game.round,'DAWN_RESOLUTION','public','raven_cursed',
      jsonb_build_object('targetId',r.player_id,'name',p.name)
    from public.player_roles r
    join public.players p on p.id=r.player_id
    where r.game_id=p_game and r.has_raven_curse;
  end if;
  if v_phase='VOTE_RESOLUTION' and p_target is null then
    select candidate.id into v_target
    from (
      select p.id, coalesce(sum(case when a.id is null then 0 else 1 end),0)
        + case when r.has_raven_curse then 2 else 0 end votes
      from public.players p
      join public.player_roles r on r.player_id=p.id
      left join public.actions a on a.game_id=p_game and a.round=v_game.round
        and a.kind='day_vote' and a.status in ('pending','validated')
        and a.target_ids[1]=p.id
      where p.game_id=p_game and p.is_alive
      group by p.id,r.has_raven_curse
    ) candidate
    order by candidate.votes desc,candidate.id
    limit 1;
    if v_target is not null then p_target:=v_target; end if;
  end if;

  v_next:=public.gm_advance_phase_legacy(p_game,p_force,p_target);

  if v_phase='NIGHT_FALL' and v_next<>'NIGHT_CUPID' and v_game.round=1
     and exists(select 1 from public.player_roles where game_id=p_game and role='wild_child') then
    v_next:='NIGHT_WILD_CHILD';
  elsif v_phase='NIGHT_FALL' and v_next='NIGHT_WEREWOLVES'
     and exists(select 1 from public.player_roles where game_id=p_game and role='savior') then
    v_next:='NIGHT_SAVIOR';
  elsif v_phase='NIGHT_CUPID' and v_game.round=1
     and exists(select 1 from public.player_roles where game_id=p_game and role='wild_child') then
    v_next:='NIGHT_WILD_CHILD';
  elsif v_phase='NIGHT_SEER' and exists(select 1 from public.player_roles where game_id=p_game and role='savior') then
    v_next:='NIGHT_SAVIOR';
  elsif v_phase='NIGHT_WEREWOLVES' and v_next='DAWN_RESOLUTION'
     and exists(select 1 from public.player_roles where game_id=p_game and role='raven') then
    v_next:='NIGHT_RAVEN';
  elsif v_phase='NIGHT_WITCH' and exists(select 1 from public.player_roles where game_id=p_game and role='raven') then
    v_next:='NIGHT_RAVEN';
  end if;

  if v_next is distinct from (select engine_phase from public.game_secrets where game_id=p_game) then
    update public.game_secrets set engine_phase=v_next where game_id=p_game;
  end if;

  -- Conversion après toute révélation de mort.
  if v_next='DEATH_REVEAL' then
    perform app.push_event(
      p_game,child.player_id,'info',
      jsonb_build_object('conversion','werewolf','modelDead',true)
    )
    from public.player_roles child
    join public.players model on model.id=child.role_model_id
    where child.game_id=p_game and child.role='wild_child'
      and not child.transformed_to_wolf and not model.is_alive
      and exists(select 1 from public.players c where c.id=child.player_id and c.is_alive);
    update public.player_roles child set transformed_to_wolf=true,
      state=coalesce(state,'{}'::jsonb)||jsonb_build_object('transformed',true)
    from public.players model
    where child.game_id=p_game and child.role='wild_child'
      and child.role_model_id=model.id and not model.is_alive and not child.transformed_to_wolf;
  end if;

  if v_next in ('NIGHT_WILD_CHILD','NIGHT_SAVIOR','NIGHT_RAVEN') then
    perform app.push_event(
      p_game,r.player_id,'wake_up',
      jsonb_build_object('phase',v_next,'round',v_game.round,
        'lastProtectedId',case when v_next='NIGHT_SAVIOR' then r.last_protected_id else null end)
    )
    from public.player_roles r
    where r.game_id=p_game and (
      (v_next='NIGHT_WILD_CHILD' and r.role='wild_child') or
      (v_next='NIGHT_SAVIOR' and r.role='savior') or
      (v_next='NIGHT_RAVEN' and r.role='raven')
    ) and exists(select 1 from public.players p where p.id=r.player_id and p.is_alive);
  end if;

  if v_next='NIGHT_WEREWOLVES' then
    perform app.push_event(p_game,r.player_id,'wolf_pack',
      jsonb_build_object('phase',v_next,'round',v_game.round))
    from public.player_roles r
    where r.game_id=p_game and r.role='wild_child' and r.transformed_to_wolf
      and exists(select 1 from public.players p where p.id=r.player_id and p.is_alive);
  end if;
  return v_next;
end $$;

revoke execute on function public.gm_advance_phase_legacy(uuid,boolean,uuid) from public,anon,authenticated;
revoke execute on function public.gm_advance_phase(uuid,boolean,uuid) from public,anon;
grant execute on function public.gm_advance_phase(uuid,boolean,uuid) to authenticated;

create or replace function public.player_game_snapshot(p_game uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_player public.players;
  v_role public.player_roles;
  v_game public.games;
  v_phase public.engine_phase;
  v_ctx jsonb;
  v_active boolean:=false;
  v_pack jsonb:='[]'::jsonb;
  v_witch_victim jsonb;
  v_alive int;
  v_voted int;
begin
  select * into v_player from public.players where game_id=p_game and user_id=auth.uid();
  if not found then raise exception 'not_in_game' using errcode='42501'; end if;
  select * into v_game from public.games where id=p_game;
  select * into v_role from public.player_roles where player_id=v_player.id;
  select s.engine_phase,s.context into v_phase,v_ctx from public.game_secrets s where s.game_id=p_game;
  v_active:=v_player.is_alive and (
    (v_phase='NIGHT_CUPID' and v_role.role='cupid') or
    (v_phase='NIGHT_WILD_CHILD' and v_role.role='wild_child') or
    (v_phase='NIGHT_SEER' and v_role.role='seer') or
    (v_phase='NIGHT_SAVIOR' and v_role.role='savior') or
    (v_phase='NIGHT_WEREWOLVES' and (v_role.role='werewolf' or (v_role.role='wild_child' and v_role.transformed_to_wolf))) or
    (v_phase='NIGHT_WITCH' and v_role.role='witch') or
    (v_phase='NIGHT_RAVEN' and v_role.role='raven')
  );
  if v_phase='HUNTER_SHOT' and v_role.role='hunter'
     and v_player.id::text=any(select jsonb_array_elements_text(coalesce(v_ctx->'hunterQueue','[]'::jsonb))) then v_active:=true; end if;

  if v_phase='NIGHT_WEREWOLVES' and (v_role.role='werewolf' or (v_role.role='wild_child' and v_role.transformed_to_wolf)) and v_player.is_alive then
    select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name) order by p.seat),'[]'::jsonb)
    into v_pack
    from public.players p join public.player_roles r on r.player_id=p.id
    where p.game_id=p_game and p.id<>v_player.id and p.is_alive
      and (r.role='werewolf' or (r.role='wild_child' and r.transformed_to_wolf));
  end if;
  if v_phase='NIGHT_WITCH' and v_role.role='witch' and v_player.is_alive then
    select case when p.id is null then null else jsonb_build_object('id',p.id,'name',p.name) end into v_witch_victim
    from (values(nullif(v_ctx->>'wolfVictimId','')::uuid)) victim(id)
    left join public.players p on p.id=victim.id and p.game_id=p_game;
  end if;
  select count(*) into v_alive from public.players where game_id=p_game and is_alive;
  select count(distinct a.actor_id) into v_voted
  from public.actions a join public.players p on p.id=a.actor_id
  where a.game_id=p_game and a.round=v_game.round and a.step='VOTE' and a.kind='day_vote'
    and a.status in ('pending','validated') and p.is_alive;

  return jsonb_build_object(
    'player',jsonb_build_object(
      'id',v_player.id,'name',v_player.name,'seat',v_player.seat,'isAlive',v_player.is_alive,
      'role',case when v_phase='ROLE_DISTRIBUTION' then null
        when v_role.role='wild_child' and v_role.transformed_to_wolf then 'werewolf' else v_role.role end,
      'originalRole',v_role.role,
      'markers',coalesce(v_role.markers,'{}'),
      'loverPartnerId',v_role.lover_partner_id,
      'loverPartnerName',case when v_role.lover_partner_id is null then null else app.player_name(v_role.lover_partner_id) end,
      'state',coalesce(v_role.state,'{}'::jsonb),
      'roleModelId',v_role.role_model_id,
      'roleModelName',case when v_role.role_model_id is null then null else app.player_name(v_role.role_model_id) end,
      'transformedToWolf',v_role.transformed_to_wolf,
      'lastProtectedId',v_role.last_protected_id
    ),
    'turn',jsonb_build_object(
      'phase',v_phase,'isActive',v_active,'wolfMates',v_pack,'witchVictim',v_witch_victim,
      'lastProtectedId',v_role.last_protected_id
    ),
    'vote',jsonb_build_object('recorded',v_voted,'eligible',v_alive)
  );
end $$;

revoke execute on function public.player_game_snapshot(uuid) from public,anon;
grant execute on function public.player_game_snapshot(uuid) to authenticated;

-- Toute élimination, y compris une correction manuelle du MJ, déclenche la
-- transformation avant le calcul de victoire.
create function app.tg_transform_wild_child() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_child public.player_roles;
begin
  if old.is_alive and not new.is_alive then
    for v_child in
      select r.*
      from public.player_roles r
      join public.players child on child.id=r.player_id
      where r.game_id=new.game_id
        and r.role='wild_child'
        and r.role_model_id=new.id
        and not r.transformed_to_wolf
        and child.is_alive
    loop
      update public.player_roles
      set transformed_to_wolf=true,
          state=coalesce(state,'{}'::jsonb)||jsonb_build_object('transformed',true)
      where player_id=v_child.player_id;
      perform app.push_event(
        new.game_id,v_child.player_id,'info',
        jsonb_build_object('conversion','werewolf','modelDead',true)
      );
    end loop;
  end if;
  return new;
end $$;

create trigger players_transform_wild_child
after update of is_alive on public.players
for each row execute function app.tg_transform_wild_child();

create or replace function public.gm_set_player_role(p_game uuid,p_player uuid,p_role public.role_type)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.assert_host(p_game);
  if not exists(select 1 from public.game_secrets where game_id=p_game and engine_phase='ROLE_DISTRIBUTION') then
    raise exception 'roles_locked' using errcode='P0001';
  end if;
  update public.player_roles
  set role=p_role,state='{}'::jsonb,markers='{}',lover_partner_id=null,
      role_model_id=null,last_protected_id=null,is_protected=false,
      has_raven_curse=false,transformed_to_wolf=false
  where game_id=p_game and player_id=p_player;
  if not found then raise exception 'player_not_found' using errcode='P0001'; end if;
end $$;
