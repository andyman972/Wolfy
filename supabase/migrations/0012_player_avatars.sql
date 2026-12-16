-- =====================================================================
-- Wolfy — 0012 : avatars publics personnalisables avant révélation
-- =====================================================================

alter table public.players
  add column if not exists avatar_config jsonb
  not null default jsonb_build_object(
    'skinTone', '#E9A879',
    'hairStyle', 'short',
    'hairColor', '#281C18',
    'eyes', 'happy',
    'accessory', 'none',
    'outfitColor', '#3B82F6',
    'bgColor', '#172554'
  );

alter table public.players
  drop constraint if exists players_avatar_config_shape;

alter table public.players
  add constraint players_avatar_config_shape
  check (
    avatar_config ?& array[
      'skinTone','hairStyle','hairColor','eyes','accessory','outfitColor','bgColor'
    ]
    and (
      avatar_config
      - 'skinTone'
      - 'hairStyle'
      - 'hairColor'
      - 'eyes'
      - 'accessory'
      - 'outfitColor'
      - 'bgColor'
    ) = '{}'::jsonb
    and pg_column_size(avatar_config) <= 768
    and avatar_config->>'skinTone' in ('#F6C7A8','#E9A879','#C77B4D','#8C4F36','#5A3328')
    and avatar_config->>'hairStyle' in ('short','bob','curly','long','bald','ponytail')
    and avatar_config->>'hairColor' in ('#281C18','#6B3E26','#D58A3A','#E8C86A','#A84432','#2B2935')
    and avatar_config->>'eyes' in ('happy','calm','wink','fierce','sleepy')
    and avatar_config->>'accessory' in ('none','glasses','scar','eyepatch','freckles','earring')
    and avatar_config->>'outfitColor' in ('#E4572E','#3B82F6','#22A06B','#8B5CF6','#D946EF','#D9A21B')
    and avatar_config->>'bgColor' in ('#172554','#3F1D5C','#12372A','#4A271B','#263238','#541B2A')
  );

-- Le champ est public mais ne peut être écrit que via cette RPC.
create or replace function public.update_my_avatar(p_room_id uuid, p_avatar jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_player public.players;
  v_phase public.engine_phase;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select p.* into v_player
  from public.players p
  where p.game_id = p_room_id
    and p.user_id = auth.uid()
  for update;
  if not found then
    raise exception 'not_in_game' using errcode = '42501';
  end if;

  select s.engine_phase into v_phase
  from public.game_secrets s
  where s.game_id = p_room_id;
  -- Édition possible pendant toute l'attribution : préparation puis révélation.
  if v_phase is null or v_phase not in ('ROLE_DISTRIBUTION', 'ROLE_REVEAL') then
    raise exception 'avatar_locked' using errcode = 'P0001';
  end if;
  if p_avatar is null or jsonb_typeof(p_avatar) <> 'object' then
    raise exception 'invalid_avatar' using errcode = 'P0001';
  end if;

  update public.players
  set avatar_config = p_avatar
  where id = v_player.id;

  return p_avatar;
end $$;

revoke execute on function public.update_my_avatar(uuid, jsonb) from public, anon;
grant execute on function public.update_my_avatar(uuid, jsonb) to authenticated;

-- Vue Dieu : l'avatar est ajouté en dernière colonne (compatible CREATE OR REPLACE).
create or replace view public.host_players_view with (security_invoker = true) as
  select p.id,p.game_id,p.seat,p.name,p.is_alive,p.is_connected,p.revealed_role,
         r.role,r.markers,r.lover_partner_id,r.state,
         r.role_model_id,r.last_protected_id,r.is_protected,r.has_raven_curse,r.transformed_to_wolf,
         p.avatar_config
  from public.players p
  left join public.player_roles r on r.player_id=p.id;

grant select on public.host_players_view to authenticated;

-- Les sélections de liste existantes continuent à fonctionner : avatar_config
-- est public comme le pseudo, mais le joueur ne peut pas le modifier directement.
grant select on public.players to authenticated;
