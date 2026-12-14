-- =====================================================================
-- Wolfy — 0002 : Row Level Security, privilèges, Realtime
-- Modèle : les JOUEURS ne font que LIRE leur périmètre ; toutes leurs
-- écritures passent par des RPC SECURITY DEFINER validées (0003).
-- Le MJ (games.host_id = auth.uid()) fait confiance au moteur côté client.
-- =====================================================================

create schema if not exists app;
revoke all on schema app from public;
grant usage on schema app to authenticated;

-- ---------------------------------------------------------------------
-- Fonctions d'aide (SECURITY DEFINER : lisent sans déclencher de récursion RLS)
-- ---------------------------------------------------------------------
create function app.is_host(p_game uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.games g where g.id = p_game and g.host_id = auth.uid());
$$;

create function app.my_player_id(p_game uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.players p where p.game_id = p_game and p.user_id = auth.uid();
$$;

create function app.is_member(p_game uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_host(p_game) or app.my_player_id(p_game) is not null;
$$;

create function app.my_role(p_game uuid) returns public.role_type
language sql stable security definer set search_path = '' as $$
  select r.role
  from public.player_roles r
  join public.players p on p.id = r.player_id
  where p.game_id = p_game and p.user_id = auth.uid();
$$;

create function app.engine_phase(p_game uuid) returns public.engine_phase
language sql stable security definer set search_path = '' as $$
  select s.engine_phase from public.game_secrets s where s.game_id = p_game;
$$;

revoke execute on all functions in schema app from public, anon;
grant  execute on all functions in schema app to authenticated;

-- ---------------------------------------------------------------------
-- Privilèges de table (principe du moindre privilège, au niveau colonne aussi)
-- ---------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;

grant select on public.games, public.game_secrets, public.players, public.player_roles,
                public.actions, public.game_logs, public.player_events,
                public.host_players_view to authenticated;

-- Le MJ ne peut jamais modifier code / host_id / user_id / game_id
grant update (status, phase, round, winner, settings, expires_at)       on public.games         to authenticated;
grant update (engine_phase, context)                                      on public.game_secrets  to authenticated;
grant update (name, seat, is_alive, revealed_role, is_connected)          on public.players       to authenticated;
grant delete                                                              on public.players       to authenticated;
grant insert, update, delete                                              on public.player_roles  to authenticated;
grant update (status, resolved_at), delete                                on public.actions       to authenticated;
grant insert                                                              on public.game_logs     to authenticated;
grant insert, delete                                                      on public.player_events to authenticated;
-- player_sessions : aucun privilège client (RPC uniquement)

-- ---------------------------------------------------------------------
-- Activation RLS partout (deny-by-default : pas de policy = pas d'accès)
-- ---------------------------------------------------------------------
alter table public.games           enable row level security;
alter table public.game_secrets    enable row level security;
alter table public.players         enable row level security;
alter table public.player_roles    enable row level security;
alter table public.player_sessions enable row level security;
alter table public.actions         enable row level security;
alter table public.game_logs       enable row level security;
alter table public.player_events   enable row level security;

-- ---------------------------------------------------------------------
-- games : participants lisent ; MJ met à jour. INSERT via create_game()
-- ---------------------------------------------------------------------
create policy games_select on public.games
  for select to authenticated using (app.is_member(id));

create policy games_host_update on public.games
  for update to authenticated
  using (host_id = auth.uid()) with check (host_id = auth.uid());

-- ---------------------------------------------------------------------
-- game_secrets : MJ uniquement
-- ---------------------------------------------------------------------
create policy game_secrets_host_select on public.game_secrets
  for select to authenticated using (app.is_host(game_id));

create policy game_secrets_host_update on public.game_secrets
  for update to authenticated
  using (app.is_host(game_id)) with check (app.is_host(game_id));

-- ---------------------------------------------------------------------
-- players : liste publique (sans rôle) ; MJ gère. INSERT via join_game()
-- ---------------------------------------------------------------------
create policy players_select on public.players
  for select to authenticated using (app.is_member(game_id));

create policy players_host_update on public.players
  for update to authenticated
  using (app.is_host(game_id)) with check (app.is_host(game_id));

create policy players_host_delete on public.players
  for delete to authenticated using (app.is_host(game_id));

-- ---------------------------------------------------------------------
-- player_roles : MJ = tout ; joueur = UNIQUEMENT sa propre ligne.
-- Les loups connaissent leurs coéquipiers via un player_event 'wolf_pack'
-- émis au début de NIGHT_WEREWOLVES (Realtime n'émet pas quand une
-- visibilité change ; l'event garantit l'affichage au bon moment).
-- ---------------------------------------------------------------------
create policy player_roles_select_host on public.player_roles
  for select to authenticated using (app.is_host(game_id));

create policy player_roles_select_self on public.player_roles
  for select to authenticated using (player_id = app.my_player_id(game_id));

create policy player_roles_host_write on public.player_roles
  for all to authenticated
  using (app.is_host(game_id)) with check (app.is_host(game_id));

-- ---------------------------------------------------------------------
-- actions : MJ = tout ; joueur = les siennes ;
--           loups = votes 'wolf_vote' de leur meute, uniquement pendant NIGHT_WEREWOLVES.
-- INSERT/UPSERT uniquement via submit_action().
-- ---------------------------------------------------------------------
create policy actions_select_host on public.actions
  for select to authenticated using (app.is_host(game_id));

create policy actions_select_own on public.actions
  for select to authenticated using (actor_id = app.my_player_id(game_id));

create policy actions_select_wolf_pack on public.actions
  for select to authenticated using (
    kind = 'wolf_vote'
    and app.my_role(game_id) = 'werewolf'
    and app.engine_phase(game_id) = 'NIGHT_WEREWOLVES'
  );

create policy actions_host_update on public.actions
  for update to authenticated
  using (app.is_host(game_id)) with check (app.is_host(game_id));

create policy actions_host_delete on public.actions
  for delete to authenticated using (app.is_host(game_id));

-- ---------------------------------------------------------------------
-- game_logs : public = tous les participants ; mj = MJ ; écriture MJ seul
-- ---------------------------------------------------------------------
create policy game_logs_select_public on public.game_logs
  for select to authenticated using (visibility = 'public' and app.is_member(game_id));

create policy game_logs_select_host on public.game_logs
  for select to authenticated using (app.is_host(game_id));

create policy game_logs_host_insert on public.game_logs
  for insert to authenticated with check (app.is_host(game_id));

-- ---------------------------------------------------------------------
-- player_events : destinataire = lui seul ; MJ émet. consumed_at via ack_event()
-- ---------------------------------------------------------------------
create policy player_events_select_own on public.player_events
  for select to authenticated using (player_id = app.my_player_id(game_id));

create policy player_events_select_host on public.player_events
  for select to authenticated using (app.is_host(game_id));

create policy player_events_host_insert on public.player_events
  for insert to authenticated with check (app.is_host(game_id));

create policy player_events_host_delete on public.player_events
  for delete to authenticated using (app.is_host(game_id));

-- ---------------------------------------------------------------------
-- Realtime (postgres_changes applique les RLS de chaque abonné).
-- Jamais de DELETE sur les tables diffusées côté joueur (les DELETE ne sont pas
-- filtrés par RLS) -> suppressions réservées au MJ / purge serveur.
-- ---------------------------------------------------------------------
alter publication supabase_realtime add table
  public.games, public.game_secrets, public.players, public.player_roles,
  public.actions, public.game_logs, public.player_events;
