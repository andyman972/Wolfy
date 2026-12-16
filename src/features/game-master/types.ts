import type {
  ActionKind,
} from '../../types/actions';
import type { EnginePhase, GameContext, Marker, Role } from '../../engine/types';
import type { AvatarConfig } from '../../types/avatar';

export interface HostPlayer {
  id: string;
  game_id: string;
  seat: number;
  name: string;
  is_alive: boolean;
  is_connected: boolean;
  revealed_role: Role | null;
  role: Role;
  markers: Marker[];
  lover_partner_id: string | null;
  state: Record<string, unknown>;
  role_model_id: string | null;
  last_protected_id: string | null;
  is_protected: boolean;
  has_raven_curse: boolean;
  transformed_to_wolf: boolean;
  avatar_config?: AvatarConfig;
}

export interface GameSecret {
  game_id: string;
  engine_phase: EnginePhase;
  context: GameContext;
  version: number;
  updated_at: string;
}

export interface GameAction {
  id: string;
  game_id: string;
  round: number;
  step: EnginePhase;
  actor_id: string;
  kind: ActionKind;
  target_ids: string[];
  payload: Record<string, unknown>;
  status: 'pending' | 'validated' | 'rejected' | 'applied';
  created_at: string;
  resolved_at: string | null;
}

export interface GameLog {
  id: number;
  game_id: string;
  round: number;
  step: EnginePhase | null;
  visibility: 'public' | 'mj';
  kind: string;
  actor_id: string | null;
  payload: Record<string, unknown>;
  created_at: string;
}
