import type { Game } from '../../hooks/useGameSession';
import { ROLE_PRESENTATION } from './presentation';
import type { PlayerIdentity } from './types';

export default function PlayerTopBar({
  game,
  player,
  cardVisible,
  onOpenCard,
  onLeave,
}: {
  game: Game;
  player: PlayerIdentity;
  cardVisible: boolean;
  onOpenCard: (visible: boolean) => void;
  onLeave: () => void;
}) {
  const role = player.role === null ? null : ROLE_PRESENTATION[player.role];

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-black/90 px-4 pb-3 pt-[max(0.65rem,env(safe-area-inset-top))] backdrop-blur">
      <div className="mx-auto max-w-lg">
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="truncate text-sm font-black text-white/85">{player.name}</span>
              <span className={`rounded-full px-2 py-0.5 text-[0.58rem] font-black uppercase ${
                player.isAlive ? 'bg-emerald-500/10 text-emerald-300/70' : 'bg-red-500/10 text-red-300/70'
              }`}>
                {player.isAlive ? 'Vivant' : '💀 Mort'}
              </span>
            </div>
            <p className="mt-0.5 text-[0.62rem] font-bold uppercase tracking-[0.12em] text-white/25">
              {publicPhaseLabel(game.phase, game.round)}
            </p>
          </div>
          <button type="button" onClick={onLeave} className="h-10 rounded-full px-3 text-[0.62rem] font-semibold text-white/20">Quitter</button>
        </div>

        <button
          type="button"
          disabled={!role}
          onClick={() => onOpenCard(!cardVisible)}
          className={`mt-2 flex min-h-11 w-full select-none items-center justify-center gap-2 rounded-2xl border px-3 text-xs font-bold transition ${
            cardVisible ? 'border-ember/30 bg-ember/10 text-amber-100' : 'border-white/[0.06] bg-white/[0.025] text-white/30'
          }`}
          aria-pressed={cardVisible}
          aria-label={cardVisible ? 'Masquer mon rôle' : 'Afficher mon rôle'}
        >
          <span aria-hidden>◉</span>
          {!role ? 'Le MJ prépare les cartes…' : cardVisible ? 'Masquer mon rôle' : 'Afficher mon rôle et sa description'}
        </button>
        {cardVisible && player.loverPartnerName && (
          <p className="mt-1 text-center text-[0.65rem] font-bold text-pink-200/75">❤️ Amoureux de {player.loverPartnerName}</p>
        )}
        <span className="sr-only">{cardVisible && role ? `${role.name}. ${role.description}` : ''}</span>
      </div>
    </header>
  );
}

function publicPhaseLabel(phase: Game['phase'], round: number) {
  const names: Record<Game['phase'], string> = {
    lobby: 'Salle d’attente',
    role_reveal: 'Révélation des cartes',
    night: `Nuit ${Math.max(round, 1)}`,
    dawn: `Aube ${Math.max(round, 1)}`,
    day: `Jour ${Math.max(round, 1)}`,
    vote: `Vote du Village · ${Math.max(round, 1)}`,
    hunter_shot: 'Dernier tir du Chasseur',
    game_over: 'Partie terminée',
  };
  return names[phase];
}
