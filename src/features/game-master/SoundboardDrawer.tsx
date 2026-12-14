import type { GameAudio } from './useGameAudio';
import { SOUND_EFFECTS } from './useGameAudio';

export default function SoundboardDrawer({
  open,
  audio,
  onClose,
}: {
  open: boolean;
  audio: GameAudio;
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label="Ambiance sonore et effets">
      <button type="button" className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} aria-label="Fermer la table sonore" />
      <aside className="absolute inset-y-0 right-0 flex w-[min(92vw,25rem)] flex-col border-l border-white/10 bg-[#0d1118] pb-[env(safe-area-inset-bottom)] shadow-2xl">
        <header className="flex items-center justify-between border-b border-white/10 px-4 py-4">
          <div>
            <p className="eyebrow">Enceinte du MJ</p>
            <h2 className="mt-1 text-xl font-black text-white">Table sonore</h2>
          </div>
          <button type="button" onClick={onClose} className="grid h-11 w-11 place-items-center rounded-xl bg-white/5 text-xl text-white/70">×</button>
        </header>

        <div className="flex-1 overflow-y-auto p-4">
          <div className="rounded-2xl border border-white/10 bg-white/[0.035] p-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-black text-white/80">{audio.unlocked ? 'Audio déverrouillé' : 'Audio du navigateur verrouillé'}</p>
                <p className="mt-1 text-xs text-white/35">
                  {audio.unlocked ? `Ambiance : ${ambienceLabel(audio.activeAmbience)}` : 'Touchez le bouton une fois avant de lancer les sons.'}
                </p>
              </div>
              <span className={`h-3 w-3 rounded-full ${audio.unlocked ? 'bg-emerald-400 shadow-[0_0_15px_rgba(74,222,128,.6)]' : 'bg-amber-400 animate-pulse'}`} />
            </div>
            {!audio.unlocked && (
              <button type="button" disabled={audio.loading} onClick={() => void audio.unlock()} className="primary-button mt-3 min-h-12 text-sm">
                {audio.loading ? 'Déverrouillage…' : '🔊 Activer le son'}
              </button>
            )}
          </div>

          <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.025] p-3">
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="master-volume" className="text-xs font-black uppercase tracking-wide text-white/45">Volume général</label>
              <output className="text-xs font-bold tabular-nums text-white/55">{Math.round(audio.volume * 100)}%</output>
            </div>
            <input
              id="master-volume"
              type="range"
              min={0}
              max={100}
              value={Math.round(audio.volume * 100)}
              onChange={(event) => audio.setVolume(Number(event.target.value) / 100)}
              className="mt-3 h-2 w-full accent-orange-500"
            />
            <button type="button" onClick={audio.toggleMuted} className={`mt-3 min-h-12 w-full rounded-xl text-sm font-black ${audio.muted ? 'bg-red-500/15 text-red-200' : 'bg-white/5 text-white/60'}`}>
              {audio.muted ? '🔇 Remettre le son' : '🔊 Couper le son immédiatement'}
            </button>
          </div>

          <label className="mt-4 flex min-h-16 items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.025] px-3">
            <input
              type="checkbox"
              checked={audio.maskingEnabled}
              onChange={(event) => audio.setMaskingEnabled(event.target.checked)}
              className="h-5 w-5 accent-orange-500"
            />
            <span>
              <span className="block text-sm font-black text-white/75">Bruit blanc anti-triche</span>
              <span className="mt-0.5 block text-xs leading-4 text-white/35">Légère pluie/feu pendant les tours actifs pour masquer les tapotements.</span>
            </span>
          </label>

          {audio.error && (
            <div role="alert" className="mt-4 rounded-2xl border border-red-400/20 bg-red-500/10 px-3 py-3">
              <p className="text-xs leading-5 text-red-200/75">{audio.error}</p>
              <button type="button" onClick={() => void audio.retry()} className="mt-2 text-xs font-black text-red-100 underline underline-offset-4">Réessayer les fichiers</button>
            </div>
          )}

          <div className="mt-5">
            <p className="eyebrow">Effets instantanés</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {SOUND_EFFECTS.map((sound) => (
                <button
                  key={sound.id}
                  type="button"
                  onClick={() => void audio.playEffect(sound.id)}
                  className="min-h-24 rounded-2xl border border-white/10 bg-white/[0.035] px-3 py-3 text-left transition active:scale-[0.97] active:bg-white/[0.08]"
                >
                  <span className="text-3xl" aria-hidden>{sound.icon}</span>
                  <span className="mt-2 block text-sm font-black text-white/80">{sound.label}</span>
                  <span className="mt-0.5 block text-[0.65rem] text-white/30">{sound.hint}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="mt-5 rounded-2xl border border-orange-400/15 bg-orange-500/[0.06] p-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-black text-orange-100/80">⏱️ Débat — 30 secondes</p>
                <p className="mt-1 text-xs text-white/35">Tic-tac audible pendant les 5 dernières secondes.</p>
              </div>
              {audio.countdown !== null && <output className="text-3xl font-black tabular-nums text-orange-200">{audio.countdown}s</output>}
            </div>
            <button
              type="button"
              onClick={() => audio.countdown === null ? void audio.startDebateCountdown() : audio.stopDebateCountdown()}
              className="mt-3 min-h-12 w-full rounded-xl bg-orange-500/15 text-sm font-black text-orange-100"
            >
              {audio.countdown === null ? 'Démarrer le compte à rebours' : 'Arrêter le compte à rebours'}
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}

function ambienceLabel(value: GameAudio['activeAmbience']) {
  return value === 'night' ? 'Nuit' : value === 'day' ? 'Village / Débat' : 'Aucune';
}
