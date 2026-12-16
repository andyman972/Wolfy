import { useCallback, useEffect, useState } from 'react';
import type { Game } from '../../hooks/useGameSession';
import DayScreen from './DayScreen';
import NightScreen from './NightScreen';
import PlayerTopBar from './PlayerTopBar';
import PlayerVictoryScreen from './PlayerVictoryScreen';
import SecretRoleCard from './SecretRoleCard';
import SpectatorNightScreen from './SpectatorNightScreen';
import VoteScreen from './VoteScreen';
import { ROLE_PRESENTATION } from './presentation';
import { usePlayerGame } from './usePlayerGame';
import { useNetworkStatus } from '../../hooks/useNetworkStatus';

export default function PlayerGameScreen({
  game,
  playerId,
  onLeave,
}: {
  game: Game;
  playerId: string;
  onLeave: () => void;
}) {
  const state = usePlayerGame(game, playerId);
  const [roleVisible, setRoleVisible] = useState(false);
  const [seerVisible, setSeerVisible] = useState(false);
  const revealRole = useCallback((visible: boolean) => setRoleVisible(visible), []);
  const { latestSeerResult, acknowledgeEvent } = state;
  const online = useNetworkStatus();
  const conversionEvent = state.events.find((event) => event.kind === 'info' && event.payload.conversion === 'werewolf');
  const ravenEvent = state.events.find((event) => event.kind === 'info' && event.payload.announcement === 'raven_cursed');

  useEffect(() => {
    if (!latestSeerResult) {
      setSeerVisible(false);
      return;
    }
    setSeerVisible(true);
    const timer = window.setTimeout(() => {
      setSeerVisible(false);
      void acknowledgeEvent(latestSeerResult.id);
    }, 5_000);
    return () => window.clearTimeout(timer);
  }, [acknowledgeEvent, latestSeerResult]);

  if (state.isLoading) {
    return (
      <div className="grid min-h-[100dvh] place-items-center bg-black text-sm font-semibold text-white/20">
        Synchronisation privée…
      </div>
    );
  }

  if (!state.snapshot) {
    return (
      <main className="flex min-h-[100dvh] flex-col items-center justify-center bg-black px-6 text-center">
        <span className="text-5xl opacity-30" aria-hidden>⚠️</span>
        <h1 className="mt-5 text-xl font-black text-white">Synchronisation impossible</h1>
        <p className="mt-3 max-w-sm text-sm leading-6 text-white/40">{state.error ?? 'Votre carte privée n’a pas pu être chargée.'}</p>
        <button type="button" onClick={() => void state.retry()} className="primary-button mt-6 max-w-xs">
          Réessayer
        </button>
        <button type="button" onClick={onLeave} className="mt-4 text-xs font-bold text-white/25">Quitter cette session</button>
      </main>
    );
  }

  const { snapshot } = state;
  const isNight = game.phase === 'night';
  const hunterActive = snapshot.turn.phase === 'HUNTER_SHOT' && snapshot.turn.isActive;

  return (
    <div className={`min-h-[100dvh] ${isNight || hunterActive ? 'bg-black' : 'bg-ink'} text-white`}>
      {!online && (
        <div role="status" className="sticky top-0 z-[70] bg-amber-500 px-3 py-2 text-center text-xs font-black text-black">
          Hors ligne — reconnexion automatique dès que le réseau revient.
        </div>
      )}
      <PlayerTopBar
        game={game}
        player={snapshot.player}
        cardVisible={roleVisible}
        onOpenCard={revealRole}
        onLeave={onLeave}
      />

      {state.error && (
        <div role="alert" className="mx-auto max-w-lg px-4 pt-3">
          <p className="rounded-xl border border-red-400/10 bg-red-500/[0.055] px-3 py-2 text-center text-xs text-red-200/55">{state.error}</p>
        </div>
      )}

      {game.winner ? (
        <PlayerVictoryScreen winner={game.winner} />
      ) : game.phase === 'lobby' ? (
        <RolePreparationScreen />
      ) : isNight || hunterActive ? (
        !snapshot.player.isAlive && !hunterActive ? (
          <SpectatorNightScreen game={game} />
        ) : (
          <NightScreen
            snapshot={snapshot}
            players={state.players}
            events={state.events}
            wolfVotes={state.wolfVotes}
            busy={state.isBusy}
            onAction={state.submitAction}
          />
        )
      ) : game.phase === 'vote' ? (
        <VoteScreen
          snapshot={snapshot}
          players={state.players}
          busy={state.isBusy}
          onVote={(targets) => state.submitAction('day_vote', targets)}
        />
      ) : (
        <DayScreen
          players={state.players}
          dawn={game.phase === 'dawn'}
          spectator={!snapshot.player.isAlive}
        />
      )}

      {roleVisible && snapshot.player.role && <SecretRoleCard player={snapshot.player} />}
      {seerVisible && state.latestSeerResult && (
        <SeerResult event={state.latestSeerResult} />
      )}
      {conversionEvent && <PrivateNotice title="Votre nature a changé" copy="Votre Modèle est mort. Vous rejoignez désormais la meute des Loups-Garous." icon="🐺" eventId={conversionEvent.id} onClose={acknowledgeEvent} />}
      {ravenEvent && <PrivateNotice title="Malédiction du Corbeau" copy={`${String(ravenEvent.payload.targetName ?? 'Un joueur')} commence le prochain vote avec deux voix contre lui.`} icon="🐦‍⬛" eventId={ravenEvent.id} onClose={acknowledgeEvent} />}
    </div>
  );
}

