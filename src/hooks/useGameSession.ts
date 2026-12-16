import { useCallback, useEffect, useState } from 'react';
import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import type { PublicPhase, Team } from '../engine/types';
import {
  clearStoredSession,
  readStoredSession,
  storeSession,
  type StoredGameSession,
} from '../lib/sessionStorage';
import { supabase } from '../lib/supabase';
import { withAvatarFallback } from '../lib/avatarSupport';
import type { AvatarConfig } from '../types/avatar';

export type GameStatus = 'lobby' | 'running' | 'finished' | 'aborted';

export interface Game {
  id: string;
  code: string;
  status: GameStatus;
  phase: PublicPhase;
  round: number;
  winner: Team | null;
  settings: {
    max_players: number;
    min_players: number;
    role_counts?: RoleCounts;
  };
}

export interface LobbyPlayer {
  id: string;
  game_id: string;
  name: string;
  seat: number;
  is_alive: boolean;
  is_connected: boolean;
  avatar_config?: AvatarConfig;
}

export interface RoleCounts {
  werewolf: number;
  seer: number;
  witch: number;
  hunter: number;
  cupid: number;
  savior: number;
  wild_child: number;
  raven: number;
}

type Screen = 'restoring' | 'home' | 'lobby' | 'game';

interface CreateGameRpc {
  game_id: string;
  code: string;
  host_token: string;
}

interface JoinGameRpc {
  game_id: string;
  player_id: string;
  session_token: string;
}

interface ResumeGameRpc {
  game_id: string;
  player_id?: string;
}

const GAME_SELECT = 'id,code,status,phase,round,winner,settings';
const PLAYER_SELECT = 'id,game_id,name,seat,is_alive,is_connected';

