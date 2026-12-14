import type { Game } from '../../hooks/useGameSession';

export default function SpectatorNightScreen({ game }: { game: Game }) {
  return (
    <main className="flex min-h-[calc(100dvh-7.5rem)] flex-col items-center justify-center bg-black px-6 text-center">
      <span className="text-5xl opacity-20 grayscale" aria-hidden>🌙</span>
      <p className="mt-6 text-sm font-bold text-white/20">Vous êtes éliminé(e)</p>
      <p className="mt-2 max-w-xs text-xs leading-5 text-white/[0.12]">
        Le village continue sa nuit {Math.max(game.round, 1)}. Aucun rôle de survivant ne peut être consulté.
      </p>
    </main>
  );
}
