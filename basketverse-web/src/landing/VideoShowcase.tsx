/**
 * Aperçu « Analyse vidéo » de la landing : une image de match (rendue avec la salle et les basketteurs 3D de
 * l'application, public/landing/video-frame.webp), les tracés colorés qui suivent les joueurs, les tags
 * d'événements et la timeline multi-pistes. Les tracés se dessinent et la tête de lecture avance au
 * défilement (GSAP, LandingPage) ; en mode réduit, tout est affiché dans son état final.
 *
 * Coordonnées en pixels de l'image (1600 × 900), relevées en projetant les positions 3D des joueurs.
 */
import { Circle, Crosshair, Mic, Pause, Scan } from 'lucide-react';

const FRAME = `${import.meta.env.BASE_URL}landing/video-frame.webp`;

type Pt = readonly [number, number];

/** Courbe lissée (Catmull-Rom → Bézier) passant par tous les points. */
function smooth(pts: readonly Pt[]): string {
  if (pts.length < 2) return '';
  let d = `M ${pts[0]![0]} ${pts[0]![1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C ${c1[0]!.toFixed(1)} ${c1[1]!.toFixed(1)}, ${c2[0]!.toFixed(1)} ${c2[1]!.toFixed(1)}, ${p2[0]} ${p2[1]}`;
  }
  return d;
}

/** Trajectoires (même ordre que les points mobiles `data-track-dot`). */
const TRACKS = [
  { id: 'dribble', color: '#f97316', dash: undefined, pts: [[506, 626], [663, 672], [835, 656], [917, 601]] as Pt[], label: 'Dribble' },
  { id: 'roll', color: '#22d3ee', dash: '14 10', pts: [[582, 562], [715, 529], [840, 505], [953, 494]] as Pt[], label: 'Roulé' },
  { id: 'cut', color: '#facc15', dash: '4 10', pts: [[1007, 835], [1079, 738], [1217, 669]] as Pt[], label: 'Coupe' },
] as const;

/** Anneau au sol (pieds) et étiquette au-dessus de la tête de chaque joueur suivi. */
const RINGS = [
  { at: [507, 630] as Pt, head: [488, 431] as Pt, color: '#f97316', name: '#4 Kofi' },
  { at: [583, 567] as Pt, head: [570, 383] as Pt, color: '#22d3ee', name: '#12 Ibrahim' },
  { at: [1007, 840] as Pt, head: [1025, 594] as Pt, color: '#facc15', name: '#9 Moussa' },
];

/** Événements de la timeline (0–1 sur la séquence) et leur piste. */
const LANES = [
  { label: 'Tir réussi', color: '#22c55e', marks: [0.12, 0.58, 0.83] },
  { label: 'Tir raté', color: '#ef4444', marks: [0.3, 0.71] },
  { label: 'Faute provoquée', color: '#eab308', marks: [0.46] },
  { label: 'Rebond off.', color: '#3b82f6', marks: [0.32, 0.74] },
];

const TAGS = [
  { at: 0.15, text: 'Pick & roll', tone: 'bg-white text-black' },
  { at: 0.45, text: 'Q2 · 17-8 s', tone: 'bg-black/70 text-white ring-1 ring-white/20' },
  { at: 0.7, text: 'Tête de raquette', tone: 'bg-black/70 text-white ring-1 ring-white/20' },
  { at: 0.9, text: 'Passe décisive → #12', tone: 'bg-[#f97316] text-black' },
];

