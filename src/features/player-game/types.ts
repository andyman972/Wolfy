import type { EnginePhase, Marker, Role } from '../../engine/types';
import type { AvatarConfig } from '../../types/avatar';

export interface PlayerIdentity {
  id: string;
  name: string;
  seat: number;
  isAlive: boolean;
  role: Role | null;
  originalRole: Role | null;
  markers: Marker[];
  loverPartnerId: string | null;
  loverPartnerName: string | null;
  state: {
    life_potion_used?: boolean;
    death_potion_used?: boolean;
  };
  roleModelId: string | null;
  roleModelName: string | null;
  transformedToWolf: boolean;
  lastProtectedId: string | null;
}

export interface PlayerTurn {
  phase: EnginePhase;
  isActive: boolean;
  wolfMates: Array<{ id: string; name: string }>;
  witchVictim: { id: string; name: string } | null;
  lastProtectedId: string | null;
}

export interface PlayerSnapshot {
  player: PlayerIdentity;
  turn: PlayerTurn;
  vote: {
    recorded: number;
    eligible: number;
  };
}

export interface PlayerEvent {
  id: string;
  game_id: string;
  player_id: string;
  kind: 'role_card' | 'wake_up' | 'sleep' | 'wolf_pack' | 'seer_result' | 'witch_prompt' | 'cupid_confirm' | 'lover_notice' | 'death_card' | 'hunter_prompt' | 'vote_open' | 'info';
  payload: Record<string, unknown>;
  created_at: string;
  consumed_at: string | null;
}

export interface PublicPlayer {
  id: string;
  name: string;
  seat: number;
  is_alive: boolean;
  is_connected: boolean;
  revealed_role: Role | null;
  avatar_config?: AvatarConfig;
}

export interface WolfVote {
  id: string;
  actor_id: string;
  target_ids: string[];
  status: 'pending' | 'validated' | 'rejected' | 'applied';
}
