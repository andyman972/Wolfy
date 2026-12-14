import type { EnginePhase } from '../../engine/types';
import { PHASE_PRESENTATION } from './phasePresentation';
import { actionSummary } from './useGameMaster';
import type { GameAction, HostPlayer } from './types';

export default function PhaseControls({
  phase,
  players,
  actions,
  busy,
  error,
  onAdvance,
  onManual,
  onValidate,
  onValidateAllVotes,
}: {
  phase: EnginePhase;
  players: HostPlayer[];
  actions: GameAction[];
  busy: boolean;
  error: string | null;
  onAdvance: (force?: boolean) => Promise<void>;
  onManual: () => void;
  onValidate: (id: string, accepted: boolean) => Promise<void>;
  onValidateAllVotes: () => Promise<void>;
}) {
  const presentation = PHASE_PRESENTATION[phase];
  const pending = actions.filter((action) => action.status === 'pending');
  const latest = actions.slice(0, 3);
  const canForce = presentation.role !== null || phase === 'VOTE' || phase === 'VOTE_RESOLUTION';
  const canEnterManually = presentation.role !== null || phase === 'VOTE_RESOLUTION';

  return (
    <section className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-[#0d1118]/95 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-16px_50px_rgba(0,0,0,0.45)] backdrop-blur-xl">
      <div className="mx-auto max-w-3xl px-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="eyebrow">{presentation.eyebrow}</p>
            <h2 className="mt-0.5 truncate text-base font-black text-white">{presentation.title}</h2>
          </div>
          {presentation.role && <span className="rounded-full bg-white/5 px-2.5 py-1.5 text-[0.65rem] font-black uppercase text-white/45">En attente</span>}
        </div>
        <p className="mt-1.5 max-h-10 overflow-hidden text-xs leading-5 text-white/55">{presentation.instruction}</p>

        {error && <p role="alert" className="mt-2 rounded-xl border border-red-400/20 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-200">{error}</p>}

        {latest.length > 0 && (
          <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
            {latest.map((action) => (
              <div key={action.id} className="flex shrink-0 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-2">
                <span className="max-w-[13rem] truncate text-[0.68rem] font-semibold text-white/65">{actionSummary(action, players)}</span>
                {action.status === 'pending' ? (
                  <div className="flex gap-1">
                    <button type="button" disabled={busy} onClick={() => onValidate(action.id, true)} className="grid h-8 w-8 place-items-center rounded-lg bg-emerald-500/20 font-black text-emerald-200" aria-label="Valider l’action">✓</button>
                    <button type="button" disabled={busy} onClick={() => onValidate(action.id, false)} className="grid h-8 w-8 place-items-center rounded-lg bg-red-500/15 font-black text-red-200" aria-label="Refuser l’action">×</button>
                  </div>
                ) : (
                  <span className={`text-[0.6rem] font-black uppercase ${action.status === 'validated' ? 'text-emerald-300' : 'text-white/30'}`}>{action.status}</span>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="mt-2 flex gap-2">
          {phase === 'VOTE' && pending.length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={onValidateAllVotes}
              className="min-h-14 shrink-0 rounded-2xl border border-emerald-400/20 bg-emerald-500/10 px-3 text-xs font-black text-emerald-100 disabled:opacity-40"
            >
              ✓ Valider tous ({pending.length})
            </button>
          )}
          {canEnterManually && (
            <button
              type="button"
              disabled={busy}
              onClick={onManual}
              className="min-h-14 shrink-0 rounded-2xl border border-white/10 bg-white/5 px-3 text-xs font-black text-white/65 disabled:opacity-40"
            >
              Saisir
            </button>
          )}
          {canForce && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onAdvance(true)}
              className="min-h-14 shrink-0 rounded-2xl border border-amber-400/20 bg-amber-500/10 px-3 text-xs font-black text-amber-100 disabled:opacity-40"
            >
              Forcer
            </button>
          )}
          <button
            type="button"
            disabled={busy || phase === 'GAME_OVER'}
            onClick={() => onAdvance(false)}
            className="primary-button min-w-0 flex-1 px-3 text-sm"
          >
            {busy ? 'Synchronisation…' : presentation.actionLabel}
          </button>
        </div>
        {pending.length > 0 && <p className="mt-1.5 text-center text-[0.65rem] font-semibold text-amber-200/70">{pending.length} action(s) en attente de validation</p>}
      </div>
    </section>
  );
}
