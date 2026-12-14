import { useEffect, useMemo, useState } from 'react';
import type { EnginePhase } from '../../engine/types';
import type { ActionKind } from '../../types/actions';
import { PHASE_PRESENTATION } from './phasePresentation';
import { roleName } from './useGameMaster';
import type { HostPlayer } from './types';

const VOTE_RESOLUTION_KIND = 'day_vote' as const;

export default function ManualActionSheet({
  open,
  phase,
  players,
  busy,
  onClose,
  onSubmit,
  onResolveVote,
}: {
  open: boolean;
  phase: EnginePhase;
  players: HostPlayer[];
  busy: boolean;
  onClose: () => void;
  onSubmit: (actorId: string, kind: ActionKind, targetIds: string[]) => Promise<void>;
  onResolveVote: (targetId: string | null) => Promise<void>;
}) {
  const presentation = PHASE_PRESENTATION[phase];
  const availableKinds = useMemo<ActionKind[]>(
    () => phase === 'NIGHT_WITCH'
      ? ['witch_heal', 'witch_kill', 'witch_pass']
      : phase === 'NIGHT_RAVEN'
        ? ['raven_curse', 'raven_pass']
        : [presentation.actionKind ?? VOTE_RESOLUTION_KIND],
    [phase, presentation.actionKind],
  );
  const [kind, setKind] = useState<ActionKind>(availableKinds[0] ?? VOTE_RESOLUTION_KIND);
  const [actorId, setActorId] = useState('');
  const [targetIds, setTargetIds] = useState<string[]>([]);
  const actors = useMemo(
    () => players.filter((player) => presentation.role === 'all'
      || player.role === presentation.role
      || (presentation.role === 'werewolf' && player.transformed_to_wolf)),
    [players, presentation.role],
  );
  const targets = players.filter((player) => player.is_alive);
  const targetCount = kind === 'cupid_link' ? 2 : kind === 'witch_pass' || kind === 'witch_heal' || kind === 'raven_pass' ? 0 : 1;

  useEffect(() => {
    if (!open) return;
    const firstKind = availableKinds[0] ?? VOTE_RESOLUTION_KIND;
    setKind(firstKind);
    setActorId(actors.find((player) => player.is_alive)?.id ?? actors[0]?.id ?? '');
    setTargetIds([]);
  }, [open, phase, actors, availableKinds]);

  if (!open) return null;

  function toggleTarget(id: string) {
    setTargetIds((current) => {
      if (current.includes(id)) return current.filter((value) => value !== id);
      if (current.length >= targetCount) return targetCount === 1 ? [id] : [...current.slice(1), id];
      return [...current, id];
    });
  }

  async function submit() {
    if (phase === 'VOTE_RESOLUTION') {
      await onResolveVote(targetIds[0] ?? null);
    } else {
      await onSubmit(actorId, kind, targetIds);
    }
  }

  const valid = phase === 'VOTE_RESOLUTION'
    ? targetIds.length <= 1
    : Boolean(actorId) && targetIds.length === targetCount;

  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label="Saisir une action manuellement">
      <button type="button" className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={onClose} aria-label="Fermer" />
      <section className="absolute inset-x-0 bottom-0 max-h-[90dvh] overflow-y-auto rounded-t-[2rem] border-t border-white/10 bg-[#11151d] px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3">
        <div className="mx-auto mb-5 h-1.5 w-12 rounded-full bg-white/15" />
        <p className="eyebrow">Déblocage manuel</p>
        <h2 className="mt-1 text-2xl font-black text-white">Saisir à la place d’un joueur</h2>
        <p className="mt-2 text-sm leading-relaxed text-white/45">Utilisez cette option uniquement si un téléphone est hors ligne ou si la table confirme l’action.</p>

        {phase === 'VOTE_RESOLUTION' ? (
          <p className="mt-5 rounded-xl bg-amber-500/10 px-3 py-2.5 text-sm text-amber-100">Sélectionnez la personne éliminée, ou laissez vide si le vote est blanc.</p>
        ) : (
          <>
            {availableKinds.length > 1 && (
              <div className="mt-5 flex gap-2 overflow-x-auto pb-1">
                {availableKinds.map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => { setKind(value); setTargetIds([]); }}
                    className={`min-h-11 shrink-0 rounded-xl px-3 text-xs font-black ${kind === value ? 'bg-ember text-white' : 'bg-white/5 text-white/55'}`}
                  >
                    {actionKindLabel(value)}
                  </button>
                ))}
              </div>
            )}
            <label className="mt-5 block">
              <span className="text-xs font-bold uppercase tracking-wide text-white/40">Joueur qui agit</span>
              <select
                value={actorId}
                onChange={(event) => setActorId(event.target.value)}
                className="mt-2 min-h-12 w-full rounded-xl border border-white/10 bg-ink px-3 text-sm text-white"
              >
                {actors.map((player) => (
                  <option key={player.id} value={player.id}>{player.name} — {roleName(player.role)}</option>
                ))}
              </select>
            </label>
          </>
        )}

        {targetCount > 0 && (
          <div className="mt-5">
            <p className="text-xs font-bold uppercase tracking-wide text-white/40">
              Cible{targetCount > 1 ? 's' : ''} ({targetIds.length}/{targetCount})
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {targets.map((player) => {
                const selected = targetIds.includes(player.id);
                return (
                  <button
                    key={player.id}
                    type="button"
                    onClick={() => toggleTarget(player.id)}
                    className={`min-h-12 rounded-xl border px-3 text-left text-sm font-bold transition ${
                      selected ? 'border-ember bg-ember/15 text-white' : 'border-white/10 bg-white/[0.03] text-white/60'
                    }`}
                  >
                    {selected ? '● ' : '○ '}{player.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <button
          type="button"
          disabled={busy || !valid}
          onClick={() => void submit()}
          className="primary-button mt-6"
        >
          {busy ? 'Synchronisation…' : phase === 'VOTE_RESOLUTION' ? 'Appliquer le résultat' : 'Enregistrer l’action'}
        </button>
      </section>
    </div>
  );
}

function actionKindLabel(kind: ActionKind) {
  return {
    cupid_link: 'Lier les Amoureux',
    wild_child_model: 'Choisir le Modèle',
    seer_probe: 'Sonder une carte',
    savior_protect: 'Protéger une personne',
    wolf_vote: 'Victime des loups',
    witch_heal: 'Potion de vie',
    witch_kill: 'Potion de mort',
    witch_pass: 'Passer',
    raven_curse: 'Maudire une personne',
    raven_pass: 'Passer',
    hunter_shoot: 'Dernier tir',
    day_vote: 'Vote',
  }[kind];
}
