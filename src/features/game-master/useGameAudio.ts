import { useCallback, useEffect, useRef, useState } from 'react';
import type { EnginePhase } from '../../engine/types';

export type SoundEffectId =
  | 'wolf-howl'
  | 'rooster'
  | 'death-bell'
  | 'potion-bubbles'
  | 'seer-chime'
  | 'gunshot'
  | 'debate-tick';

export const SOUND_EFFECTS: Array<{
  id: SoundEffectId;
  label: string;
  icon: string;
  file: string;
  hint: string;
}> = [
  { id: 'wolf-howl', label: 'Hurlement', icon: '🐺', file: '/sounds/wolf-howl.wav', hint: 'Réveil des Loups' },
  { id: 'rooster', label: 'Coq', icon: '🐓', file: '/sounds/rooster.wav', hint: 'Lever du soleil' },
  { id: 'death-bell', label: 'Glas funèbre', icon: '💀', file: '/sounds/death-bell.wav', hint: 'Annonce d’une mort' },
  { id: 'potion-bubbles', label: 'Potion', icon: '🧪', file: '/sounds/potion-bubbles.wav', hint: 'Tour de la Sorcière' },
  { id: 'seer-chime', label: 'Carillon', icon: '🔮', file: '/sounds/seer-chime.wav', hint: 'Tour de la Voyante' },
  { id: 'gunshot', label: 'Coup de feu', icon: '🔫', file: '/sounds/gunshot.wav', hint: 'Tir du Chasseur' },
];

const TRACKS = {
  night: '/sounds/night-ambience.wav',
  day: '/sounds/day-ambience.wav',
  mask: '/sounds/table-masking.wav',
} as const;
const AUDIO_SETTINGS_KEY = 'wolfy.audio.v1';

interface AudioSettings {
  volume: number;
  muted: boolean;
  maskingEnabled: boolean;
}

type Track = keyof typeof TRACKS;
type AudioWindow = Window & { webkitAudioContext?: typeof AudioContext };

let sharedContext: AudioContext | null = null;
let primed = false;

/** À appeler depuis le clic "Lancer la partie" afin de bénéficier du geste utilisateur. */
export async function primeGameAudio(): Promise<boolean> {
  try {
    const AudioContextClass = window.AudioContext ?? (window as AudioWindow).webkitAudioContext;
    if (!AudioContextClass) return false;
    sharedContext ??= new AudioContextClass();
    if (sharedContext.state === 'suspended') await sharedContext.resume();
    primed = sharedContext.state === 'running';
    return primed;
  } catch {
    return false;
  }
}

export interface GameAudio {
  unlocked: boolean;
  loading: boolean;
  muted: boolean;
  volume: number;
  maskingEnabled: boolean;
  activeAmbience: 'night' | 'day' | null;
  countdown: number | null;
  error: string | null;
  unlock: () => Promise<boolean>;
  setVolume: (value: number) => void;
  toggleMuted: () => void;
  setMaskingEnabled: (enabled: boolean) => void;
  playEffect: (id: SoundEffectId) => Promise<void>;
  startDebateCountdown: () => Promise<void>;
  stopDebateCountdown: () => void;
  retry: () => Promise<void>;
  stopAll: () => void;
}

