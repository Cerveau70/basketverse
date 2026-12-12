/**
 * Aperçu « Tableau tactique » de la landing : tableau magnétique de coach (cadre aluminium, surface blanche,
 * aimants en relief) posé sur le parquet. Le système « Horns » est joué au défilement par LandingPage (GSAP
 * déplace les groupes `data-horns`) ; en mode réduit, la dernière étape est affichée.
 *
 * Repère du terrain : 400 × 300 (panier en haut), identique aux positions HORNS de la page.
 */
export interface HornsPlayer { id: string; steps: [number, number][] }

const PARQUET = `${import.meta.env.BASE_URL}textures/parquet.jpg`;

/** Défenseurs (aimants rouges) : placement d'une défense individuelle face au « Horns ». */
const DEFENSE: [number, number][] = [[230, 230], [96, 128], [304, 128], [178, 112], [270, 112]];

function Magnet({ rim, ink, label, id }: { rim: string; ink: string; label: string; id: string }) {
  return (
    <>
      {/* Ombre portée sur la surface */}
      <ellipse cx="2.2" cy="3.4" rx="14.5" ry="13.5" fill="#000" opacity="0.28" />
      <circle r="14" fill={`url(#bs-${id})`} stroke={rim} strokeWidth="1.4" />
      {/* Reflet */}
      <ellipse cx="-4.5" cy="-6" rx="6" ry="3.6" fill="#fff" opacity="0.38" transform="rotate(-28 -4.5 -6)" />
      <text textAnchor="middle" dy="5" fontSize="13.5" fontWeight="800" fill={ink} fontFamily="Inter, system-ui, sans-serif">{label}</text>
    </>
  );
}

export function BoardShowcase({ horns, reduced }: { horns: HornsPlayer[]; reduced: boolean }) {
  return (
    <div className="relative overflow-hidden rounded-xl p-5 shadow-[0_30px_80px_-30px_rgba(0,0,0,0.9)] sm:p-8"
      style={{ backgroundImage: `linear-gradient(180deg, rgba(0,0,0,0.25), rgba(0,0,0,0.45)), url(${PARQUET})`, backgroundSize: 'cover, 520px' }}>
      <svg viewBox="0 0 440 352" className="relative block w-full drop-shadow-[0_22px_28px_rgba(0,0,0,0.55)]" role="img"
        aria-label="Tableau magnétique de coach : système Horns en trois étapes, aimants bleus pour l'attaque et rouges pour la défense">
        <defs>
          <linearGradient id="bs-alu" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f4f5f7" />
            <stop offset="0.45" stopColor="#c9ccd1" />
            <stop offset="1" stopColor="#8e939b" />
          </linearGradient>
          <linearGradient id="bs-surface" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.6" stopColor="#f6f6f4" />
            <stop offset="1" stopColor="#ecebe7" />
          </linearGradient>
          <radialGradient id="bs-team" cx="35%" cy="30%" r="75%">
            <stop offset="0" stopColor="#8fb4f5" />
            <stop offset="0.55" stopColor="#17408b" />
            <stop offset="1" stopColor="#0b2350" />
          </radialGradient>
          <radialGradient id="bs-opp" cx="35%" cy="30%" r="75%">
            <stop offset="0" stopColor="#f58a9b" />
            <stop offset="0.55" stopColor="#c9082a" />
            <stop offset="1" stopColor="#6d0416" />
          </radialGradient>
        </defs>

        {/* Cadre aluminium et coins */}
        <rect x="2" y="2" width="436" height="326" rx="9" fill="url(#bs-alu)" />
        <rect x="11" y="11" width="418" height="308" rx="3" fill="#a9adb4" />
        {[[2, 2], [414, 2], [2, 304], [414, 304]].map(([x, y]) => (
          <rect key={`${x}-${y}`} x={x} y={y} width="24" height="24" rx="7" fill="#d9dce0" stroke="#9aa0a8" strokeWidth="1" />
        ))}

        {/* Surface blanche et terrain au feutre noir */}
        <g transform="translate(20 15)">
          <rect width="400" height="300" fill="url(#bs-surface)" />
          <g fill="none" stroke="#151515" strokeWidth="2.2" strokeLinecap="round">
            <rect x="140" y="0" width="120" height="140" />
            <path d="M 160 140 A 40 40 0 0 0 240 140" />
            <path d="M 160 140 A 40 40 0 0 1 240 140" strokeDasharray="5 5" />
            <path d="M 30 0 L 30 60 A 175 175 0 0 0 370 60 L 370 0" />
            <line x1="176" y1="18" x2="224" y2="18" strokeWidth="3" />
            <path d="M 0 300 L 400 300" />
            <path d="M 160 300 A 40 40 0 0 1 240 300" />
          </g>
          <circle cx="200" cy="30" r="8" fill="none" stroke="#151515" strokeWidth="2.2" />

          {/* Tracés au feutre : écran du 4, pénétration du meneur, plongeon du 5 */}
          <g fill="none" strokeLinecap="round" strokeLinejoin="round">
            <path d="M 200 250 L 200 205 L 150 160" stroke="#dc2626" strokeWidth="2.4" markerEnd="url(#bs-pen-red)" />
            <path d="M 150 150 L 185 190" stroke="#151515" strokeWidth="2.4" />
            <path d="M 178 196 L 192 184" stroke="#151515" strokeWidth="3.4" />
            <path d="M 250 150 C 250 120 238 95 230 74" stroke="#2563eb" strokeWidth="2.4" strokeDasharray="6 5" markerEnd="url(#bs-pen-blue)" />
          </g>
          <defs>
            <marker id="bs-pen-red" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="#dc2626" /></marker>
            <marker id="bs-pen-blue" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="#2563eb" /></marker>
          </defs>

          {DEFENSE.map(([x, y], i) => (
            <g key={i} transform={`translate(${x} ${y})`}><Magnet id="opp" rim="#4a0310" ink="#ffffff" label={String(i + 1)} /></g>
          ))}
          {horns.map((p) => {
            const [x, y] = p.steps[reduced ? 2 : 0]!;
            return (
              <g key={p.id} data-horns={p.id} transform={`translate(${x} ${y})`}>
                <Magnet id="team" rim="#071226" ink="#ffffff" label={p.id} />
              </g>
            );
          })}
        </g>

        {/* Tablette porte-feutres */}
        <rect x="120" y="330" width="200" height="14" rx="4" fill="url(#bs-alu)" />
        {[['#151515', 140], ['#dc2626', 190], ['#2563eb', 240]].map(([c, x]) => (
          <g key={String(c)} transform={`translate(${x} 333)`}>
            <rect width="40" height="7" rx="3.5" fill={String(c)} />
            <rect x="30" width="10" height="7" rx="3" fill="#e5e7eb" />
          </g>
        ))}
        <rect x="290" y="332" width="22" height="10" rx="2" fill="#3f3f46" />
      </svg>
    </div>
  );
}
