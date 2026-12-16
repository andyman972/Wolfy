import type { AvatarConfig } from '../types/avatar';
import { computeVillageLayout } from '../lib/villageLayout';
import Campfire from './Campfire';
import PlayerAvatar from './PlayerAvatar';

export interface VillagePlayer {
  id: string;
  name: string;
  avatar?: AvatarConfig;
  isAlive: boolean;
  hasVoted?: boolean;
  /** Pastille de statut (emoji) : rôle, amoureux, protégé, maudit… */
  badge?: string;
  badgeLabel?: string;
}

export interface VillageCampfireProps {
  players: VillagePlayer[];
  currentPlayerId?: string;
  /** Endort tous les joueurs vivants et assombrit la scène. */
  night?: boolean;
  selectedIds?: string[];
  onSelect?: (playerId: string) => void;
  className?: string;
}

export default function VillageCampfire({
  players,
  currentPlayerId,
  night = false,
  selectedIds = [],
  onSelect,
  className = '',
}: VillageCampfireProps) {
  const layout = computeVillageLayout(players.length);
  const compact = layout.density === 'compact';
  const avatarSize = players.length <= 6 ? 'md' : 'sm';

  return (
    <section
      aria-label={`Village : ${players.length} joueurs autour du feu de camp`}
      className={`relative mx-auto aspect-[4/5] w-full max-w-lg select-none overflow-hidden rounded-[2rem] border-2 border-[#241B24] shadow-2xl ${
        night ? 'bg-gradient-to-b from-[#03050f] via-[#0a0e24] to-[#12122b]' : 'bg-gradient-to-b from-[#0b1030] via-[#1d1b4d] to-[#3b2250]'
      } ${className}`}
    >
      <VillageBackdrop night={night} />

      <div
        className={`absolute left-1/2 top-[52%] -translate-x-1/2 -translate-y-1/2 ${compact ? 'h-14 w-14' : 'h-24 w-24'}`}
      >
        <Campfire className="h-full w-full" />
      </div>

      {players.map((player, index) => {
        const position = layout.positions[index];
        if (!position) return null;
        const selected = selectedIds.includes(player.id);
        const content = (
          <>
            <PlayerAvatar
              config={player.avatar}
              size={avatarSize}
              label={player.name}
              isEliminated={!player.isAlive}
              isSleeping={night && player.isAlive}
              hasVoted={player.hasVoted}
              isCurrentPlayer={player.id === currentPlayerId}
            />
            <span
              className={`mt-0.5 max-w-[4.6rem] truncate rounded-full border border-black/40 px-1.5 text-[0.6rem] font-black leading-4 shadow ${
                player.isAlive ? 'bg-black/70 text-white' : 'bg-black/50 text-white/45 line-through'
              } ${selected ? 'ring-2 ring-amber-300' : ''}`}
            >
              {player.name}
            </span>
            {player.badge && (
              <span
                title={player.badgeLabel}
                className="absolute -left-1 top-0 grid h-5 w-5 place-items-center rounded-full border border-white/70 bg-[#241B24] text-[0.65rem] shadow"
                aria-label={player.badgeLabel}
              >
                {player.badge}
              </span>
            )}
          </>
        );
        const style = { left: `${position.x}%`, top: `${position.y}%` };
        const classes = 'absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center';
        return onSelect ? (
          <button
            key={player.id}
            type="button"
            style={style}
            onClick={() => onSelect(player.id)}
            aria-pressed={selected}
            className={`${classes} rounded-2xl transition active:scale-95`}
          >
            {content}
          </button>
        ) : (
          <div key={player.id} style={style} className={classes}>
            {content}
          </div>
        );
      })}
    </section>
  );
}

const STARS = [
  [30, 24], [74, 40], [128, 16], [186, 52], [244, 22], [292, 60], [356, 30], [388, 84], [14, 90], [96, 74], [220, 88], [330, 112],
] as const;

function VillageBackdrop({ night }: { night: boolean }) {
  return (
    <svg viewBox="0 0 400 500" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" aria-hidden="true">
      {STARS.map(([x, y], index) => (
        <circle
          key={`${x}-${y}`}
          cx={x}
          cy={y}
          r={index % 3 === 0 ? 1.8 : 1.2}
          fill="#FEF9C3"
          className="animate-twinkle motion-reduce:animate-none"
          style={{ animationDelay: `${(index % 5) * 0.6}s` }}
        />
      ))}
      <g>
        <circle cx="336" cy="52" r="22" fill={night ? '#CBD5E1' : '#FEF3C7'} stroke="#241B24" strokeWidth="3" />
        <circle cx="346" cy="45" r="19" fill={night ? '#03050f' : '#1d1b4d'} opacity="0.88" />
      </g>

      <g fill="#0b0f26" stroke="#241B24" strokeWidth="3" strokeLinejoin="round">
        <path d="M0 170L0 128L22 104L44 128V170Z" />
        <path d="M60 170V140L84 118L108 140V170Z" />
        <path d="M290 170V136L316 112L342 136V170Z" />
        <path d="M356 170V120L378 100L400 120V170Z" />
        <path d="M130 170L146 110L162 170Z" />
        <path d="M254 170L270 118L286 170Z" />
        <rect x="104" y="124" width="10" height="46" />
      </g>
      <g fill="#FBBF24" opacity={night ? 0.55 : 0.9}>
        <rect x="14" y="132" width="9" height="11" rx="2" />
        <rect x="78" y="146" width="9" height="11" rx="2" />
        <rect x="312" y="142" width="9" height="11" rx="2" />
        <rect x="372" y="128" width="9" height="11" rx="2" />
      </g>

      <path
        d="M0 168C80 152 320 152 400 168V500H0Z"
        fill={night ? '#0f2418' : '#173a27'}
        stroke="#241B24"
        strokeWidth="3"
      />
      <ellipse cx="200" cy="262" rx="186" ry="212" fill={night ? '#17321f' : '#1f4a2e'} stroke="#241B24" strokeWidth="3" strokeDasharray="10 8" opacity="0.9" />
      <ellipse cx="200" cy="262" rx="120" ry="140" fill="#F97316" opacity="0.07" />
    </svg>
  );
}
