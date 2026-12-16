import type { AvatarConfig } from '../types/avatar';
import { isAvatarConfig } from '../types/avatar';

let avatarColumnAvailable = true;

/**
 * Exécute une requête avec la colonne `avatar_config`, puis la rejoue sans elle
 * si la migration 0012 n'est pas encore installée : le jeu reste jouable.
 */
export async function withAvatarFallback<T extends { error: { message: string } | null }>(
  run: (columns: string) => PromiseLike<T>,
  baseColumns: string,
): Promise<T> {
  if (avatarColumnAvailable) {
    const result = await run(`${baseColumns},avatar_config`);
    if (!result.error?.message.includes('avatar_config')) return result;
    avatarColumnAvailable = false;
  }
  return run(baseColumns);
}

export function readAvatar(value: unknown): AvatarConfig | undefined {
  return isAvatarConfig(value) ? value : undefined;
}

export type AvatarSaveError = 'locked' | 'invalid' | 'missing_migration' | 'network';

export function classifyAvatarError(cause: unknown): AvatarSaveError {
  const message = (
    cause instanceof Error
      ? cause.message
      : typeof cause === 'object' && cause !== null && 'message' in cause
        ? String(cause.message)
        : String(cause)
  ).toLowerCase();
  const code = typeof cause === 'object' && cause !== null && 'code' in cause ? String(cause.code) : '';
  if (message.includes('avatar_locked')) return 'locked';
  if (message.includes('invalid_avatar') || code === '23514') return 'invalid';
  if (code === 'PGRST202' || code === '42883' || message.includes('update_my_avatar')) return 'missing_migration';
  return 'network';
}

export const AVATAR_ERROR_COPY: Record<AvatarSaveError, string> = {
  locked: 'Le MJ a lancé la partie : votre avatar est figé.',
  invalid: 'Cet avatar n’est pas valide.',
  missing_migration: 'Migration Supabase 0012 manquante : exécutez 0012_player_avatars.sql.',
  network: 'Connexion instable, nouvelle tentative possible.',
};
