import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Game } from '../../hooks/useGameSession';
import type { ActionKind } from '../../types/actions';
import { supabase } from '../../lib/supabase';
import { withAvatarFallback } from '../../lib/avatarSupport';
import type { PlayerEvent, PlayerSnapshot, PublicPlayer, WolfVote } from './types';
import type { EnginePhase, Marker, Role } from '../../engine/types';

const INITIAL_PLAYERS: PublicPlayer[] = [];

export function usePlayerGame(game: Game, playerId: string) {
  const [snapshot, setSnapshot] = useState<PlayerSnapshot | null>(null);
  const [players, setPlayers] = useState<PublicPlayer[]>(INITIAL_PLAYERS);
  const [events, setEvents] = useState<PlayerEvent[]>([]);
  const [wolfVotes, setWolfVotes] = useState<WolfVote[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const snapshotResult = await withTimeout(
      supabase.rpc('player_game_snapshot', { p_game: game.id }).single<PlayerSnapshot>(),
      8_000,
    );
    const [
      { data: playerData, error: playerError },
      { data: eventData, error: eventError },
      { data: actionData, error: actionError },
    ] = await Promise.all([
      withAvatarFallback(
        (columns) => supabase.from('players').select(columns).eq('game_id', game.id).order('seat').returns<PublicPlayer[]>(),
        'id,name,seat,is_alive,is_connected,revealed_role',
      ),
      supabase.from('player_events').select('*').eq('game_id', game.id).eq('player_id', playerId).is('consumed_at', null).order('created_at', { ascending: false }).limit(30).returns<PlayerEvent[]>(),
      supabase.from('actions').select('id,actor_id,target_ids,status').eq('game_id', game.id).eq('round', game.round).eq('kind', 'wolf_vote').in('status', ['pending', 'validated']).returns<WolfVote[]>(),
    ]);
    if (playerError || eventError || (actionError && !actionError.message.includes('permission'))) {
      throw playerError ?? eventError ?? actionError;
    }

    if (snapshotResult.error || !snapshotResult.data) {
      const fallback = await buildOwnRoleFallback(
        { id: game.id, phase: game.phase },
        playerId,
        playerData ?? [],
        eventData ?? [],
      );
      if (!fallback) throw snapshotResult.error ?? new Error('snapshot_unavailable');
      setSnapshot(fallback);
      if (isMissingSnapshotRpc(snapshotResult.error)) {
        setError('Migration Supabase 0006 manquante : votre rôle est chargé, mais la synchronisation complète des actions nécessite d’exécuter supabase/migrations/0006_player_snapshot.sql.');
      }
    } else {
      setSnapshot(snapshotResult.data);
      setError(null);
    }
    setPlayers(playerData ?? []);
    setEvents(eventData ?? []);
    setWolfVotes(actionData ?? []);
  }, [game.id, game.phase, game.round, playerId]);

  useEffect(() => {
    let disposed = false;
    void refresh()
      .catch((cause: unknown) => {
        if (!disposed) setError(playerError(cause));
      })
      .finally(() => {
        if (!disposed) setIsLoading(false);
      });

    const channel = supabase
      .channel(`player:${game.id}:${playerId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'games', filter: `id=eq.${game.id}` }, () => void safeRefresh())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'players', filter: `game_id=eq.${game.id}` }, () => void safeRefresh())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'player_roles', filter: `player_id=eq.${playerId}` }, () => void safeRefresh())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'player_events', filter: `player_id=eq.${playerId}` }, () => void safeRefresh())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'actions', filter: `game_id=eq.${game.id}` }, () => void safeRefresh())
      .subscribe();

    async function safeRefresh() {
      try {
        await refresh();
      } catch (cause) {
        if (!disposed) setError(playerError(cause));
      }
    }

    void supabase.rpc('touch_player', { p_game: game.id });
    const heartbeat = window.setInterval(() => void supabase.rpc('touch_player', { p_game: game.id }), 30_000);
    // Les bulletins d'autrui restent invisibles sous RLS. Un rafraîchissement
    // agrégé met toutefois à jour le compteur de participation sans les révéler.
    const voteCount = game.phase === 'vote'
      ? window.setInterval(() => void safeRefresh(), 3_000)
      : null;

    return () => {
      disposed = true;
      window.clearInterval(heartbeat);
      if (voteCount !== null) window.clearInterval(voteCount);
      void supabase.removeChannel(channel);
    };
  }, [game.id, game.phase, playerId, refresh]);

  const latestSeerResult = useMemo(
    () => events.find((event) => event.kind === 'seer_result') ?? null,
    [events],
  );

  const submitAction = useCallback(async (kind: ActionKind, targetIds: string[] = []) => {
    setIsBusy(true);
    setError(null);
    try {
      const { error: actionError } = await supabase.rpc('submit_action', {
        p_game: game.id,
        p_kind: kind,
        p_targets: targetIds,
      });
      if (actionError) throw actionError;
      await refresh();
    } catch (cause) {
      setError(playerError(cause));
      return false;
    } finally {
      setIsBusy(false);
    }
    return true;
  }, [game.id, refresh]);

  const acknowledgeEvent = useCallback(async (eventId: string) => {
    const { error: ackError } = await supabase.rpc('ack_event', { p_event: eventId });
    if (ackError) {
      setError(playerError(ackError));
      return;
    }
    setEvents((current) => current.filter((event) => event.id !== eventId));
  }, []);

  const retry = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      await refresh();
    } catch (cause) {
      setError(playerError(cause));
    } finally {
      setIsLoading(false);
    }
  }, [refresh]);

  return {
    snapshot,
    players,
    events,
    wolfVotes,
    latestSeerResult,
    isLoading,
    isBusy,
    error,
    submitAction,
    acknowledgeEvent,
    refresh,
    retry,
  };
}

function playerError(cause: unknown): string {
  const raw = cause instanceof Error
    ? cause.message
    : typeof cause === 'object' && cause !== null && 'message' in cause
      ? String(cause.message)
      : String(cause);
  const message = raw.toLowerCase();
  if (message.includes('timeout')) return 'La synchronisation Supabase ne répond pas. Vérifiez la connexion puis réessayez.';
  if (isMissingSnapshotRpc(cause)) {
    return 'La migration 0006 n’est pas installée sur Supabase. Exécutez 0006_player_snapshot.sql puis réessayez.';
  }
  if (message.includes('potion_used')) return 'Cette potion a déjà été utilisée.';
  if (message.includes('wrong_phase')) return 'Le Maître du Jeu a déjà changé de phase.';
  if (message.includes('player_dead')) return 'Un joueur éliminé ne peut plus agir.';
  if (message.includes('same_protection_forbidden')) return 'Le Salvateur ne peut pas protéger la même personne deux nuits de suite.';
  if (message.includes('invalid_targets')) return 'Cette sélection n’est pas valide.';
  if (message.includes('action_locked')) return 'Votre action a déjà été validée par le MJ.';
  if (message.includes('not_in_game')) return 'Votre session n’appartient plus à cette partie.';
  return 'Connexion interrompue. L’écran se resynchronise automatiquement.';
}

async function buildOwnRoleFallback(
  game: Pick<Game, 'id' | 'phase'>,
  playerId: string,
  players: PublicPlayer[],
  events: PlayerEvent[],
): Promise<PlayerSnapshot | null> {
  const { data, error } = await supabase
    .from('player_roles')
    .select('role,markers,lover_partner_id,state,role_model_id,last_protected_id,transformed_to_wolf')
    .eq('game_id', game.id)
    .eq('player_id', playerId)
    .single<{
      role: Role;
      markers: Marker[];
      lover_partner_id: string | null;
      state: Record<string, unknown>;
      role_model_id: string | null;
      last_protected_id: string | null;
      transformed_to_wolf: boolean;
    }>();
  if (error || !data) return null;

  const self = players.find((player) => player.id === playerId);
  if (!self) return null;
  const partner = players.find((player) => player.id === data.lover_partner_id);
  const activeEvent = events.find((event) =>
    event.kind === 'wake_up' ||
    event.kind === 'wolf_pack' ||
    event.kind === 'witch_prompt' ||
    event.kind === 'hunter_prompt' ||
    event.kind === 'sleep',
  );
  const eventPhase = String(activeEvent?.payload.phase ?? '');
  const phase = isEnginePhase(eventPhase) ? eventPhase : fallbackPhase(game);
  const witchVictimId = typeof activeEvent?.payload.victimId === 'string' ? activeEvent.payload.victimId : null;
  const witchVictim = players.find((player) => player.id === witchVictimId);

  return {
    player: {
      id: self.id,
      name: self.name,
      seat: self.seat,
      isAlive: self.is_alive,
      role: data.transformed_to_wolf && data.role === 'wild_child' ? 'werewolf' : data.role,
      originalRole: data.role,
      markers: data.markers,
      loverPartnerId: data.lover_partner_id,
      loverPartnerName: partner?.name ?? null,
      state: data.state,
      roleModelId: data.role_model_id,
      roleModelName: players.find((player) => player.id === data.role_model_id)?.name ?? null,
      transformedToWolf: data.transformed_to_wolf,
      lastProtectedId: data.last_protected_id,
    },
    turn: {
      phase,
      isActive: Boolean(activeEvent && activeEvent.kind !== 'sleep' && self.is_alive),
      wolfMates: [],
      witchVictim: witchVictim ? { id: witchVictim.id, name: witchVictim.name } : null,
      lastProtectedId: data.last_protected_id,
    },
    vote: {
      recorded: 0,
      eligible: players.filter((player) => player.is_alive).length,
    },
  };
}

function fallbackPhase(game: Pick<Game, 'phase'>): EnginePhase {
  return ({
    lobby: 'LOBBY',
    role_reveal: 'ROLE_REVEAL',
    night: 'NIGHT_FALL',
    dawn: 'DEATH_REVEAL',
    day: 'DAY_DEBATE',
    vote: 'VOTE',
    hunter_shot: 'HUNTER_SHOT',
    game_over: 'GAME_OVER',
  } satisfies Record<Game['phase'], EnginePhase>)[game.phase];
}

function isEnginePhase(value: string): value is EnginePhase {
  return [
    'LOBBY', 'ROLE_DISTRIBUTION', 'ROLE_REVEAL', 'NIGHT_FALL', 'NIGHT_CUPID',
    'NIGHT_SEER', 'NIGHT_WEREWOLVES', 'NIGHT_WITCH', 'DAWN_RESOLUTION',
    'DEATH_REVEAL', 'HUNTER_SHOT', 'DAY_DEBATE', 'VOTE', 'VOTE_RESOLUTION',
    'VICTORY_CHECK', 'GAME_OVER',
  ].includes(value);
}

function isMissingSnapshotRpc(cause: unknown): boolean {
  const code = typeof cause === 'object' && cause !== null && 'code' in cause ? String(cause.code) : '';
  const message = cause instanceof Error
    ? cause.message
    : typeof cause === 'object' && cause !== null && 'message' in cause
      ? String(cause.message)
      : String(cause);
  return code === '42883' || code === 'PGRST202' || message.toLowerCase().includes('player_game_snapshot');
}

async function withTimeout<T>(promise: PromiseLike<T>, milliseconds: number): Promise<T> {
  let timer: number | undefined;
  try {
    return await Promise.race([
      Promise.resolve(promise),
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error('sync_timeout')), milliseconds);
      }),
    ]);
  } finally {
    if (timer !== undefined) window.clearTimeout(timer);
  }
}