export function useGameAudio(phase: EnginePhase): GameAudio {
  const storedSettings = readAudioSettings();
  const [unlocked, setUnlocked] = useState(primed);
  const [loading, setLoading] = useState(false);
  const [muted, setMuted] = useState(storedSettings.muted);
  const [volume, setVolumeState] = useState(storedSettings.volume);
  const [maskingEnabled, setMaskingEnabledState] = useState(storedSettings.maskingEnabled);
  const [activeAmbience, setActiveAmbience] = useState<'night' | 'day' | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const tracks = useRef(new Map<Track, HTMLAudioElement>());
  const activeEffects = useRef(new Set<HTMLAudioElement>());
  const baseVolumes = useRef(new WeakMap<HTMLAudioElement, number>());
  const fades = useRef(new WeakMap<HTMLAudioElement, number>());
  const activeTrack = useRef<'night' | 'day' | null>(null);
  const phaseRef = useRef(phase);
  const volumeRef = useRef(volume);
  const mutedRef = useRef(muted);
  const unlockedRef = useRef(unlocked);
  const pendingAmbience = useRef<'night' | 'day' | null>(null);
  const countdownTimer = useRef<number | null>(null);
  const countdownToken = useRef(0);

  phaseRef.current = phase;
  volumeRef.current = volume;
  mutedRef.current = muted;
  unlockedRef.current = unlocked;

  const syncElementVolume = useCallback((audio: HTMLAudioElement) => {
    const base = baseVolumes.current.get(audio) ?? 0;
    audio.volume = clamp(base * (mutedRef.current ? 0 : volumeRef.current));
  }, []);

  const getTrack = useCallback((track: Track) => {
    const existing = tracks.current.get(track);
    if (existing) return existing;
    const audio = new Audio(TRACKS[track]);
    audio.preload = 'auto';
    audio.loop = true;
    audio.dataset.track = track;
    baseVolumes.current.set(audio, 0);
    audio.addEventListener('error', () => {
      setError(`Impossible de charger ${fileName(TRACKS[track])}. Vérifiez /public/sounds/.`);
      setLoading(false);
    });
    tracks.current.set(track, audio);
    return audio;
  }, []);

  const fade = useCallback(async (
    audio: HTMLAudioElement,
    target: number,
    milliseconds: number,
    pauseAtEnd = false,
  ) => {
    const token = (fades.current.get(audio) ?? 0) + 1;
    fades.current.set(audio, token);
    const from = baseVolumes.current.get(audio) ?? 0;
    const started = performance.now();

    await new Promise<void>((resolve) => {
      const tick = (now: number) => {
        if (fades.current.get(audio) !== token) {
          resolve();
          return;
        }
        const progress = clamp((now - started) / milliseconds);
        const eased = 1 - (1 - progress) ** 2;
        baseVolumes.current.set(audio, from + (target - from) * eased);
        syncElementVolume(audio);
        if (progress < 1) {
          requestAnimationFrame(tick);
        } else {
          if (pauseAtEnd) audio.pause();
          resolve();
        }
      };
      requestAnimationFrame(tick);
    });
  }, [syncElementVolume]);

  const crossFade = useCallback(async (target: 'night' | 'day' | null) => {
    pendingAmbience.current = target;
    if (!unlockedRef.current) return;
    if (target === activeTrack.current) return;

    const previous = activeTrack.current;
    const nextTarget = target;
    const nextAudio = nextTarget ? getTrack(nextTarget) : null;
    setLoading(Boolean(nextAudio));
    activeTrack.current = target;

    if (nextAudio) {
      try {
        baseVolumes.current.set(nextAudio, 0);
        syncElementVolume(nextAudio);
        if (nextAudio.paused) await nextAudio.play();
        setActiveAmbience(nextTarget);
        await fade(nextAudio, 0.62, 1_600);
      } catch {
        activeTrack.current = previous;
        setActiveAmbience(previous);
        setError(`Lecture impossible : ${fileName(nextTarget ? TRACKS[nextTarget] : '')}.`);
        setLoading(false);
        return;
      }
    } else {
      setActiveAmbience(null);
    }

    if (previous && previous !== target) {
      await fade(getTrack(previous), 0, 1_500, true);
    }
    setLoading(false);
  }, [fade, getTrack, syncElementVolume]);

  const maskBase = maskingEnabled && isNightRolePhase(phase) ? 0.18 : 0;
  useEffect(() => {
    if (!unlocked) return;
    const audio = getTrack('mask');
    if (maskBase > 0) {
      if (audio.paused) {
        void audio.play().catch(() => setError('La couche anti-triche n’a pas pu démarrer.'));
      }
      void fade(audio, maskBase, 900);
    } else {
      void fade(audio, 0, 700, true);
    }
  }, [fade, getTrack, maskBase, unlocked]);

  useEffect(() => {
    const desired = desiredAmbience(phase);
    pendingAmbience.current = desired;
    if (unlocked) void crossFade(desired);
  }, [crossFade, phase, unlocked]);

  useEffect(() => {
    tracks.current.forEach(syncElementVolume);
    activeEffects.current.forEach(syncElementVolume);
    storeAudioSettings({ volume, muted, maskingEnabled });
  }, [maskingEnabled, muted, syncElementVolume, volume]);

  useEffect(() => {
    const trackElements = tracks.current;
    const effectElements = activeEffects.current;
    return () => {
      trackElements.forEach((audio) => {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      });
      effectElements.forEach((audio) => audio.pause());
      if (countdownTimer.current !== null) window.clearInterval(countdownTimer.current);
    };
  }, []);

  const unlock = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await primeGameAudio();
      const candidates = [getTrack(desiredAmbience(phaseRef.current) ?? 'night'), getTrack('mask')];
      for (const audio of candidates) {
        const previousBase = baseVolumes.current.get(audio) ?? 0;
        baseVolumes.current.set(audio, 0);
        audio.muted = true;
        await audio.play();
        audio.pause();
        audio.currentTime = 0;
        audio.muted = false;
        baseVolumes.current.set(audio, previousBase);
      }
      primed = true;
      unlockedRef.current = true;
      setUnlocked(true);
      setLoading(false);
      await crossFade(pendingAmbience.current ?? desiredAmbience(phaseRef.current));
      return true;
    } catch (cause) {
      setUnlocked(false);
      unlockedRef.current = false;
      setLoading(false);
      setError(audioError(cause));
      return false;
    }
  }, [crossFade, getTrack]);

  const playEffect = useCallback(async (id: SoundEffectId) => {
    if (!unlockedRef.current && !(await unlock())) return;
    const file = id === 'debate-tick'
      ? '/sounds/debate-tick.wav'
      : SOUND_EFFECTS.find((sound) => sound.id === id)?.file;
    if (!file) return;
    const audio = new Audio(file);
    audio.preload = 'auto';
    baseVolumes.current.set(audio, id === 'debate-tick' ? 0.48 : 0.92);
    syncElementVolume(audio);
    activeEffects.current.add(audio);
    audio.addEventListener('ended', () => activeEffects.current.delete(audio), { once: true });
    audio.addEventListener('error', () => {
      activeEffects.current.delete(audio);
      setError(`Effet absent ou illisible : ${fileName(file)}.`);
    }, { once: true });
    try {
      await audio.play();
    } catch {
      activeEffects.current.delete(audio);
      setError(`Impossible de lire ${fileName(file)}.`);
    }
  }, [syncElementVolume, unlock]);

  const stopDebateCountdown = useCallback(() => {
    countdownToken.current += 1;
    if (countdownTimer.current !== null) window.clearInterval(countdownTimer.current);
    countdownTimer.current = null;
    setCountdown(null);
  }, []);

  const startDebateCountdown = useCallback(async () => {
    if (!unlockedRef.current && !(await unlock())) return;
    stopDebateCountdown();
    const token = ++countdownToken.current;
    let remaining = 30;
    setCountdown(remaining);
    countdownTimer.current = window.setInterval(() => {
      if (token !== countdownToken.current) return;
      remaining -= 1;
      setCountdown(remaining > 0 ? remaining : 0);
      if (remaining <= 5 && remaining > 0) void playEffect('debate-tick');
      if (remaining === 0) {
        void playEffect('death-bell');
        stopDebateCountdown();
      }
    }, 1_000);
  }, [playEffect, stopDebateCountdown, unlock]);

  const setVolume = useCallback((value: number) => {
    const next = clamp(value);
    volumeRef.current = next;
    setVolumeState(next);
  }, []);

  const toggleMuted = useCallback(() => {
    setMuted((current) => {
      mutedRef.current = !current;
      return !current;
    });
  }, []);

  const setMaskingEnabled = useCallback((enabled: boolean) => {
    setMaskingEnabledState(enabled);
  }, []);

  const retry = useCallback(async () => {
    setError(null);
    tracks.current.forEach((audio) => {
      audio.load();
    });
    await unlock();
  }, [unlock]);

  const stopAll = useCallback(() => {
    stopDebateCountdown();
    tracks.current.forEach((audio) => {
      baseVolumes.current.set(audio, 0);
      audio.pause();
    });
    activeEffects.current.forEach((audio) => audio.pause());
    activeEffects.current.clear();
    activeTrack.current = null;
    setActiveAmbience(null);
  }, [stopDebateCountdown]);

  return {
    unlocked,
    loading,
    muted,
    volume,
    maskingEnabled,
    activeAmbience,
    countdown,
    error,
    unlock,
    setVolume,
    toggleMuted,
    setMaskingEnabled,
    playEffect,
    startDebateCountdown,
    stopDebateCountdown,
    retry,
    stopAll,
  };
}

