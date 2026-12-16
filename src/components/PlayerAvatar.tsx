import { useId } from 'react';
import type { AvatarConfig } from '../types/avatar';
import { DEFAULT_AVATAR_CONFIG } from '../types/avatar';

export type PlayerAvatarSize = 'sm' | 'md' | 'xl';

export interface PlayerAvatarProps {
  config?: AvatarConfig | null;
  size?: PlayerAvatarSize;
  isSleeping?: boolean;
  isEliminated?: boolean;
  hasVoted?: boolean;
  isCurrentPlayer?: boolean;
  label?: string;
  className?: string;
}

const DIMENSIONS: Record<PlayerAvatarSize, string> = {
  sm: 'h-12 w-12',
  md: 'h-20 w-20',
  xl: 'h-36 w-36',
};

export default function PlayerAvatar({
  config,
  size = 'md',
  isSleeping = false,
  isEliminated = false,
  hasVoted = false,
  isCurrentPlayer = false,
  label = 'Avatar du joueur',
  className = '',
}: PlayerAvatarProps) {
  const avatar = config ?? DEFAULT_AVATAR_CONFIG;
  const outline = '#241B24';
  const clipId = `avatar-circle-${useId().replace(/\W/g, '')}`;

  return (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center ${DIMENSIONS[size]} ${className}`}
      aria-label={`${label}${isEliminated ? ', éliminé' : ''}${isSleeping ? ', endormi' : ''}${hasVoted ? ', a voté' : ''}`}
    >
      {isCurrentPlayer && (
        <span className="absolute -inset-1 rounded-full bg-amber-300/35 blur-md" aria-hidden="true" />
      )}
      <svg
        viewBox="0 0 120 120"
        role="img"
        aria-label={label}
        className={`relative h-full w-full overflow-visible rounded-full border-4 border-white/90 shadow-lg ${
          isEliminated ? 'grayscale opacity-55' : ''
        }`}
      >
        <defs>
          <clipPath id={clipId}>
            <circle cx="60" cy="60" r="58" />
          </clipPath>
        </defs>
        <circle cx="60" cy="60" r="58" fill={avatar.bgColor} />
        <g clipPath={`url(#${clipId})`}>
          <path d="M-5 108C11 91 28 84 45 82H75C92 84 109 91 125 108V126H-5Z" fill={avatar.outfitColor} stroke={outline} strokeWidth="5" />
          <path d="M43 82L60 100L77 82L88 91L80 121H40L32 91Z" fill="#fff3d6" opacity="0.85" />

          {avatar.hairStyle === 'long' && (
            <path d="M30 49C30 20 43 11 60 11S90 20 90 49V92L75 101H45L30 92Z" fill={avatar.hairColor} stroke={outline} strokeWidth="5" />
          )}
          {avatar.hairStyle === 'ponytail' && (
            <path d="M83 34C108 43 100 78 88 84C91 65 78 55 80 37Z" fill={avatar.hairColor} stroke={outline} strokeWidth="5" />
          )}

          <path d="M39 45C39 25 48 17 60 17C75 17 82 28 81 48V64C81 82 72 91 60 91C46 91 38 79 38 63Z" fill={avatar.skinTone} stroke={outline} strokeWidth="5" />
          <path d="M37 52C25 49 27 69 39 70M82 52C94 49 92 69 80 70" fill={avatar.skinTone} stroke={outline} strokeWidth="4" />

          <Hair style={avatar.hairStyle} color={avatar.hairColor} outline={outline} />
          <Eyes style={avatar.eyes} outline={outline} sleeping={isSleeping} />
          <path d="M52 75C57 80 65 80 70 75" fill="none" stroke={outline} strokeWidth="3.5" strokeLinecap="round" />
          <Accessory type={avatar.accessory} outline={outline} skin={avatar.skinTone} />
        </g>
        <circle cx="60" cy="60" r="57" fill="none" stroke={outline} strokeWidth="4" />
      </svg>

      {isSleeping && (
        <span className="absolute -right-1 -top-2 animate-bobbing rounded-full border-2 border-white/80 bg-indigo-950 px-1.5 py-0.5 text-[0.6rem] font-black text-indigo-100 shadow motion-reduce:animate-none" aria-hidden="true">
          Zzz
        </span>
      )}
      {hasVoted && !isEliminated && (
        <span className="absolute -bottom-1 -right-1 grid h-6 w-6 place-items-center rounded-full border-2 border-white bg-emerald-500 text-[0.7rem] font-black text-white shadow" aria-hidden="true">
          ✓
        </span>
      )}
      {isEliminated && (
        <span className="absolute inset-0 grid place-items-center text-3xl drop-shadow-md" aria-hidden="true">
          👻
        </span>
      )}
    </div>
  );
}

function Hair({
  style,
  color,
  outline,
}: {
  style: AvatarConfig['hairStyle'];
  color: string;
  outline: string;
}) {
  if (style === 'bald') return null;
  if (style === 'curly') {
    return (
      <g fill={color} stroke={outline} strokeWidth="4">
        <circle cx="38" cy="35" r="14" />
        <circle cx="49" cy="23" r="15" />
        <circle cx="65" cy="21" r="15" />
        <circle cx="80" cy="31" r="14" />
        <path d="M36 40L42 57L31 66V47ZM79 42L85 55L77 66L73 49Z" />
      </g>
    );
  }
  if (style === 'bob') {
    return (
      <path d="M34 58V37C34 17 46 12 60 12C77 12 88 23 86 40L84 72L73 78L76 42C65 37 54 32 42 26L42 75Z" fill={color} stroke={outline} strokeWidth="5" />
    );
  }
  if (style === 'ponytail') {
    return (
      <path d="M36 44C33 24 45 14 60 14C75 14 85 25 83 43C70 39 57 34 45 25C45 37 42 42 36 44Z" fill={color} stroke={outline} strokeWidth="5" />
    );
  }
  if (style === 'long') {
    return (
      <path d="M34 45C34 23 45 13 60 13C77 13 86 26 84 47C72 43 60 31 47 25C46 37 42 43 34 45Z" fill={color} stroke={outline} strokeWidth="5" />
    );
  }
  return (
    <path d="M36 43C33 23 45 14 60 14C74 14 84 23 84 41L74 40L68 28L57 39L48 27L39 44Z" fill={color} stroke={outline} strokeWidth="5" />
  );
}

function Eyes({
  style,
  outline,
  sleeping,
}: {
  style: AvatarConfig['eyes'];
  outline: string;
  sleeping: boolean;
}) {
  if (sleeping || style === 'sleepy') {
    return (
      <g fill="none" stroke={outline} strokeWidth="3.5" strokeLinecap="round">
        <path d="M45 57Q51 61 56 57" />
        <path d="M65 57Q70 61 75 57" />
      </g>
    );
  }
  if (style === 'wink') {
    return (
      <g stroke={outline} strokeWidth="3.5" strokeLinecap="round">
        <circle cx="49" cy="57" r="3.5" fill={outline} />
        <path d="M65 57Q70 52 76 57" fill="none" />
      </g>
    );
  }
  const pupilY = style === 'fierce' ? 58 : 56;
  return (
    <g fill="white" stroke={outline} strokeWidth="3">
      <ellipse cx="49" cy="57" rx="6.5" ry={style === 'happy' ? 7 : 6} />
      <ellipse cx="72" cy="57" rx="6.5" ry={style === 'happy' ? 7 : 6} />
      <circle cx="50" cy={pupilY} r="2.5" fill={outline} stroke="none" />
      <circle cx="73" cy={pupilY} r="2.5" fill={outline} stroke="none" />
      {style === 'fierce' && <path d="M42 49L56 53M66 53L80 49" fill="none" />}
    </g>
  );
}

function Accessory({
  type,
  outline,
  skin,
}: {
  type: AvatarConfig['accessory'];
  outline: string;
  skin: string;
}) {
  if (type === 'none') return null;
  if (type === 'glasses') {
    return (
      <g fill="none" stroke={outline} strokeWidth="3">
        <circle cx="49" cy="57" r="11" />
        <circle cx="72" cy="57" r="11" />
        <path d="M60 57H61M38 55L31 52M83 55L90 52" />
      </g>
    );
  }
  if (type === 'eyepatch') {
    return (
      <g stroke={outline} strokeWidth="3">
        <path d="M38 52L70 65" fill="none" />
        <path d="M39 49Q48 44 58 51L55 64Q45 67 38 59Z" fill={outline} />
      </g>
    );
  }
  if (type === 'scar') {
    return <path d="M78 40L70 71M73 48L79 52M70 60L77 64" fill="none" stroke={outline} strokeWidth="3" strokeLinecap="round" />;
  }
  if (type === 'freckles') {
    return (
      <g fill={outline} opacity="0.55">
        <circle cx="45" cy="68" r="1.5" />
        <circle cx="50" cy="70" r="1.2" />
        <circle cx="55" cy="68" r="1.3" />
        <circle cx="66" cy="68" r="1.2" />
        <circle cx="71" cy="70" r="1.5" />
        <circle cx="76" cy="68" r="1.3" />
      </g>
    );
  }
  return (
    <g>
      <circle cx="83" cy="70" r="5" fill="#F6C445" stroke={outline} strokeWidth="3" />
      <path d="M83 73V81" stroke={skin} strokeWidth="3" />
    </g>
  );
}
