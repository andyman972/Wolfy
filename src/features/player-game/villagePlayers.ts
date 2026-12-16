import type { VillagePlayer } from '../../components/VillageCampfire';
import { ROLE_PRESENTATION } from './presentation';
import type { PublicPlayer } from './types';

export function toVillagePlayers(players: PublicPlayer[]): VillagePlayer[] {
  return [...players]
    .sort((a, b) => a.seat - b.seat)
    .map((player) => {
      const role = !player.is_alive && player.revealed_role ? ROLE_PRESENTATION[player.revealed_role] : null;
      return {
        id: player.id,
        name: player.name,
        avatar: player.avatar_config,
        isAlive: player.is_alive,
        badge: role?.icon,
        badgeLabel: role?.name,
      };
    });
}
