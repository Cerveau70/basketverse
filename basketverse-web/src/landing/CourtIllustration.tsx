/**
 * Illustration de remplacement de la scène 3D (WebGL indisponible, ou pendant son chargement) :
 * terrain en perspective, joueurs et trajectoire du ballon. Purement décorative.
 */
export function CourtIllustration({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 1200 700" preserveAspectRatio="xMidYMid slice" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="bv-floor" x1="0" x2="1">
          <stop offset="0" stopColor="#8a5a31" />
          <stop offset="1" stopColor="#c98c55" />
        </linearGradient>
      </defs>
      <rect width="1200" height="700" fill="#0b0b0c" />
      <polygon points="80,620 1120,620 960,250 240,250" fill="url(#bv-floor)" />
      <g stroke="#f7f3ea" strokeWidth="4" fill="none" opacity="0.9">
        <polygon points="80,620 1120,620 960,250 240,250" />
        <line x1="600" y1="250" x2="600" y2="620" />
        <ellipse cx="600" cy="420" rx="90" ry="40" />
        <polygon points="250,520 420,520 400,340 300,340" fill="rgba(255,122,0,0.5)" />
      </g>
      <path d="M 640 460 Q 470 120 330 300" fill="none" stroke="#ff7a00" strokeWidth="4" strokeDasharray="10 10" opacity="0.8" />
      <circle cx="330" cy="300" r="14" fill="none" stroke="#ff7a00" strokeWidth="5" />
      {[[640, 470], [520, 540], [760, 520], [420, 420], [700, 380]].map(([x, y]) => (
        <g key={`a${x}`}><circle cx={x} cy={(y ?? 0) - 46} r="12" fill="#ff7a00" /><rect x={(x ?? 0) - 14} y={(y ?? 0) - 34} width="28" height="40" rx="12" fill="#ff7a00" /></g>
      ))}
      {[[600, 450], [480, 520], [800, 500], [380, 400], [660, 360]].map(([x, y]) => (
        <g key={`d${x}`}><circle cx={x} cy={(y ?? 0) - 46} r="12" fill="#e9e9ec" /><rect x={(x ?? 0) - 14} y={(y ?? 0) - 34} width="28" height="40" rx="12" fill="#e9e9ec" /></g>
      ))}
    </svg>
  );
}
