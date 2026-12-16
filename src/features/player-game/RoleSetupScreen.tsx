import AvatarCustomizer from '../../components/AvatarCustomizer';
import PlayerAvatar from '../../components/PlayerAvatar';
import { DEFAULT_AVATAR_CONFIG } from '../../types/avatar';
import type { Game } from '../../hooks/useGameSession';
import { ROLE_PRESENTATION } from './presentation';
import type { PlayerIdentity, PublicPlayer } from './types';

/**
 * Écran d'attribution : avatar modifiable pendant la préparation (rôle encore
 * caché par la RLS) puis à côté de la carte une fois les rôles révélés.
 */
export default function RoleSetupScreen({
  game,
  player,
  players,
}: {
  game: Game;
  player: PlayerIdentity;
  players: PublicPlayer[];
}) {
  const self = players.find((candidate) => candidate.id === player.id);
  const role = player.role ? ROLE_PRESENTATION[player.role] : null;

  return (
    <main className="mx-auto min-h-[calc(100dvh-7.5rem)] w-full max-w-lg px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-5">
      <p className="eyebrow">{role ? 'Vos cartes sont distribuées' : 'Distribution en cours'}</p>
      <h1 className="mt-2 text-2xl font-black text-white">{role ? 'Découvrez votre rôle' : 'Le MJ prépare les cartes'}</h1>

      <section
        className={`mt-4 rounded-[2rem] border p-5 text-center ${
          role ? 'border-white/15 bg-gradient-to-b from-white/[0.08] to-white/[0.025]' : 'border-white/[0.08] bg-white/[0.02]'
        }`}
        aria-live="polite"
      >
        {role ? (
          <>
            <div className={`text-6xl ${role.color}`} aria-hidden>{role.icon}</div>
            <h2 className={`mt-3 text-2xl font-black ${role.color}`}>{role.name}</h2>
            <p className="mt-2 text-sm leading-6 text-white/65">{role.description}</p>
            {player.loverPartnerName && (
              <p className="mt-3 rounded-2xl border border-pink-400/20 bg-pink-500/10 px-3 py-2 text-sm font-bold text-pink-200">
                ❤️ Vous êtes lié(e) à {player.loverPartnerName}
              </p>
            )}
          </>
        ) : (
          <div className="flex items-center gap-4 text-left">
            <span className="text-5xl opacity-40" aria-hidden>🃏</span>
            <p className="text-sm leading-6 text-white/45">
              Gardez cet écran ouvert. Votre rôle sera révélé uniquement lorsque le MJ confirmera la distribution.
              En attendant, créez votre personnage !
            </p>
          </div>
        )}
      </section>

      <div className="mt-4">
        {self ? (
          <AvatarCustomizer
            gameId={game.id}
            initial={self.avatar_config ?? DEFAULT_AVATAR_CONFIG}
            playerName={player.name}
          />
        ) : (
          <div className="grid place-items-center rounded-3xl border border-white/10 p-6">
            <PlayerAvatar size="md" label={player.name} />
          </div>
        )}
      </div>
    </main>
  );
}