function desiredAmbience(phase: EnginePhase): 'night' | 'day' | null {
  if (phase.startsWith('NIGHT_') || phase === 'DAWN_RESOLUTION' || phase === 'ROLE_REVEAL') return 'night';
  if (phase === 'DAY_DEBATE' || phase === 'VOTE' || phase === 'VOTE_RESOLUTION') return 'day';
  return null;
}

function isNightRolePhase(phase: EnginePhase) {
  return phase.startsWith('NIGHT_') && phase !== 'NIGHT_FALL';
}

function fileName(path: string) {
  return path.split('/').at(-1) ?? path;
}

function audioError(cause: unknown) {
  const message = cause instanceof Error ? cause.message : String(cause);
  if (message.includes('NotAllowedError')) return 'Le navigateur exige un clic du MJ avant d’autoriser l’audio.';
  return `Audio indisponible : ${message}`;
}

function clamp(value: number) {
  return Math.min(1, Math.max(0, value));
}

function readAudioSettings(): AudioSettings {
  try {
    const stored = JSON.parse(localStorage.getItem(AUDIO_SETTINGS_KEY) ?? 'null') as Partial<AudioSettings> | null;
    return {
      volume: typeof stored?.volume === 'number' ? clamp(stored.volume) : 0.72,
      muted: stored?.muted === true,
      maskingEnabled: stored?.maskingEnabled !== false,
    };
  } catch {
    return { volume: 0.72, muted: false, maskingEnabled: true };
  }
}

function storeAudioSettings(settings: AudioSettings) {
  try {
    localStorage.setItem(AUDIO_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Le son reste fonctionnel si le stockage privé est indisponible.
  }
}
