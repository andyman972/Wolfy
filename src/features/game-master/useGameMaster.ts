import { useCallback, useEffect, useMemo, useState } from 'react';
import type { EnginePhase, GameContext, Marker, Role } from '../../engine/types';
import type { Game } from '../../hooks/useGameSession';
import { supabase } from '../../lib/supabase';
import type { ActionKind } from '../../types/actions';
import { PHASE_PRESENTATION } from './phasePresentation';
import type { GameAction, GameLog, GameSecret, HostPlayer } from './types';

const EMPTY_CONTEXT: GameContext = {
  round: 0,
  cycle: 'after_night',
  wolfVictimId: null,
  witchHealed: false,
  witchPoisonTargetId: null,
  pendingDeaths: [],
  hunterQueue: [],
  voteTally: {},
  voteLeaders: [],
  decoyStep: false,
  winner: null,
};

export function useGameMaster(game: Game) {
  const [secret, setSecret] = useState<GameSecret>({
    game_id: game.id,
    engine_phase: 'ROLE_REVEAL',
    context: EMPTY_CONTEXT,
    version: 0,
    updated_at: '',
  });
  const [players, setPlayers] = useState<HostPlayer[]>([]);
  const [actions, setActions] = useState<GameAction[]>([]);
  const [logs, setLogs] = useState<GameLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const [
      { data: secretData, error: secretError },
      { data: playerData, error: playerError },
      { data: actionData, error: actionError },
      { data: logData, error: logError },
    ] = await Promise.all([
      supabase.from('game_secrets').select('game_id,engine_phase,context,version,updated_at').eq('game_id', game.id).single<GameSecret>(),
      supabase.from('host_players_view').select('*').eq('game_id', game.id).order('seat').returns<HostPlayer[]>(),
      supabase.from('actions').select('*').eq('game_id', game.id).order('created_at', { ascending: false }).limit(100).returns<GameAction[]>(),
      supabase.from('game_logs').select('*').eq('game_id', game.id).order('id', { ascending: false }).limit(100).returns<GameLog[]>(),
    ]);
    if (secretError || playerError || actionError || logError) {
      throw secretError ?? playerError ?? actionError ?? logError;
    }
    if (secretData) setSecret(secretData);
    setPlayers(playerData ?? []);
    setActions(actionData ?? []);
    setLogs(logData ?? []);
  }, [game.id]);

  useEffect(() => {
    let disposed = false;
    void refresh()
      .catch((cause: unknown) => {
        if (!disposed) setError(masterError(cause));
      })
      .finally(() => {
        if (!disposed) setIsLoading(false);
      });

    const channel = supabase
      .channel(`game-master:${game.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'games', filter: `id=eq.${game.id}` }, () => void safeRefresh())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'game_secrets', filter: `game_id=eq.${game.id}` }, () => void safeRefresh())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'players', filter: `game_id=eq.${game.id}` }, () => void safeRefresh())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'player_roles', filter: `game_id=eq.${game.id}` }, () => void safeRefresh())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'actions', filter: `game_id=eq.${game.id}` }, () => void safeRefresh())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'game_logs', filter: `game_id=eq.${game.id}` }, () => void safeRefresh())
      .subscribe();

    async function safeRefresh() {
      try {
        await refresh();
      } catch (cause) {
        if (!disposed) setError(masterError(cause));
      }
    }

    return () => {
      disposed = true;
      void supabase.removeChannel(channel);
    };
  }, [game.id, refresh]);

  const run = useCallback(async (operation: () => Promise<unknown>) => {
    setIsTransitioning(true);
    setError(null);
    try {
      await operation();
      await refresh();
    } catch (cause) {
      setError(masterError(cause));
      throw cause;
    } finally {
      setIsTransitioning(false);
    }
  }, [refresh]);

  const advance = useCallback(async (force = false, targetId: string | null = null) => {
    await run(async () => {
      const { error: rpcError } = secret.engine_phase === 'ROLE_DISTRIBUTION'
        ? await supabase.rpc('gm_reveal_roles', { p_game: game.id })
        : await supabase.rpc('gm_advance_phase_guarded', {
            p_game: game.id,
            p_force: force,
            p_target: targetId,
            p_expected_version: secret.version,
          });
      if (rpcError) throw rpcError;
    }).catch(() => undefined);
  }, [game.id, run, secret.engine_phase, secret.version]);

  const setRole = useCallback(async (playerId: string, role: Role) => {
    await run(async () => {
      const { error: rpcError } = await supabase.rpc('gm_set_player_role', {
        p_game: game.id,
        p_player: playerId,
        p_role: role,
      });
      if (rpcError) throw rpcError;
    }).catch(() => undefined);
  }, [game.id, run]);

  const replay = useCallback(async () => {
    await run(async () => {
      const { error: rpcError } = await supabase.rpc('gm_replay_game', { p_game: game.id });
      if (rpcError) throw rpcError;
    }).catch(() => undefined);
  }, [game.id, run]);

  const setAlive = useCallback(async (playerId: string, alive: boolean) => {
    await run(async () => {
      const { error: rpcError } = await supabase.rpc('gm_set_player_alive', {
        p_game: game.id,
        p_player: playerId,
        p_alive: alive,
      });
      if (rpcError) throw rpcError;
    }).catch(() => undefined);
  }, [game.id, run]);

  const setLovers = useCallback(async (firstId: string, secondId: string | null) => {
    await run(async () => {
      const response = secondId
        ? await supabase.rpc('gm_set_lovers', { p_game: game.id, p_first: firstId, p_second: secondId })
        : await supabase.rpc('gm_clear_lovers', { p_game: game.id });
      if (response.error) throw response.error;
    }).catch(() => undefined);
  }, [game.id, run]);

  const manualAction = useCallback(async (actorId: string, kind: ActionKind, targetIds: string[]) => {
    await run(async () => {
      const { error: rpcError } = await supabase.rpc('gm_manual_action', {
        p_game: game.id,
        p_actor: actorId,
        p_kind: kind,
        p_targets: targetIds,
      });
      if (rpcError) throw rpcError;
    }).catch(() => undefined);
  }, [game.id, run]);

  const validateAction = useCallback(async (actionId: string, accepted: boolean) => {
    await run(async () => {
      const { error: rpcError } = await supabase.rpc('gm_validate_action', {
        p_action: actionId,
        p_accepted: accepted,
      });
      if (rpcError) throw rpcError;
    }).catch(() => undefined);
  }, [run]);

  const validateAllVotes = useCallback(async () => {
    await run(async () => {
      const { error: rpcError } = await supabase.rpc('gm_validate_all_votes', {
        p_game: game.id,
      });
      if (rpcError) throw rpcError;
    }).catch(() => undefined);
  }, [game.id, run]);

  const currentPresentation = PHASE_PRESENTATION[secret.engine_phase];
  const roundActions = useMemo(
    () => actions.filter((action) => action.round === game.round && action.step === secret.engine_phase),
    [actions, game.round, secret.engine_phase],
  );

  return {
    secret,
    players,
    actions,
    logs,
    roundActions,
    phase: secret.engine_phase,
    currentPresentation,
    isLoading,
    isTransitioning,
    error,
    advance,
    setRole,
    replay,
    setAlive,
    setLovers,
    manualAction,
    validateAction,
    validateAllVotes,
    clearError: () => setError(null),
  };
}

export function playerMarkers(player: HostPlayer): Marker[] {
  const markers = new Set(player.markers);
  if (!player.is_alive) markers.add('targeted');
  return [...markers];
}

export function roleName(role: Role): string {
  return {
    werewolf: 'Loup',
    seer: 'Voyante',
    witch: 'Sorcière',
    hunter: 'Chasseur',
    cupid: 'Cupidon',
    savior: 'Salvateur',
    wild_child: 'Enfant Sauvage',
    raven: 'Corbeau',
    villager: 'Villageois',
  }[role];
}

export function roleIcon(role: Role): string {
  return {
    werewolf: '🐺',
    seer: '🔮',
    witch: '🧪',
    hunter: '🏹',
    cupid: '💘',
    savior: '🛡️',
    wild_child: '🌿',
    raven: '🐦‍⬛',
    villager: '🏠',
  }[role];
}

export function phaseRoundLabel(phase: EnginePhase, round: number): string {
  const dayPhases: EnginePhase[] = ['DAY_DEBATE', 'VOTE', 'VOTE_RESOLUTION'];
  if (phase === 'ROLE_REVEAL') return 'Préparation';
  if (phase === 'GAME_OVER') return 'Fin de partie';
  return `${dayPhases.includes(phase) ? 'Jour' : 'Nuit'} ${Math.max(round, 1)}`;
}

export function actionSummary(action: GameAction, players: HostPlayer[]): string {
  const actor = players.find((player) => player.id === action.actor_id)?.name ?? 'Un joueur';
  const targets = action.target_ids
    .map((id) => players.find((player) => player.id === id)?.name)
    .filter((name): name is string => Boolean(name));
  const targetText = targets.join(' + ') || 'aucune cible';

  switch (action.kind) {
    case 'cupid_link': return `${actor} a uni ${targetText}.`;
    case 'wild_child_model': return `${actor} a choisi ${targetText} comme Modèle.`;
    case 'seer_probe': return `${actor} a sondé ${targetText}.`;
    case 'savior_protect': return `${actor} protège ${targetText}.`;
    case 'wolf_vote': return `${actor} désigne ${targetText}.`;
    case 'witch_heal': return `${actor} souhaite sauver la victime.`;
    case 'witch_kill': return `${actor} empoisonne ${targetText}.`;
    case 'witch_pass': return `${actor} passe son tour.`;
    case 'raven_curse': return `${actor} maudit ${targetText}.`;
    case 'raven_pass': return `${actor} ne maudit personne.`;
    case 'hunter_shoot': return `${actor} désigne ${targetText} avant de partir.`;
    case 'day_vote': return `${actor} vote contre ${targetText}.`;
  }
}

function masterError(cause: unknown): string {
  const message = cause instanceof Error ? cause.message : String(
    typeof cause === 'object' && cause !== null && 'message' in cause ? cause.message : cause,
  ).toLowerCase();
  if (message.includes('action_required')) return 'Une action est encore attendue. Validez-la, saisissez-la manuellement ou forcez le passage.';
  if (message.includes('phase_changed')) return 'La phase vient de changer. L’écran a été resynchronisé : vérifiez l’étape avant de continuer.';
  if (message.includes('action_not_found')) return 'Cette action n’existe plus ou a expiré.';
  if (message.includes('action_locked')) return 'Cette action a déjà été appliquée.';
  if (message.includes('invalid_targets')) return 'La sélection des joueurs est invalide.';
  if (message.includes('same_protection_forbidden')) return 'Le Salvateur ne peut pas protéger cette personne deux nuits de suite.';
  if (message.includes('roles_locked')) return 'Les cartes ont déjà été révélées : les rôles ne sont plus modifiables.';
  if (message.includes('invalid_role_counts')) return 'La répartition doit contenir 1 à 5 Loups et au plus un exemplaire de chaque rôle spécial.';
  if (message.includes('game_not_finished')) return 'La partie doit être terminée avant de rejouer.';
  if (message.includes('not_host')) return 'Votre session MJ n’est plus autorisée. Reconnectez-vous.';
  return 'La synchronisation a échoué. Vérifiez le réseau puis réessayez.';
}
