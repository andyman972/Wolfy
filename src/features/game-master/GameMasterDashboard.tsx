import { useState } from 'react';
import type { Game } from '../../hooks/useGameSession';
import { useGameMaster, roleIcon, roleName } from './useGameMaster';
import VillageCampfire from '../../components/VillageCampfire';
import type { VillagePlayer } from '../../components/VillageCampfire';
import GameMasterHeader from './GameMasterHeader';
import HistoryDrawer from './HistoryDrawer';
import ManualActionSheet from './ManualActionSheet';
import PhaseControls from './PhaseControls';
import PlayerGrid from './PlayerGrid';
import PlayerSheet from './PlayerSheet';
import VictoryScreen from './VictoryScreen';
import type { HostPlayer } from './types';
import { useGameAudio } from './useGameAudio';
import SoundboardDrawer from './SoundboardDrawer';
import { useNetworkStatus } from '../../hooks/useNetworkStatus';
import { useWakeLock } from '../../hooks/useWakeLock';

export default function GameMasterDashboard({
  game,
  onLeave,
}: {
  game: Game;
  onLeave: () => void;
}) {
  const master = useGameMaster(game);
  const audio = useGameAudio(master.phase);
  const online = useNetworkStatus();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [soundboardOpen, setSoundboardOpen] = useState(false);
  const [view, setView] = useState<'grid' | 'village'>('grid');
  const selectedPlayer = master.players.find((player) => player.id === selectedId) ?? null;
  const winner = game.winner ?? master.secret.context.winner;
  const wakeLockActive = useWakeLock(!winner);
  const voters = new Set(
    master.phase === 'VOTE'
      ? master.roundActions.filter((action) => action.kind === 'day_vote' && action.status !== 'rejected').map((action) => action.actor_id)
      : [],
  );
  const villagePlayers: VillagePlayer[] = [...master.players]
    .sort((a, b) => a.seat - b.seat)
    .map((player) => {
      const role = player.transformed_to_wolf ? 'werewolf' : player.role;
      return {
        id: player.id,
        name: player.name,
        avatar: player.avatar_config,
        isAlive: player.is_alive,
        hasVoted: voters.has(player.id),
        badge: roleIcon(role),
        badgeLabel: roleName(role),
      };
    });

  return (
    <div className="min-h-[100dvh] bg-ink text-white">
      {!online && (
        <div role="status" className="sticky top-0 z-[70] bg-amber-500 px-3 py-2 text-center text-xs font-black text-black">
          Hors ligne — les dernières données restent affichées, les actions seront possibles après reconnexion.
        </div>
      )}
      {wakeLockActive && <span className="sr-only">Écran maintenu allumé pour la partie.</span>}
      <GameMasterHeader
        phase={master.phase}
        round={Math.max(game.round, master.secret.context.round)}
        players={master.players}
        onOpenHistory={() => setHistoryOpen(true)}
        audio={audio}
        onOpenSoundboard={() => setSoundboardOpen(true)}
      />
      <button
        type="button"
        onClick={onLeave}
        className="fixed right-3 top-[max(4.8rem,calc(env(safe-area-inset-top)+4.2rem))] z-20 rounded-full bg-black/60 px-3 py-2 text-[0.65rem] font-bold text-white/35 backdrop-blur"
      >
        Quitter
      </button>

      <main className="mx-auto max-w-5xl px-3 pb-[18rem] pt-4 sm:px-4">
        {master.isLoading ? (
          <div className="grid min-h-[55dvh] place-items-center text-sm font-semibold text-white/40">Synchronisation de la table…</div>
        ) : winner ? (
          <VictoryScreen winner={winner} busy={master.isTransitioning} onReplay={master.replay} />
        ) : (
          <>
            <div className="mb-3 flex gap-1 rounded-2xl border border-white/10 bg-white/[0.035] p-1" role="group" aria-label="Mode d’affichage">
              {(['grid', 'village'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={view === mode}
                  onClick={() => setView(mode)}
                  className={`min-h-11 flex-1 rounded-xl text-xs font-black transition ${
                    view === mode ? 'bg-ember text-white' : 'text-white/45'
                  }`}
                >
                  {mode === 'grid' ? '▦ Vue Dieu' : '🔥 Village'}
                </button>
              ))}
            </div>
            {view === 'grid' ? (
              <PlayerGrid players={master.players} onSelect={(player: HostPlayer) => setSelectedId(player.id)} />
            ) : (
              <VillageCampfire
                players={villagePlayers}
                night={master.phase.startsWith('NIGHT')}
                selectedIds={selectedId ? [selectedId] : []}
                onSelect={setSelectedId}
              />
            )}
          </>
        )}
      </main>

      {!winner && (
        <PhaseControls
          phase={master.phase}
          players={master.players}
          actions={master.roundActions}
          busy={master.isTransitioning}
          error={master.error}
          onAdvance={(force = false) => master.advance(force)}
          onManual={() => setManualOpen(true)}
          onValidate={master.validateAction}
          onValidateAllVotes={master.validateAllVotes}
        />
      )}

      <PlayerSheet
        player={selectedPlayer}
        players={master.players}
        actions={master.actions}
        busy={master.isTransitioning}
        onClose={() => setSelectedId(null)}
        onSetAlive={master.setAlive}
        onSetLovers={master.setLovers}
        phase={master.phase}
        onSetRole={master.setRole}
      />
      <ManualActionSheet
        open={manualOpen}
        phase={master.phase}
        players={master.players}
        busy={master.isTransitioning}
        onClose={() => setManualOpen(false)}
        onSubmit={async (actorId, kind, targetIds) => {
          await master.manualAction(actorId, kind, targetIds);
          setManualOpen(false);
        }}
        onResolveVote={async (targetId) => {
          await master.advance(false, targetId);
          setManualOpen(false);
        }}
      />
      <HistoryDrawer
        open={historyOpen}
        logs={master.logs}
        players={master.players}
        onClose={() => setHistoryOpen(false)}
      />
      <SoundboardDrawer
        open={soundboardOpen}
        audio={audio}
        onClose={() => setSoundboardOpen(false)}
      />
    </div>
  );
}