export function useGameSession() {
  const [screen, setScreen] = useState<Screen>('restoring');
  const [session, setSession] = useState<StoredGameSession | null>(null);
  const [game, setGame] = useState<Game | null>(null);
  const [players, setPlayers] = useState<LobbyPlayer[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const activeGameId = game?.id ?? null;

  const setActiveSession = useCallback((value: StoredGameSession, currentGame: Game) => {
    storeSession(value);
    setSession(value);
    setGame(currentGame);
    setScreen(currentGame.status === 'lobby' ? 'lobby' : 'game');
    setError(null);
  }, []);

  const resetSession = useCallback((message: string | null = null) => {
    clearStoredSession();
    setSession(null);
    setGame(null);
    setPlayers([]);
    setScreen('home');
    setError(message);
  }, []);

  const leaveGame = useCallback(() => {
    resetSession();
  }, [resetSession]);

  const ensureAnonymousAuth = useCallback(async () => {
    const { data: existing, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;
    if (existing.session) return existing.session;

    const { data, error: signInError } = await supabase.auth.signInAnonymously();
    if (signInError) throw signInError;
    if (!data.session) throw new Error('anonymous_session_unavailable');
    return data.session;
  }, []);

  const fetchGame = useCallback(async (gameId: string): Promise<Game> => {
    const { data, error: fetchError } = await supabase
      .from('games')
      .select(GAME_SELECT)
      .eq('id', gameId)
      .single<Game>();
    if (fetchError || !data) throw fetchError ?? new Error('game_not_found');
    return data;
  }, []);

  const refreshPlayers = useCallback(async (gameId: string) => {
    const { data, error: listError } = await withAvatarFallback(
      (columns) => supabase
        .from('players')
        .select(columns)
        .eq('game_id', gameId)
        .order('seat', { ascending: true })
        .returns<LobbyPlayer[]>(),
      PLAYER_SELECT,
    );
    if (listError) throw listError;
    setPlayers(data ?? []);
  }, []);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const stored = readStoredSession();
        if (!stored) {
          if (!cancelled) setScreen('home');
          return;
        }

        await ensureAnonymousAuth();
        if (stored.isMaster) {
          const { error: resumeError } = await supabase.rpc('resume_host', {
            p_game: stored.gameId,
            p_token: stored.sessionToken,
          }).single<ResumeGameRpc>();
          if (resumeError) throw resumeError;
        } else {
          const { data, error: resumeError } = await supabase
            .rpc('rejoin_game', { p_token: stored.sessionToken })
            .single<ResumeGameRpc>();
          if (resumeError || !data) throw resumeError ?? new Error('invalid_token');
          if (data.player_id !== stored.playerId) throw new Error('invalid_session');
        }

        const currentGame = await fetchGame(stored.gameId);
        if (currentGame.status === 'finished' || currentGame.status === 'aborted') {
          if (!cancelled) resetSession('Cette partie est terminée.');
          return;
        }
        await refreshPlayers(stored.gameId);
        if (!cancelled) setActiveSession(stored, currentGame);
      } catch (cause) {
        if (!cancelled) resetSession(friendlyError(cause));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [ensureAnonymousAuth, fetchGame, refreshPlayers, resetSession, setActiveSession]);

  useEffect(() => {
    if (!session || !activeGameId) return;
    let disposed = false;

    const channel = supabase
      .channel(`game:${activeGameId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'games', filter: `id=eq.${activeGameId}` },
        (payload: RealtimePostgresChangesPayload<Game>) => {
          if (disposed || !('new' in payload) || !payload.new || typeof payload.new !== 'object' || !('id' in payload.new)) return;
          const updated = payload.new as Game;
          setGame(updated);
          setScreen(updated.status === 'lobby' ? 'lobby' : 'game');
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'players', filter: `game_id=eq.${activeGameId}` },
        (payload: RealtimePostgresChangesPayload<LobbyPlayer>) => {
          if (
            !disposed &&
            payload.eventType === 'DELETE' &&
            'id' in payload.old &&
            payload.old.id === session.playerId
          ) {
            resetSession('Vous avez été exclu de la partie par le Maître du Jeu.');
            return;
          }
          void refreshPlayers(activeGameId).catch((cause: unknown) => {
            if (!disposed) setError(friendlyError(cause));
          });
        },
      )
      .subscribe();

    void refreshPlayers(activeGameId).catch((cause: unknown) => {
      if (!disposed) setError(friendlyError(cause));
    });

    if (!session.isMaster) {
      void supabase.rpc('touch_player', { p_game: activeGameId });
    }

    return () => {
      disposed = true;
      void supabase.removeChannel(channel);
    };
  }, [activeGameId, refreshPlayers, resetSession, session]);

  const createGame = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      await ensureAnonymousAuth();
      const { data, error: createError } = await supabase.rpc('create_game').single<CreateGameRpc>();
      if (createError || !data) throw createError ?? new Error('create_failed');

      const stored: StoredGameSession = {
        version: 1,
        gameId: data.game_id,
        playerId: null,
        sessionToken: data.host_token,
        isMaster: true,
      };
      const currentGame = await fetchGame(data.game_id);
      await refreshPlayers(data.game_id);
      setActiveSession(stored, currentGame);
    } catch (cause) {
      setError(friendlyError(cause));
      throw cause;
    } finally {
      setIsBusy(false);
    }
  }, [ensureAnonymousAuth, fetchGame, refreshPlayers, setActiveSession]);

  const joinGame = useCallback(async (name: string, code: string) => {
    setBusy(true);
    setError(null);
    try {
      await ensureAnonymousAuth();
      const { data, error: joinError } = await supabase
        .rpc('join_game', { p_code: code, p_name: name.trim() })
        .single<JoinGameRpc>();
      if (joinError || !data) throw joinError ?? new Error('join_failed');

      const stored: StoredGameSession = {
        version: 1,
        gameId: data.game_id,
        playerId: data.player_id,
        sessionToken: data.session_token,
        isMaster: false,
      };
      const currentGame = await fetchGame(data.game_id);
      await refreshPlayers(data.game_id);
      setActiveSession(stored, currentGame);
    } catch (cause) {
      setError(friendlyError(cause));
      throw cause;
    } finally {
      setIsBusy(false);
    }
  }, [ensureAnonymousAuth, fetchGame, refreshPlayers, setActiveSession]);

  const removePlayer = useCallback(async (playerId: string) => {
    if (!session?.isMaster) return;
    setError(null);
    const { error: deleteError } = await supabase
      .from('players')
      .delete()
      .eq('id', playerId)
      .eq('game_id', session.gameId);
    if (deleteError) {
      setError(friendlyError(deleteError));
      return;
    }
    setPlayers((current) => current.filter((player) => player.id !== playerId));
  }, [session]);

  const startGame = useCallback(async (roleCounts: RoleCounts) => {
    if (!session?.isMaster || !game) return;
    setBusy(true);
    setError(null);
    try {
      const { error: startError } = await supabase.rpc('start_game', {
        p_game: session.gameId,
        p_role_counts: roleCounts,
      });
      if (startError) throw startError;
      const updated = await fetchGame(session.gameId);
      setGame(updated);
      setScreen('game');
    } catch (cause) {
      setError(friendlyError(cause));
    } finally {
      setIsBusy(false);
    }
  }, [fetchGame, game, session]);

  function setBusy(value: boolean) {
    setIsBusy(value);
  }

  return {
    screen,
    session,
    game,
    players,
    error,
    isBusy,
    createGame,
    joinGame,
    removePlayer,
    startGame,
    leaveGame,
  };
}

function friendlyError(cause: unknown): string {
  const raw = cause instanceof Error ? cause.message : typeof cause === 'object' && cause !== null && 'message' in cause
    ? String(cause.message)
    : String(cause);
  const normalized = raw.toLowerCase();

  if (normalized.includes('game_not_found')) return 'Code introuvable. Vérifiez les 4 lettres.';
  if (normalized.includes('name_taken')) return 'Prénom déjà pris dans cette partie.';
  if (normalized.includes('game_already_started')) return 'Partie déjà commencée.';
  if (normalized.includes('game_full')) return 'Cette partie est complète (20 joueurs maximum).';
  if (normalized.includes('invalid_name')) return 'Le prénom doit contenir entre 1 et 15 caractères.';
  if (normalized.includes('invalid_token') || normalized.includes('invalid_session')) {
    return 'Votre session a expiré. Rejoignez la partie avec son code.';
  }
  if (normalized.includes('not_enough_players')) return 'Au moins 4 joueurs sont nécessaires.';
  if (normalized.includes('invalid_role_counts')) return 'La répartition des rôles est invalide.';
  if (normalized.includes('not_host')) return 'Seul le Maître du Jeu peut effectuer cette action.';
  if (normalized.includes('host_cannot_play')) return 'Le Maître du Jeu ne peut pas rejoindre comme joueur.';
  if (normalized.includes('anonymous') || normalized.includes('configuration supabase')) {
    return 'Connexion Supabase indisponible. Vérifiez la configuration et l’authentification anonyme.';
  }
  return 'Une erreur réseau est survenue. Réessayez dans quelques instants.';
}
