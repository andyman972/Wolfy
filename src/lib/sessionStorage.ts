export const SESSION_STORAGE_KEY = 'wolfy.session.v1';

export interface StoredGameSession {
  version: 1;
  gameId: string;
  playerId: string | null;
  sessionToken: string;
  isMaster: boolean;
}

export function readStoredSession(): StoredGameSession | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;

    const value: unknown = JSON.parse(raw);
    if (!isStoredGameSession(value)) {
      localStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }
    return value;
  } catch {
    localStorage.removeItem(SESSION_STORAGE_KEY);
    return null;
  }
}

export function storeSession(session: StoredGameSession): void {
  localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
}

export function clearStoredSession(): void {
  localStorage.removeItem(SESSION_STORAGE_KEY);
}

function isStoredGameSession(value: unknown): value is StoredGameSession {
  if (!value || typeof value !== 'object') return false;
  const session = value as Partial<StoredGameSession>;
  return (
    session.version === 1 &&
    typeof session.gameId === 'string' &&
    (typeof session.playerId === 'string' || session.playerId === null) &&
    typeof session.sessionToken === 'string' &&
    typeof session.isMaster === 'boolean' &&
    (session.isMaster ? session.playerId === null : session.playerId !== null)
  );
}
