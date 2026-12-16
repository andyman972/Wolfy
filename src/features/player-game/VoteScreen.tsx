import { useState } from 'react';
import type { PlayerSnapshot, PublicPlayer } from './types';
import TargetPicker from './TargetPicker';

export default function VoteScreen({
  snapshot,
  players,
  busy,
  onVote,
}: {
  snapshot: PlayerSnapshot;
  players: PublicPlayer[];
  busy: boolean;
  onVote: (targets: string[]) => Promise<boolean>;
}) {
  const [selection, setSelection] = useState<string[]>([]);
  const [sent, setSent] = useState(false);
  const closed = snapshot.turn.phase === 'VOTE_RESOLUTION';

  async function confirm() {
    const ok = await onVote(selection);
    if (ok) setSent(true);
  }

  if (!snapshot.player.isAlive) {
    return (
      <main className="flex min-h-[calc(100dvh-7.5rem)] items-center justify-center px-5 text-center">
        <div>
          <span className="text-5xl grayscale" aria-hidden>🗳️</span>
          <h1 className="mt-5 text-2xl font-black text-white/65">Le village vote</h1>
          <p className="mt-3 text-sm text-white/35">En tant que spectateur, vous ne pouvez plus participer au scrutin.</p>
          <p className="mt-5 text-sm font-bold text-white/45">{snapshot.vote.recorded} / {snapshot.vote.eligible} ont voté</p>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-[calc(100dvh-7.5rem)] w-full max-w-lg px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-5">
      <p className="eyebrow">Vote du Village</p>
      <h1 className="mt-2 text-3xl font-black text-white">Choisissez un suspect</h1>
      <p className="mt-2 text-sm leading-6 text-white/45">
        {closed ? 'Le scrutin est clos. Le résultat est en cours de dépouillement.' : 'Votre choix reste secret et peut être modifié jusqu’à la clôture par le MJ.'}
      </p>

      <div className="mt-4 flex items-center justify-between rounded-2xl border border-white/[0.07] bg-white/[0.025] px-4 py-3">
        <span className="text-xs font-bold uppercase tracking-wide text-white/30">Votes enregistrés</span>
        <span className="text-sm font-black tabular-nums text-white/65">{snapshot.vote.recorded} / {snapshot.vote.eligible}</span>
      </div>

      <TargetPicker
        players={players}
        selected={selection}
        excludeId={snapshot.player.id}
        showAvatars
        onChange={closed ? () => undefined : (ids) => {
          setSelection(ids);
          setSent(false);
        }}
      />

      <button
        type="button"
        disabled={closed || busy || selection.length !== 1}
        onClick={confirm}
        className="primary-button mt-5"
      >
        {closed ? 'Vote clôturé par le MJ' : busy ? 'Envoi…' : sent ? 'Vote envoyé — modifier' : 'Confirmer mon vote'}
      </button>
      {sent && <p className="mt-3 text-center text-xs font-semibold text-emerald-300/65">Votre vote est enregistré. Touchez un autre joueur pour le modifier.</p>}
    </main>
  );
}
