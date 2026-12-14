-- =====================================================================
-- Wolfy — Loup-Garou PWA — 0001 : types, tables, index, triggers
-- Prérequis dashboard : Authentication > Providers > "Allow anonymous sign-ins".
--   (aucun compte pour l'utilisateur : supabase-js crée une identité anonyme
--    persistée en localStorage -> auth.uid() sert de base aux RLS)
-- Principe anti-triche : AUCUN secret (rôle, marqueurs, phase fine) n'est
-- stocké dans une table lisible par tous les joueurs de la partie.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- Types
-- (nouveaux rôles plus tard : ALTER TYPE public.role_type ADD VALUE 'thief';)
-- ---------------------------------------------------------------------
create type public.role_type    as enum ('werewolf','seer','witch','hunter','cupid','villager');
create type public.team_type    as enum ('village','werewolves','lovers');
create type public.game_status  as enum ('lobby','running','finished','aborted');

-- Phase PUBLIQUE (grossière) : ne fuite rien sur les rôles encore en vie.
create type public.public_phase as enum
  ('lobby','role_reveal','night','dawn','day','vote','hunter_shot','game_over');

-- Phase MOTEUR (fine) : visible du MJ uniquement (table game_secrets).
create type public.engine_phase as enum (
  'LOBBY','ROLE_DISTRIBUTION','ROLE_REVEAL',
  'NIGHT_FALL','NIGHT_CUPID','NIGHT_SEER','NIGHT_WEREWOLVES','NIGHT_WITCH',
  'DAWN_RESOLUTION','DEATH_REVEAL','HUNTER_SHOT',
  'DAY_DEBATE','VOTE','VOTE_RESOLUTION','VICTORY_CHECK','GAME_OVER'
);

create type public.marker_type   as enum ('lover','targeted','protected','poisoned');
create type public.action_kind   as enum
  ('cupid_link','seer_probe','wolf_vote','witch_heal','witch_kill','witch_pass','hunter_shoot','day_vote');
create type public.action_status as enum ('pending','validated','rejected','applied');
create type public.log_visibility as enum ('public','mj');
create type public.event_kind    as enum (
  'role_card','wake_up','sleep','wolf_pack','seer_result','witch_prompt',
  'cupid_confirm','lover_notice','death_card','hunter_prompt','vote_open','info'
);