function PrivateNotice({
  title, copy, icon, eventId, onClose,
}: {
  title: string;
  copy: string;
  icon: string;
  eventId: string;
  onClose: (id: string) => Promise<void>;
}) {
  return (
    <div className="fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-[56] rounded-3xl border border-white/15 bg-[#151922]/95 p-4 text-center shadow-2xl backdrop-blur-xl">
      <span className="text-3xl" aria-hidden>{icon}</span>
      <h2 className="mt-2 text-lg font-black text-white">{title}</h2>
      <p className="mt-2 text-sm leading-5 text-white/55">{copy}</p>
      <button type="button" onClick={() => void onClose(eventId)} className="mt-4 min-h-11 w-full rounded-xl bg-white/10 text-xs font-black text-white/70">J’ai compris</button>
    </div>
  );
}

function RolePreparationScreen() {
  return (
    <main className="flex min-h-[calc(100dvh-7.5rem)] flex-col items-center justify-center px-6 text-center">
      <span className="text-6xl opacity-30" aria-hidden>🃏</span>
      <p className="eyebrow mt-6">Distribution en cours</p>
      <h1 className="mt-2 text-2xl font-black text-white">Le MJ prépare les cartes</h1>
      <p className="mt-3 max-w-xs text-sm leading-6 text-white/40">
        Gardez cet écran ouvert. Votre rôle sera révélé uniquement lorsque le MJ confirmera la distribution.
      </p>
    </main>
  );
}

function SeerResult({ event }: { event: (ReturnType<typeof usePlayerGame>)['latestSeerResult'] & object }) {
  const roleValue = String(event.payload.role ?? 'villager') as keyof typeof ROLE_PRESENTATION;
  const role = ROLE_PRESENTATION[roleValue] ?? ROLE_PRESENTATION.villager;
  return (
    <div className="fixed inset-0 z-[55] flex items-center justify-center bg-black/95 px-6 text-center">
      <div>
        <span className="text-7xl" aria-hidden>{role.icon}</span>
        <p className="mt-5 text-xs font-bold uppercase tracking-[0.2em] text-white/25">Vision — 5 secondes</p>
        <h2 className="mt-2 text-2xl font-black text-white/80">{String(event.payload.targetName ?? 'Ce joueur')}</h2>
        <p className={`mt-2 text-xl font-black ${role.color}`}>{role.name}</p>
      </div>
    </div>
  );
}
