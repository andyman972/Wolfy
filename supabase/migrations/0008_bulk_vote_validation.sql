-- =====================================================================
-- Wolfy — 0008 : validation MJ groupée des bulletins de vote
-- =====================================================================

create function public.gm_validate_all_votes(p_game uuid)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_round smallint;
  v_phase public.engine_phase;
  v_count integer;
begin
  perform app.assert_host(p_game);

  select g.round, s.engine_phase
  into v_round, v_phase
  from public.games g
  join public.game_secrets s on s.game_id = g.id
  where g.id = p_game
  for update of g, s;

  if not found then
    raise exception 'game_not_found' using errcode = 'P0001';
  end if;
  if v_phase <> 'VOTE' then
    raise exception 'wrong_phase' using errcode = 'P0001';
  end if;

  update public.actions
  set status = 'validated',
      resolved_at = now()
  where game_id = p_game
    and round = v_round
    and step = 'VOTE'
    and kind = 'day_vote'
    and status = 'pending';
  get diagnostics v_count = row_count;

  insert into public.game_logs (game_id, round, step, visibility, kind, payload)
  values (
    p_game, v_round, 'VOTE', 'mj', 'votes_validated',
    jsonb_build_object('count', v_count)
  );

  return v_count;
end $$;

revoke execute on function public.gm_validate_all_votes(uuid) from public, anon;
grant execute on function public.gm_validate_all_votes(uuid) to authenticated;
