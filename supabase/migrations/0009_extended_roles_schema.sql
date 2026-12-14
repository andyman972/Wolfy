-- =====================================================================
-- Wolfy — 0009 : nouveaux rôles (schéma uniquement)
-- Exécuter avant 0010_extended_roles_logic.sql.
-- =====================================================================

alter type public.role_type add value if not exists 'savior';
alter type public.role_type add value if not exists 'wild_child';
alter type public.role_type add value if not exists 'raven';

alter type public.engine_phase add value if not exists 'NIGHT_WILD_CHILD';
alter type public.engine_phase add value if not exists 'NIGHT_SAVIOR';
alter type public.engine_phase add value if not exists 'NIGHT_RAVEN';

alter type public.action_kind add value if not exists 'wild_child_model';
alter type public.action_kind add value if not exists 'savior_protect';
alter type public.action_kind add value if not exists 'raven_curse';
alter type public.action_kind add value if not exists 'raven_pass';

alter type public.marker_type add value if not exists 'raven';

alter table public.player_roles
  add column if not exists role_model_id uuid references public.players(id) on delete set null,
  add column if not exists last_protected_id uuid references public.players(id) on delete set null,
  add column if not exists is_protected boolean not null default false,
  add column if not exists has_raven_curse boolean not null default false,
  add column if not exists transformed_to_wolf boolean not null default false;

create index if not exists player_roles_model_idx on public.player_roles(role_model_id);

-- Conserve l'ancienne implémentation : 0010 l'appelle pour les phases inchangées.
alter function public.gm_advance_phase(uuid, boolean, uuid)
  rename to gm_advance_phase_legacy;
