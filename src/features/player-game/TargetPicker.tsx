import type { PublicPlayer } from './types';

export default function TargetPicker({
  players,
  selected,
  max = 1,
  excludeId,
  onChange,
  compact = false,
  disabledIds = [],
}: {
  players: PublicPlayer[];
  selected: string[];
  max?: number;
  excludeId?: string;
  onChange: (ids: string[]) => void;
  compact?: boolean;
  disabledIds?: string[];
}) {
  const eligible = players.filter((player) => player.is_alive && player.id !== excludeId);

  function toggle(id: string) {
    if (selected.includes(id)) {
      onChange(selected.filter((value) => value !== id));
    } else if (max === 1) {
      onChange([id]);
    } else if (selected.length < max) {
      onChange([...selected, id]);
    }
  }

  return (
    <div className={`grid grid-cols-2 gap-2 ${compact ? '' : 'mt-4'}`}>
      {eligible.map((player) => {
        const active = selected.includes(player.id);
        const disabled = disabledIds.includes(player.id);
        return (
          <button
            type="button"
            key={player.id}
            onClick={() => toggle(player.id)}
            disabled={disabled}
            className={`min-h-14 rounded-2xl border px-3 text-left text-sm font-bold transition active:scale-[0.98] ${
              disabled ? 'cursor-not-allowed border-white/[0.03] bg-white/[0.01] text-white/15 opacity-35'
                : active ? 'border-amber-400/35 bg-amber-500/10 text-amber-100'
                : 'border-white/[0.07] bg-white/[0.025] text-white/50'
            }`}
          >
            <span className="mr-2 text-xs text-white/20">{active ? '●' : '○'}</span>
            {player.name}{disabled ? ' · nuit précédente' : ''}
          </button>
        );
      })}
    </div>
  );
}
