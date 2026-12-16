-- =====================================================================
-- Wolfy — 0011 : verrou optimiste des commandes MJ
-- =====================================================================

-- Le téléphone MJ transmet la version qu'il affiche. La ligne est verrouillée
-- avant l'appel à la transition : un double clic ou un second appareil ne peut
-- pas appliquer deux commandes depuis le même état.
create function public.gm_advance_phase_guarded(
  p_game uuid,
  p_force boolean,
  p_target uuid,
  p_expected_version integer
) returns public.engine_phase
language plpgsql security definer set search_path = '' as $$
declare
  v_version integer;
  v_phase public.engine_phase;
begin
  perform app.assert_host(p_game);
  select version
  into v_version
  from public.game_secrets
  where game_id = p_game
  for update;
  if not found then
    raise exception 'game_not_found' using errcode = 'P0001';
  end if;
  if v_version <> p_expected_version then
    raise exception 'phase_changed' using errcode = '40001';
  end if;

  v_phase := public.gm_advance_phase(p_game, p_force, p_target);
  return v_phase;
end $$;

revoke execute on function public.gm_advance_phase_guarded(uuid, boolean, uuid, integer) from public, anon;
grant execute on function public.gm_advance_phase_guarded(uuid, boolean, uuid, integer) to authenticated;
