import type { PublicPlayer } from './types';

export default function DayScreen({
  players,
  dawn = false,
  spectator = false,
}: {
  players: PublicPlayer[];
  dawn?: boolean;
  spectator?: boolean;
}) {
  const alive = players.filter((player) => player.is_alive);
  const dead = players.filter((player) => !player.is_alive);

  return (
    <main className="mx-auto min-h-[calc(100dvh-7.5rem)] w-full max-w-lg px-4 pb-28 pt-5">
      <p className="eyebrow">{spectator ? 'Mode spectateur' : dawn ? 'Le village se réveille' : 'Débat du village'}</p>
      <h1 className="mt-2 text-3xl font-black tracking-tight text-white">{dawn ? 'L’aube révèle ses secrets' : 'Qui ment autour de la table ?'}</h1>
      <p className="mt-2 text-sm leading-6 text-white/45">
        {spectator
          ? 'Vous pouvez suivre la partie, mais vous ne pouvez plus voter ni agir.'
          : dawn
            ? 'Écoutez l’annonce du Maître du Jeu avant le débat.'
            : 'Échangez vos soupçons à voix haute. Aucun rôle secret n’est affiché ici.'}
      </p>

      {dead.length > 0 && (
        <section className="mt-6">
          <h2 className="text-xs font-black uppercase tracking-[0.16em] text-white/35">Éliminé(s)</h2>
          <div className="mt-2 space-y-2">
            {dead.map((player) => (
              <div key={player.id} className="flex items-center justify-between rounded-2xl border border-red-400/10 bg-red-500/[0.045] px-4 py-3">
                <span className="font-bold text-red-100/65">💀 {player.name}</span>
                <span className="text-xs font-bold text-white/25">
                  {player.revealed_role ? publicRole(player.revealed_role) : 'Mort'}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="mt-7">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-black uppercase tracking-[0.16em] text-white/35">Joueurs encore en vie</h2>
          <span className="rounded-full bg-white/5 px-2.5 py-1 text-xs font-black text-white/40">{alive.length}</span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {alive.map((player) => (
            <div key={player.id} className="flex min-h-14 items-center gap-2 rounded-2xl border border-white/[0.07] bg-white/[0.025] px-3">
              <span className={`h-2 w-2 rounded-full ${player.is_connected ? 'bg-emerald-400/70' : 'bg-white/15'}`} />
              <span className="truncate text-sm font-bold text-white/65">{player.name}</span>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}

function publicRole(role: string) {
  return {
    werewolf: 'Loup-Garou',
    seer: 'Voyante',
    witch: 'Sorcière',
    hunter: 'Chasseur',
    cupid: 'Cupidon',
    savior: 'Salvateur',
    wild_child: 'Enfant Sauvage',
    raven: 'Corbeau',
    villager: 'Villageois',
  }[role] ?? 'Mort';
}
