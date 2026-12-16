import VillageCampfire from '../../components/VillageCampfire';
import { ROLE_PRESENTATION } from './presentation';
import { toVillagePlayers } from './villagePlayers';
import type { PublicPlayer } from './types';

export default function DayScreen({
  players,
  currentPlayerId,
  dawn = false,
  spectator = false,
}: {
  players: PublicPlayer[];
  currentPlayerId: string;
  dawn?: boolean;
  spectator?: boolean;
}) {
  const alive = players.filter((player) => player.is_alive);
  const dead = players.filter((player) => !player.is_alive);

  return (
    <main className="mx-auto min-h-[calc(100dvh-7.5rem)] w-full max-w-lg px-4 pb-28 pt-5">
      <p className="eyebrow">{spectator ? 'Mode spectateur' : dawn ? 'Le village se réveille' : 'Débat du village'}</p>
      <h1 className="mt-2 text-2xl font-black tracking-tight text-white">{dawn ? 'L’aube révèle ses secrets' : 'Qui ment autour du feu ?'}</h1>
      <p className="mt-2 text-sm leading-6 text-white/45">
        {spectator
          ? 'Vous pouvez suivre la partie, mais vous ne pouvez plus voter ni agir.'
          : dawn
            ? 'Écoutez l’annonce du Maître du Jeu avant le débat.'
            : 'Échangez vos soupçons à voix haute. Aucun rôle secret n’est affiché ici.'}
      </p>

      <VillageCampfire className="mt-5" players={toVillagePlayers(players)} currentPlayerId={currentPlayerId} />

      <p className="mt-3 text-center text-xs font-black uppercase tracking-[0.16em] text-white/35">
        {alive.length} en vie · {dead.length} éliminé{dead.length > 1 ? 's' : ''}
      </p>

      {dead.length > 0 && (
        <section className="mt-5">
          <h2 className="text-xs font-black uppercase tracking-[0.16em] text-white/35">Éliminé(s)</h2>
          <div className="mt-2 space-y-2">
            {dead.map((player) => (
              <div key={player.id} className="flex items-center justify-between rounded-2xl border border-red-400/10 bg-red-500/[0.045] px-4 py-3">
                <span className="font-bold text-red-100/65">💀 {player.name}</span>
                <span className="text-xs font-bold text-white/25">
                  {player.revealed_role ? ROLE_PRESENTATION[player.revealed_role].name : 'Mort'}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
