export default function Campfire({ className = '' }: { className?: string }) {
  const flame = { transformBox: 'fill-box', transformOrigin: '50% 100%' } as const;
  return (
    <div className={`relative ${className}`} aria-hidden="true">
      <div className="absolute left-1/2 top-1/2 h-[220%] w-[220%] -translate-x-1/2 -translate-y-1/2 animate-firelight rounded-full bg-orange-500/25 blur-2xl motion-reduce:animate-none" />
      <svg viewBox="0 0 100 100" className="relative h-full w-full overflow-visible">
        <ellipse cx="50" cy="84" rx="34" ry="9" fill="#000" opacity="0.4" />
        <g stroke="#241B24" strokeWidth="3" strokeLinejoin="round">
          <path d="M18 84L74 66L80 74L24 92Z" fill="#7C4A2D" />
          <path d="M82 84L26 66L20 74L76 92Z" fill="#9A5B35" />
        </g>
        <g stroke="#241B24" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
          <path
            style={flame}
            className="animate-flicker motion-reduce:animate-none"
            d="M50 8C58 24 76 34 72 58C70 72 60 80 50 80C38 80 28 72 28 58C28 44 40 38 42 26C46 30 47 22 50 8Z"
            fill="#F97316"
          />
          <path
            style={{ ...flame, animationDelay: '0.25s' }}
            className="animate-flicker motion-reduce:animate-none"
            d="M50 30C56 42 66 48 64 62C63 72 57 78 50 78C42 78 36 72 36 62C36 54 44 50 46 42C48 44 49 38 50 30Z"
            fill="#FBBF24"
          />
          <path
            style={{ ...flame, animationDelay: '0.5s' }}
            className="animate-flicker motion-reduce:animate-none"
            d="M50 52C54 58 58 62 57 68C56 74 53 77 50 77C46 77 43 74 43 68C43 62 48 58 50 52Z"
            fill="#FEF3C7"
            strokeWidth="2"
          />
        </g>
        <circle cx="38" cy="20" r="1.8" fill="#FDBA74" className="animate-ember motion-reduce:animate-none" />
        <circle cx="62" cy="24" r="1.4" fill="#FDE68A" className="animate-ember motion-reduce:animate-none" style={{ animationDelay: '0.9s' }} />
        <circle cx="50" cy="14" r="1.2" fill="#FDBA74" className="animate-ember motion-reduce:animate-none" style={{ animationDelay: '1.5s' }} />
      </svg>
    </div>
  );
}
