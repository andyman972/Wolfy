import { useEffect, useState } from 'react';

type WakeLock = {
  release: () => Promise<void>;
  addEventListener: (type: 'release', listener: () => void) => void;
};

type WakeLockNavigator = Navigator & {
  wakeLock?: { request: (type: 'screen') => Promise<WakeLock> };
};

export function useWakeLock(enabled: boolean) {
  const [active, setActive] = useState(false);

  useEffect(() => {
    let lock: WakeLock | null = null;
    let disposed = false;

    async function acquire() {
      if (!enabled || document.visibilityState !== 'visible') return;
      const wakeLock = (navigator as WakeLockNavigator).wakeLock;
      if (!wakeLock) return;
      try {
        lock = await wakeLock.request('screen');
        if (disposed) {
          await lock.release();
          return;
        }
        setActive(true);
        lock.addEventListener('release', () => {
          if (!disposed) setActive(false);
        });
      } catch {
        setActive(false);
      }
    }

    void acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', acquire);
      void lock?.release();
    };
  }, [enabled]);

  return active;
}
