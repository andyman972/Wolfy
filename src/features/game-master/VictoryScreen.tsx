import type { Team } from '../../engine/types';

const COPY: Record<Team, { icon: string; title: string; subtitle: string; color: string }> = {
  village: { icon: '🏘️', title: 'Victoire du Village', subtitle: 'Le dernier Loup-Garou a été éliminé.', color: 'text-emerald-200' },
  werewolves: { icon: '🐺', title: 'Victoire des Loups-Garous', subtitle: 'La meute est désormais aussi nombreuse que le village.', color: 'text-red-200' },
  lovers: { icon: '❤️', title: 'Victoire des Amoureux', subtitle: 'Ils sont les deux derniers survivants du village.', color: 'text-pink-200' },
};

export default function VictoryScreen({
  winner,
  busy,
  onReplay,
}: {
  winner: Team;
  busy: boolean;
  onReplay: () => Promise<void>;
}) {
  const copy = COPY[winner];
  return (
    <section className="mx-auto flex min-h-[calc(100dvh-7rem)] max-w-lg flex-col items-center justify-center px-5 pb-40 text-center">
      <span className="mb-6 text-8xl drop-shadow-2xl" aria-hidden>{copy.icon}</span>
      <p className="eyebrow">Partie terminée</p>
      <h1 className={`mt-3 text-4xl font-black tracking-tight ${copy.color}`}>{copy.title}</h1>
      <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/55">{copy.subtitle}</p>
      <p className="mt-8 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-xs font-bold text-white/40">Les écrans de tous les joueurs affichent maintenant la victoire.</p>
      <button type="button" disabled={busy} onClick={onReplay} className="primary-button mt-8 max-w-xs">
        {busy ? 'Préparation de la table…' : '🔄 Rejouer avec les mêmes joueurs'}
      </button>
    </section>
  );
}
