import type { Marker, Role } from '../../engine/types';
import PlayerAvatar from '../../components/PlayerAvatar';
import { roleIcon, roleName } from './useGameMaster';
import type { HostPlayer } from './types';

const ROLE_STYLE: Record<Role, string> = {
  werewolf: 'border-red-400/20 bg-red-500/15 text-red-200',
  seer: 'border-violet-400/20 bg-violet-500/15 text-violet-200',
  witch: 'border-emerald-400/20 bg-emerald-500/15 text-emerald-200',
  hunter: 'border-amber-400/20 bg-amber-500/15 text-amber-200',
  cupid: 'border-pink-400/20 bg-pink-500/15 text-pink-200',
  savior: 'border-cyan-400/20 bg-cyan-500/15 text-cyan-200',
  wild_child: 'border-lime-400/20 bg-lime-500/15 text-lime-200',
  raven: 'border-slate-400/20 bg-slate-500/15 text-slate-200',
  villager: 'border-white/10 bg-white/5 text-white/55',
};

const MARKERS: Partial<Record<Marker, { icon: string; label: string }>> = {
  lover: { icon: '❤️', label: 'Amoureux' },
  protected: { icon: '🛡️', label: 'Protégé' },
  targeted: { icon: '🎯', label: 'Ciblé' },
  poisoned: { icon: '☠️', label: 'Empoisonné' },
  raven: { icon: '🐦‍⬛', label: 'Maudit par le Corbeau' },
};

export default function PlayerGrid({
  players,
  onSelect,
}: {
  players: HostPlayer[];
  onSelect: (player: HostPlayer) => void;
}) {
  const ordered = [...players].sort((a, b) => Number(b.is_alive) - Number(a.is_alive) || a.seat - b.seat);
  return (
    <section aria-label="Vue Dieu des joueurs">
      <div className="mb-2 flex items-center justify-between px-1">
        <h2 className="text-xs font-black uppercase tracking-[0.18em] text-white/45">Vue Dieu</h2>
        <span className="text-[0.65rem] font-semibold text-white/30">Vivants en premier</span>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {ordered.map((player) => (
          <PlayerCard
            key={player.id}
            player={player}
            modelName={players.find((candidate) => candidate.id === player.role_model_id)?.name}
            onClick={() => onSelect(player)}
          />
        ))}
      </div>
    </section>
  );
}

function PlayerCard({ player, modelName, onClick }: { player: HostPlayer; modelName?: string; onClick: () => void }) {
  const visibleMarkers = player.is_alive ? player.markers : ['dead' as const, ...player.markers];
  const effectiveRole = player.transformed_to_wolf ? 'werewolf' : player.role;
  return (
    <button
      type="button"
      onClick={onClick}
      className={`min-h-[92px] rounded-2xl border p-2.5 text-left transition active:scale-[0.985] ${
        player.is_alive
          ? 'border-white/10 bg-panel/85 hover:border-white/25'
          : 'border-white/5 bg-white/[0.018] opacity-45 grayscale'
      }`}
    >
      <div className="flex items-center gap-1.5">
        <PlayerAvatar
          config={player.avatar_config}
          size="sm"
          label={player.name}
          isEliminated={!player.is_alive}
          className="!h-9 !w-9"
        />
        <span className={`h-2 w-2 shrink-0 rounded-full ${player.is_connected ? 'bg-emerald-400' : 'bg-white/20'}`} />
        <span className="text-[0.6rem] font-bold tabular-nums text-white/30">{String(player.seat).padStart(2, '0')}</span>
        <span className="min-w-0 flex-1 truncate text-sm font-black text-white">{player.name}</span>
      </div>
      <div className={`mt-2 inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[0.65rem] font-bold ${ROLE_STYLE[effectiveRole]}`}>
        <span aria-hidden>{roleIcon(effectiveRole)}</span>
        <span>{roleName(effectiveRole)}</span>
      </div>
      {player.role_model_id && (
        <p className="mt-1 truncate text-[0.58rem] font-semibold text-lime-200/45">Modèle : {modelName ?? 'inconnu'}</p>
      )}
      <div className="mt-2 flex min-h-5 flex-wrap gap-1">
        {visibleMarkers.map((marker, index) => marker === 'dead' ? (
          <span key="dead" title="Mort" className="rounded-full border border-white/10 bg-black/30 px-1.5 py-0.5 text-[0.65rem]">💀</span>
        ) : (
          <span
            key={`${marker}-${index}`}
            title={MARKERS[marker]?.label}
            className="rounded-full border border-white/10 bg-black/30 px-1.5 py-0.5 text-[0.65rem]"
          >
            {MARKERS[marker]?.icon}
          </span>
        ))}
      </div>
    </button>
  );
}
