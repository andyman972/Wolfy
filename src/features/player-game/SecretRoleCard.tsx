import { ROLE_PRESENTATION } from './presentation';
import type { PlayerIdentity } from './types';

export default function SecretRoleCard({ player }: { player: PlayerIdentity }) {
  if (!player.role) return null;
  const role = ROLE_PRESENTATION[player.role];
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 top-[7.5rem] z-30 flex items-center justify-center bg-black/95 px-6 backdrop-blur-xl" aria-live="polite">
      <section className="w-full max-w-xs rounded-[2rem] border border-white/15 bg-gradient-to-b from-white/[0.08] to-white/[0.025] p-6 text-center shadow-2xl">
        <div className={`text-8xl ${role.color}`} aria-hidden>{role.icon}</div>
        <p className="mt-5 font-mono text-[0.65rem] font-bold uppercase tracking-[0.3em] text-white/35">Votre carte secrète</p>
        <h1 className={`mt-2 text-3xl font-black ${role.color}`}>{role.name}</h1>
        <p className="mt-4 text-sm leading-6 text-white/65">{role.description}</p>
        {player.loverPartnerName && (
          <div className="mt-5 rounded-2xl border border-pink-400/20 bg-pink-500/10 px-4 py-3 text-sm font-bold text-pink-200">
            ❤️ Vous êtes lié(e) à {player.loverPartnerName}
          </div>
        )}
        <p className="mt-6 text-[0.65rem] font-bold uppercase tracking-wide text-white/25">Appuyez de nouveau sur le bouton en haut pour masquer</p>
      </section>
    </div>
  );
}
