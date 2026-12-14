import type { EnginePhase } from '../../engine/types';
import { phaseRoundLabel } from './useGameMaster';
import { PHASE_PRESENTATION } from './phasePresentation';
import type { HostPlayer } from './types';

export default function GameMasterHeader({
  phase,
  round,
  players,
  onOpenHistory,
}: {
  phase: EnginePhase;
  round: number;
  players: HostPlayer[];
  onOpenHistory: () => void;
}) {
  const alive = players.filter((player) => player.is_alive).length;
  const wolves = players.filter((player) => player.is_alive && (player.role === 'werewolf' || player.transformed_to_wolf)).length;
  const presentation = PHASE_PRESENTATION[phase];

  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-ink/90 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-xl">
      <div className="mx-auto flex max-w-5xl items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-ember/15 px-2.5 py-1 text-[0.65rem] font-black uppercase tracking-wider text-ember">
              {phaseRoundLabel(phase, round)}
            </span>
            <span className="truncate text-xs font-bold uppercase tracking-wide text-white/45">{presentation.title}</span>
          </div>
          <div className="mt-2 flex items-center gap-2 text-sm font-bold">
            <span className="text-white">{alive} Vivants</span>
            <span className="text-white/20">|</span>
            <span className="text-red-300">{wolves} Loup{wolves > 1 ? 's' : ''} restant{wolves > 1 ? 's' : ''}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenHistory}
          className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-white/10 bg-white/5 text-xl text-white/70 transition hover:bg-white/10 hover:text-white"
          aria-label="Ouvrir l’historique de la partie"
        >
          ☰
        </button>
      </div>
    </header>
  );
}