export function VideoShowcase({ reduced }: { reduced: boolean }) {
  return (
    <figure className="overflow-hidden rounded-xl border border-white/10 bg-[#0b0b0c] shadow-[0_30px_80px_-30px_rgba(0,0,0,0.9)]">
      {/* Barre du lecteur */}
      <div className="flex items-center gap-3 border-b border-white/10 bg-[#111113] px-3 py-2 text-[11px] text-white/70">
        <span className="flex items-center gap-1.5 font-semibold text-white"><Circle className="size-2.5 fill-red-500 text-red-500" aria-hidden="true" />Analyse</span>
        <span className="truncate">Étoiles d'Abidjan — BASKETVERSE Démo · Q2</span>
        <span className="ml-auto hidden items-center gap-3 sm:flex">
          <span className="flex items-center gap-1"><Crosshair className="size-3.5" aria-hidden="true" />Tracés</span>
          <span className="flex items-center gap-1"><Mic className="size-3.5" aria-hidden="true" />Commentaire</span>
          <span className="flex items-center gap-1"><Scan className="size-3.5" aria-hidden="true" />Zoom 1,35×</span>
        </span>
      </div>

      {/* Image + calque d'annotation, dans le même référentiel (le zoom les entraîne ensemble) */}
      <div className="relative overflow-hidden">
        <svg viewBox="0 0 1600 900" className="block w-full" role="img"
          aria-label="Séquence de match annotée : dribble du meneur, roulé du pivot et coupe de l'ailier tracés en couleur sur la vidéo">
          <g data-zoom-frame>
            <image href={FRAME} width="1600" height="900" preserveAspectRatio="xMidYMid slice" />
            {/* Étalonnage : vignette et léger voile pour faire ressortir les tracés */}
            <rect width="1600" height="900" fill="url(#vs-vignette)" />
            {RINGS.map((r) => (
              <g key={r.name} transform={`translate(${r.at[0]} ${r.at[1]})`}>
                <ellipse rx="46" ry="15" fill="none" stroke={r.color} strokeWidth="4" opacity="0.95" />
                <ellipse rx="46" ry="15" fill={r.color} opacity="0.16" />
              </g>
            ))}
            {/* Le tracé visible garde son style (plein, pointillés) ; il se dévoile à travers un masque animé */}
            {TRACKS.map((t) => (
              <path key={t.id} d={smooth(t.pts)} fill="none" stroke={t.color} strokeWidth="7" strokeLinecap="round" mask={`url(#vs-mask-${t.id})`}
                strokeDasharray={t.dash} markerEnd={`url(#vs-arrow-${t.id})`} style={{ filter: 'drop-shadow(0 2px 3px rgba(0,0,0,0.6))' }} />
            ))}
            {/* Passe : pointillés blancs du porteur vers le pivot */}
            <path d="M 917 601 Q 950 545 953 494" fill="none" stroke="#ffffff" strokeWidth="4" strokeDasharray="10 9" opacity="0.9" />
            {TRACKS.map((t) => {
              const end = t.pts[t.pts.length - 1]!;
              const start = t.pts[0]!;
              const at = reduced ? end : start;
              return <circle key={t.id} data-track-dot cx={at[0]} cy={at[1]} r="13" fill={t.color} stroke="#0b0b0c" strokeWidth="4" />;
            })}
            {RINGS.map((r) => (
              <g key={`l-${r.name}`} transform={`translate(${r.head[0] - 64} ${r.head[1] - 52})`}>
                <rect width="128" height="34" rx="6" fill="rgba(11,11,12,0.82)" stroke={r.color} strokeWidth="2" />
                <path d="M 56 34 L 64 44 L 72 34 Z" fill={r.color} />
                <text x="64" y="23" textAnchor="middle" fontSize="19" fontWeight="700" fill="#fff" fontFamily="Inter, system-ui, sans-serif">{r.name}</text>
              </g>
            ))}
          </g>
          <defs>
            <radialGradient id="vs-vignette" cx="50%" cy="50%" r="75%">
              <stop offset="60%" stopColor="#000" stopOpacity="0" />
              <stop offset="100%" stopColor="#000" stopOpacity="0.55" />
            </radialGradient>
            {TRACKS.map((t) => (
              <mask key={`m-${t.id}`} id={`vs-mask-${t.id}`} maskUnits="userSpaceOnUse" x="0" y="0" width="1600" height="900">
                <path data-track d={smooth(t.pts)} fill="none" stroke="#fff" strokeWidth="40" strokeLinecap="round" />
              </mask>
            ))}
            {TRACKS.map((t) => (
              <marker key={t.id} id={`vs-arrow-${t.id}`} viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill={t.color} />
              </marker>
            ))}
          </defs>
        </svg>

        {/* Tags d'événements : apparaissent au fil de la lecture */}
        <ul className="pointer-events-none absolute left-3 top-3 flex max-w-[60%] flex-wrap gap-1.5" aria-label="Tags de la séquence">
          {TAGS.map((t) => (
            <li key={t.text} data-tag-at={t.at} style={{ opacity: reduced ? 1 : 0 }}
              className={`rounded px-2 py-0.5 text-[11px] font-semibold shadow ${t.tone}`}>{t.text}</li>
          ))}
        </ul>
        <span className="absolute bottom-3 left-3 rounded bg-black/70 px-2 py-0.5 font-mono text-[11px] text-white">
          <Pause className="mr-1 inline size-3 align-[-2px]" aria-hidden="true" />0:12.40 · ralenti 0,5×
        </span>
      </div>

      {/* Timeline multi-pistes */}
      <div className="border-t border-white/10 bg-[#0f0f11] px-3 py-2.5">
        <div className="relative grid gap-1.5" data-timeline>
          {LANES.map((l) => (
            <div key={l.label} className="grid grid-cols-[6.5rem_1fr] items-center gap-2 text-[10px] text-white/60">
              <span className="flex items-center gap-1.5 truncate"><span className="size-2 shrink-0 rounded-full" style={{ background: l.color }} />{l.label}</span>
              <span className="relative h-2.5 rounded-sm bg-white/[0.06]">
                {l.marks.map((m) => (
                  <span key={m} className="absolute top-0 h-full w-2.5 rounded-sm" style={{ left: `calc(${m * 100}% - 5px)`, background: l.color }} />
                ))}
              </span>
            </div>
          ))}
          {/* Tête de lecture, synchronisée avec le défilement */}
          <span data-playhead aria-hidden="true" className="pointer-events-none absolute -bottom-1 -top-1 w-0.5 bg-white shadow-[0_0_8px_#fff]"
            style={{ left: `calc(6.5rem + 0.5rem + (100% - 7rem) * ${reduced ? 0.62 : 0})` }} />
        </div>
      </div>
      <figcaption className="sr-only">Exemple : image rendue avec les joueurs 3D de BASKETVERSE, annotations synchronisées sur la vidéo.</figcaption>
    </figure>
  );
}
