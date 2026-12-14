import type { Team } from '../../engine/types';

const VICTORY: Record<Team, { icon: string; name: string; copy: string }> = {
  village: { icon: '🏘️', name: 'Le Village gagne', copy: 'Tous les Loups-Garous ont été éliminés.' },
  werewolves: { icon: '🐺', name: 'Les Loups-Garous gagnent', copy: 'La meute domine désormais le village.' },
  lovers: { icon: '❤️', name: 'Les Amoureux gagnent', copy: 'Les deux Amoureux sont les derniers survivants.' },
};

export default function PlayerVictoryScreen({ winner }: { winner: Team }) {
  const victory = VICTORY[winner];
  return (
    <main className="mx-auto flex min-h-[calc(100dvh-7.5rem)] max-w-lg flex-col items-center justify-center px-5 pb-16 text-center">
      <span className="text-8xl" aria-hidden>{victory.icon}</span>
      <p className="eyebrow mt-7">Fin de la partie</p>
      <h1 className="mt-2 text-4xl font-black tracking-tight text-white">{victory.name}</h1>
      <p className="mt-4 text-sm leading-6 text-white/45">{victory.copy}</p>
    </main>
  );
}