-- ---------------------------------------------------------------------
-- games : état PUBLIC de la partie (lisible par tous ses participants)
-- ---------------------------------------------------------------------
create table public.games (
  id               uuid primary key default gen_random_uuid(),
  code             text not null check (code ~ '^[A-Z]{4}$'),
  host_id          uuid not null references auth.users(id) on delete cascade,
  status           public.game_status  not null default 'lobby',
  phase            public.public_phase not null default 'lobby',
  round            smallint not null default 0 check (round >= 0),   -- n° de nuit en cours
  winner           public.team_type,
  settings         jsonb not null default
    '{"reveal_role_on_death":true,"votes_public":false,"max_players":20,"min_players":4,"role_counts":{"werewolf":1,"seer":0,"witch":0,"hunter":0,"cupid":0}}',
  phase_started_at timestamptz not null default now(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  expires_at       timestamptz not null default now() + interval '12 hours'
);
-- un code n'est unique que parmi les parties actives -> réutilisable ensuite
create unique index games_active_code_uidx on public.games (code)
  where status in ('lobby','running');
create index games_host_idx on public.games (host_id);

-- ---------------------------------------------------------------------
-- game_secrets : état MOTEUR (MJ uniquement)
-- ---------------------------------------------------------------------
create table public.game_secrets (
  game_id         uuid primary key references public.games(id) on delete cascade,
  engine_phase    public.engine_phase not null default 'LOBBY',
  context         jsonb not null default '{}',   -- GameContext (cf. src/engine/types.ts)
  host_token_hash text  not null,                -- sha256 du jeton de reconnexion MJ
  version         integer not null default 0,    -- verrou optimiste (multi-appareils MJ)
  updated_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- players : infos PUBLIQUES d'un joueur (jamais de rôle ici)
-- ---------------------------------------------------------------------
create table public.players (
  id            uuid primary key default gen_random_uuid(),
  game_id       uuid not null references public.games(id) on delete cascade,
  user_id       uuid not null references auth.users(id)  on delete cascade,
  name          text not null check (char_length(name) between 1 and 20),
  seat          smallint not null check (seat between 1 and 20),
  is_alive      boolean not null default true,
  revealed_role public.role_type,               -- renseigné par le MJ à la révélation de mort
  is_connected  boolean not null default true,
  last_seen_at  timestamptz not null default now(),
  joined_at     timestamptz not null default now(),
  unique (id, game_id),                          -- cible des FK composites
  unique (game_id, user_id),
  unique (game_id, seat)
);
create unique index players_game_name_uidx on public.players (game_id, lower(name));

-- ---------------------------------------------------------------------
-- player_roles : SECRETS d'un joueur (rôle, marqueurs, état des potions…)
-- ---------------------------------------------------------------------
create table public.player_roles (
  player_id        uuid primary key,
  game_id          uuid not null,
  role             public.role_type not null,
  markers          public.marker_type[] not null default '{}',
  lover_partner_id uuid references public.players(id) on delete set null,
  state            jsonb not null default '{}',  -- ex: {"life_potion_used":false,"death_potion_used":false}
  foreign key (player_id, game_id) references public.players(id, game_id) on delete cascade
);
create index player_roles_game_idx on public.player_roles (game_id);

-- ---------------------------------------------------------------------
-- player_sessions : jeton de reconnexion (hash) — aucun accès direct client
-- ---------------------------------------------------------------------
create table public.player_sessions (
  player_id  uuid primary key references public.players(id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- actions : actions de nuit / vote / tir du chasseur
-- ---------------------------------------------------------------------
create table public.actions (
  id          uuid primary key default gen_random_uuid(),
  game_id     uuid not null references public.games(id) on delete cascade,
  round       smallint not null,
  step        public.engine_phase not null,
  actor_id    uuid not null,
  kind        public.action_kind not null,
  target_ids  uuid[] not null default '{}' check (cardinality(target_ids) <= 2),
  payload     jsonb not null default '{}' check (jsonb_typeof(payload) = 'object' and pg_column_size(payload) < 2048),
  status      public.action_status not null default 'pending',
  created_at  timestamptz not null default now(),
  resolved_at timestamptz,
  foreign key (actor_id, game_id) references public.players(id, game_id) on delete cascade,
  unique (game_id, round, kind, actor_id)        -- 1 action / type / tour / acteur (révisable tant que 'pending')
);
create index actions_game_round_idx on public.actions (game_id, round);

-- ---------------------------------------------------------------------
-- game_logs : journal append-only (public = animations/annonces, mj = audit)
-- ---------------------------------------------------------------------
create table public.game_logs (
  id         bigint generated always as identity primary key,
  game_id    uuid not null references public.games(id) on delete cascade,
  round      smallint not null default 0,
  step       public.engine_phase,
  visibility public.log_visibility not null default 'mj',
  kind       text not null,                      -- 'death_announced','vote_result','night_started','lovers_linked'…
  actor_id   uuid references public.players(id) on delete set null,
  payload    jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index game_logs_game_idx on public.game_logs (game_id, id);

-- ---------------------------------------------------------------------
-- player_events : boîte de réception PRIVÉE -> pilote l'écran du joueur
-- (carte de rôle, résultat voyante, victime pour la sorcière, carte MORT…)
-- ---------------------------------------------------------------------
create table public.player_events (
  id          uuid primary key default gen_random_uuid(),
  game_id     uuid not null,
  player_id   uuid not null,
  kind        public.event_kind not null,
  payload     jsonb not null default '{}',
  created_at  timestamptz not null default now(),
  consumed_at timestamptz,
  foreign key (player_id, game_id) references public.players(id, game_id) on delete cascade
);
create index player_events_player_idx on public.player_events (player_id, created_at);

-- ---------------------------------------------------------------------
-- Triggers utilitaires
-- ---------------------------------------------------------------------
create function public.tg_touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger games_touch before update on public.games
  for each row execute function public.tg_touch_updated_at();

create function public.tg_bump_version() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end $$;

create trigger game_secrets_bump before update on public.game_secrets
  for each row execute function public.tg_bump_version();

-- Réinitialise le chrono de phase quand la phase publique change
create function public.tg_games_phase_clock() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.phase is distinct from old.phase then
    new.phase_started_at := now();
  end if;
  return new;
end $$;

create trigger games_phase_clock before update on public.games
  for each row execute function public.tg_games_phase_clock();

-- Vue MJ : joueurs + rôles. security_invoker => les RLS de l'appelant s'appliquent
-- (un joueur normal n'obtiendrait que SON rôle ; role = NULL pour les autres).
create view public.host_players_view with (security_invoker = true) as
  select p.id, p.game_id, p.seat, p.name, p.is_alive, p.is_connected, p.revealed_role,
         r.role, r.markers, r.lover_partner_id, r.state
  from public.players p
  left join public.player_roles r on r.player_id = p.id;
