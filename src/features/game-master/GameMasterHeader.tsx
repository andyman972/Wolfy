import type { EnginePhase } from '../../engine/types';
import { phaseRoundLabel } from './useGameMaster';
import { PHASE_PRESENTATION } from './phasePresentation';
import type { HostPlayer } from './types';
import type { GameAudio } from './useGameAudio';

export default function GameMasterHeader({
  phase,
  round,
  players,
  onOpenHistory,
  audio,
  onOpenSoundboard,
}: {
  phase: EnginePhase;
  round: number;
  players: HostPlayer[];
  onOpenHistory: () => void;
  audio: GameAudio;
  onOpenSoundboard: () => void;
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
          onClick={audio.toggleMuted}
          className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl border text-xl ${
            audio.muted ? 'border-red-400/20 bg-red-500/10 text-red-200' : 'border-white/10 bg-white/5 text-white/70'
          }`}
          aria-label={audio.muted ? 'Remettre le son' : 'Couper le son immédiatement'}
          title={audio.muted ? 'Remettre le son' : 'Mute urgence'}
        >
          {audio.muted ? '🔇' : '🔊'}
        </button>
        <div className="hidden w-20 sm:block">
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(audio.volume * 100)}
            onChange={(event) => audio.setVolume(Number(event.target.value) / 100)}
            className="h-1.5 w-full accent-orange-500"
            aria-label="Volume général"
          />
        </div>
        <button
          type="button"
          onClick={async () => {
            if (!audio.unlocked) await audio.unlock();
            onOpenSoundboard();
          }}
          className="relative grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-white/10 bg-white/5 text-xl text-white/70 transition hover:bg-white/10 hover:text-white"
          aria-label="Ouvrir la table sonore du MJ"
        >
          🎵
          {audio.loading && <span className="absolute right-1 top-1 h-2 w-2 animate-pulse rounded-full bg-amber-400" />}
        </button>
        <button
          type="button"
          onClick={onOpenHistory}
          className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-white/10 bg-white/5 text-xl text-white/70 transition hover:bg-white/10 hover:text-white"
          aria-label="Ouvrir l’historique de la partie"
        >
          ☰
        </button>
      </div>
      <div className="mx-auto mt-2 flex max-w-5xl items-center gap-2 sm:hidden">
        <span className="text-[0.6rem] font-black uppercase tracking-wide text-white/30">Volume</span>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(audio.volume * 100)}
          onChange={(event) => audio.setVolume(Number(event.target.value) / 100)}
          className="h-1.5 min-w-0 flex-1 accent-orange-500"
          aria-label="Volume général"
        />
        <output className="w-8 text-right text-[0.6rem] font-bold tabular-nums text-white/35">{Math.round(audio.volume * 100)}%</output>
      </div>
    </header>
  );
}
