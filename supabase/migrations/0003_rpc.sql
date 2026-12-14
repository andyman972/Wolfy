-- =====================================================================
-- Wolfy — 0003 : RPC (seul point d'écriture des joueurs)
-- Toutes en SECURITY DEFINER + search_path vide, exécutables par 'authenticated'
-- uniquement (identité anonyme Supabase). Retours en jsonb.
-- =====================================================================

-- ---------------------------------------------------------------------
-- create_game : le MJ crée une partie -> code 4 lettres + jeton de reconnexion MJ
-- ---------------------------------------------------------------------
create function public.create_game(p_settings jsonb default '{}'::jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid      uuid := auth.uid();
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ';   -- sans I, L, O (lisibilité)
  v_code     text;
  v_game     uuid;
  v_token    uuid := gen_random_uuid();
  v_try      int := 0;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if (select count(*) from public.games g
      where g.host_id = v_uid and g.status in ('lobby','running')) >= 3 then
    raise exception 'too_many_games' using errcode = 'P0001';
  end if;

  loop
    v_try := v_try + 1;
    v_code := '';
    for i in 1..4 loop
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::int, 1);
    end loop;
    begin
      insert into public.games (code, host_id, settings)
      values (v_code, v_uid,
              '{"reveal_role_on_death":true,"votes_public":false,"max_players":20,"min_players":4,"role_counts":{"werewolf":1,"seer":0,"witch":0,"hunter":0,"cupid":0}}'::jsonb
              || coalesce(p_settings, '{}'::jsonb))
      returning id into v_game;
      exit;
    exception when unique_violation then
      if v_try >= 20 then raise exception 'code_generation_failed' using errcode = 'P0001'; end if;
    end;
  end loop;

  insert into public.game_secrets (game_id, host_token_hash)
  values (v_game, encode(extensions.digest(v_token::text, 'sha256'), 'hex'));

  return jsonb_build_object('game_id', v_game, 'code', v_code, 'host_token', v_token);
end $$;

-- ---------------------------------------------------------------------
-- join_game : prénom + code. Idempotent si l'identité anonyme est déjà inscrite.
-- ---------------------------------------------------------------------
create function public.join_game(p_code text, p_name text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := auth.uid();
  v_game   public.games;
  v_player public.players;
  v_name   text := btrim(coalesce(p_name, ''));
  v_token  uuid := gen_random_uuid();
  v_hash   text := encode(extensions.digest(v_token::text, 'sha256'), 'hex');
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select * into v_game from public.games g
  where g.code = upper(btrim(coalesce(p_code, ''))) and g.status in ('lobby','running')
  for update;                                           -- sérialise les inscriptions
  if not found then raise exception 'game_not_found' using errcode = 'P0001'; end if;
  if v_game.host_id = v_uid then raise exception 'host_cannot_play' using errcode = 'P0001'; end if;

  select * into v_player from public.players p where p.game_id = v_game.id and p.user_id = v_uid;
  if not found then
    if v_game.status <> 'lobby' then raise exception 'game_already_started' using errcode = 'P0001'; end if;
    if char_length(v_name) not between 1 and 20 then raise exception 'invalid_name' using errcode = 'P0001'; end if;
    if (select count(*) from public.players p where p.game_id = v_game.id)
         >= coalesce((v_game.settings->>'max_players')::int, 20) then
      raise exception 'game_full' using errcode = 'P0001';
    end if;
    begin
      insert into public.players (game_id, user_id, name, seat)
      values (v_game.id, v_uid, v_name,
              (select coalesce(max(p.seat), 0) + 1 from public.players p where p.game_id = v_game.id))
      returning * into v_player;
    exception when unique_violation then
      raise exception 'name_taken' using errcode = 'P0001';
    end;
  end if;

  insert into public.player_sessions (player_id, token_hash) values (v_player.id, v_hash)
  on conflict (player_id) do update set token_hash = excluded.token_hash, created_at = now();

  return jsonb_build_object('game_id', v_game.id, 'player_id', v_player.id, 'session_token', v_token);
end $$;

-- ---------------------------------------------------------------------
-- rejoin_game : reconnexion par jeton (identité anonyme perdue/renouvelée)
-- ---------------------------------------------------------------------
create function public.rejoin_game(p_token uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_player public.players;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;

  select p.* into v_player
  from public.player_sessions s join public.players p on p.id = s.player_id
  where s.token_hash = encode(extensions.digest(p_token::text, 'sha256'), 'hex');
  if not found then raise exception 'invalid_token' using errcode = '42501'; end if;

  update public.players
     set user_id = auth.uid(), is_connected = true, last_seen_at = now()
   where id = v_player.id;

  return jsonb_build_object('game_id', v_player.game_id, 'player_id', v_player.id);
end $$;

-- ---------------------------------------------------------------------
-- resume_host : reconnexion du MJ par jeton
-- ---------------------------------------------------------------------
create function public.resume_host(p_game uuid, p_token uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;

  if not exists (select 1 from public.game_secrets s
                 where s.game_id = p_game
                   and s.host_token_hash = encode(extensions.digest(p_token::text, 'sha256'), 'hex')) then
    raise exception 'invalid_token' using errcode = '42501';
  end if;

  update public.games set host_id = auth.uid() where id = p_game;
  return jsonb_build_object('game_id', p_game);
end $$;

-- ---------------------------------------------------------------------
-- touch_player : heartbeat / retour au premier plan
-- ---------------------------------------------------------------------
create function public.touch_player(p_game uuid)
returns void
language sql security definer set search_path = '' as $$
  update public.players
     set last_seen_at = now(), is_connected = true
   where game_id = p_game and user_id = auth.uid();
$$;

-- ---------------------------------------------------------------------
-- ack_event : le joueur marque un de SES events comme consommé
-- ---------------------------------------------------------------------
create function public.ack_event(p_event uuid)
returns void
language sql security definer set search_path = '' as $$
  update public.player_events e
     set consumed_at = coalesce(e.consumed_at, now())
   where e.id = p_event
     and e.player_id = (select p.id from public.players p
                         where p.game_id = e.game_id and p.user_id = auth.uid());
$$;

-- ---------------------------------------------------------------------
-- submit_action : unique chemin d'écriture d'une action joueur.
-- Valide : rôle, phase moteur, vivant, cibles, potions. Upsert tant que 'pending'.
-- ---------------------------------------------------------------------
create function public.submit_action(
  p_game    uuid,
  p_kind    public.action_kind,
  p_targets uuid[] default '{}',
  p_payload jsonb  default '{}'::jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_game       public.games;
  v_player     public.players;
  v_role       public.role_type;
  v_state      jsonb;
  v_phase      public.engine_phase;
  v_need_role  public.role_type;
  v_need_phase public.engine_phase;
  v_min        int;
  v_max        int;
  v_n          int := coalesce(cardinality(p_targets), 0);
  v_id         uuid;
begin
  select * into v_game from public.games g where g.id = p_game and g.status = 'running';
  if not found then raise exception 'game_not_running' using errcode = 'P0001'; end if;

  select * into v_player from public.players p where p.game_id = p_game and p.user_id = auth.uid();
  if not found then raise exception 'not_in_game' using errcode = '42501'; end if;

  select r.role, r.state into v_role, v_state from public.player_roles r where r.player_id = v_player.id;
  select s.engine_phase into v_phase from public.game_secrets s where s.game_id = p_game;
  v_state := coalesce(v_state, '{}'::jsonb);

  -- Matrice kind -> (rôle requis, phase requise, nb de cibles)
  case p_kind
    when 'cupid_link'   then v_need_role := 'cupid';    v_need_phase := 'NIGHT_CUPID';      v_min := 2; v_max := 2;
    when 'seer_probe'   then v_need_role := 'seer';     v_need_phase := 'NIGHT_SEER';       v_min := 1; v_max := 1;
    when 'wolf_vote'    then v_need_role := 'werewolf'; v_need_phase := 'NIGHT_WEREWOLVES'; v_min := 1; v_max := 1;
    when 'witch_heal'   then v_need_role := 'witch';    v_need_phase := 'NIGHT_WITCH';      v_min := 0; v_max := 0;
    when 'witch_kill'   then v_need_role := 'witch';    v_need_phase := 'NIGHT_WITCH';      v_min := 1; v_max := 1;
    when 'witch_pass'   then v_need_role := 'witch';    v_need_phase := 'NIGHT_WITCH';      v_min := 0; v_max := 0;
    when 'hunter_shoot' then v_need_role := 'hunter';   v_need_phase := 'HUNTER_SHOT';      v_min := 1; v_max := 1;
    when 'day_vote'     then v_need_role := null;       v_need_phase := 'VOTE';             v_min := 0; v_max := 1;  -- 0 = vote blanc
  end case;

  if v_need_role is not null and v_role is distinct from v_need_role then
    raise exception 'wrong_role' using errcode = '42501';
  end if;
  if v_phase is distinct from v_need_phase then
    raise exception 'wrong_phase' using errcode = 'P0001';
  end if;
  if not v_player.is_alive and p_kind <> 'hunter_shoot' then
    raise exception 'player_dead' using errcode = 'P0001';
  end if;
  if v_n < v_min or v_n > v_max
     or (select count(distinct t) from unnest(p_targets) t) <> v_n then
    raise exception 'invalid_targets' using errcode = 'P0001';
  end if;
  if exists (select 1 from unnest(p_targets) t
              where not exists (select 1 from public.players x
                                 where x.id = t and x.game_id = p_game and x.is_alive)) then
    raise exception 'invalid_targets' using errcode = 'P0001';
  end if;
  if p_kind in ('seer_probe','hunter_shoot') and v_player.id = any (p_targets) then
    raise exception 'invalid_targets' using errcode = 'P0001';
  end if;
  if p_kind = 'wolf_vote' and exists (select 1 from public.player_roles r
                                       where r.player_id = any (p_targets) and r.role = 'werewolf') then
    raise exception 'invalid_targets' using errcode = 'P0001';
  end if;
  if p_kind = 'cupid_link' and v_game.round <> 1 then
    raise exception 'wrong_phase' using errcode = 'P0001';
  end if;
  if p_kind = 'witch_heal' and coalesce((v_state->>'life_potion_used')::boolean, false) then
    raise exception 'potion_used' using errcode = 'P0001';
  end if;
  if p_kind = 'witch_kill' and coalesce((v_state->>'death_potion_used')::boolean, false) then
    raise exception 'potion_used' using errcode = 'P0001';
  end if;

  insert into public.actions as a (game_id, round, step, actor_id, kind, target_ids, payload)
  values (p_game, v_game.round, v_phase, v_player.id, p_kind, coalesce(p_targets, '{}'), coalesce(p_payload, '{}'))
  on conflict (game_id, round, kind, actor_id) do update
     set target_ids = excluded.target_ids, payload = excluded.payload, created_at = now()
   where a.status = 'pending'
  returning a.id into v_id;

  if v_id is null then raise exception 'action_locked' using errcode = 'P0001'; end if;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Purge (à planifier avec pg_cron : select cron.schedule('0 * * * *', 'select app.purge_expired_games()'))
-- ---------------------------------------------------------------------
create function app.purge_expired_games() returns integer
language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  delete from public.games where expires_at < now();
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke execute on function app.purge_expired_games() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Droits d'exécution : jamais anon / public
-- ---------------------------------------------------------------------
revoke execute on function
  public.create_game(jsonb), public.join_game(text, text), public.rejoin_game(uuid),
  public.resume_host(uuid, uuid), public.touch_player(uuid), public.ack_event(uuid),
  public.submit_action(uuid, public.action_kind, uuid[], jsonb)
from public, anon;
grant execute on function
  public.create_game(jsonb), public.join_game(text, text), public.rejoin_game(uuid),
  public.resume_host(uuid, uuid), public.touch_player(uuid), public.ack_event(uuid),
  public.submit_action(uuid, public.action_kind, uuid[], jsonb)
to authenticated;
