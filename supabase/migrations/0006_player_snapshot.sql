-- =====================================================================
-- Wolfy — 0006 : vue joueur personnelle et minimale
-- =====================================================================

-- Cette RPC remplace toute lecture côté client de game_secrets. Elle est
-- SECURITY DEFINER car elle consulte la phase fine, mais applique elle-même
-- les règles et ne retourne jamais le rôle des autres joueurs.
create function public.player_game_snapshot(p_game uuid)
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
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select p.* into v_player
  from public.players p
  where p.game_id = p_game and p.user_id = auth.uid();
  if not found then
    raise exception 'not_in_game' using errcode = '42501';
  end if;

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

  if v_phase = 'HUNTER_SHOT'
     and v_role.role = 'hunter'
     and v_player.id::text = any (
       select jsonb_array_elements_text(coalesce(v_ctx->'hunterQueue', '[]'::jsonb))
     ) then
    v_active := true;
  end if;

  -- Seule exception à l'anti-triche : la meute se voit pendant son propre tour.
  if v_phase = 'NIGHT_WEREWOLVES' and v_role.role = 'werewolf' and v_player.is_alive then
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id,
      'name', p.name
    ) order by p.seat), '[]'::jsonb)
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

  select count(*) into v_alive
  from public.players p
  where p.game_id = p_game and p.is_alive;

  select count(distinct a.actor_id) into v_voted
  from public.actions a
  join public.players p on p.id = a.actor_id and p.game_id = a.game_id
  where a.game_id = p_game
    and a.round = v_game.round
    and a.step = 'VOTE'
    and a.kind = 'day_vote'
    and a.status in ('pending', 'validated')
    and p.is_alive;

  return jsonb_build_object(
    'player', jsonb_build_object(
      'id', v_player.id,
      'name', v_player.name,
      'seat', v_player.seat,
      'isAlive', v_player.is_alive,
      'role', case when v_phase = 'ROLE_DISTRIBUTION' then null else v_role.role end,
      'markers', coalesce(v_role.markers, '{}'),
      'loverPartnerId', v_role.lover_partner_id,
      'loverPartnerName', case
        when v_role.lover_partner_id is null then null
        else app.player_name(v_role.lover_partner_id)
      end,
      'state', coalesce(v_role.state, '{}'::jsonb)
    ),
    'turn', jsonb_build_object(
      'phase', coalesce(v_phase, 'ROLE_REVEAL'),
      'isActive', v_active,
      'wolfMates', v_pack,
      'witchVictim', v_witch_victim
    ),
    'vote', jsonb_build_object(
      'recorded', v_voted,
      'eligible', v_alive
    )
  );
end $$;

revoke execute on function public.player_game_snapshot(uuid) from public, anon;
grant execute on function public.player_game_snapshot(uuid) to authenticated;
