import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAnimationLevel } from '@/theme/motion';
import { placeCard, type Placement } from './tours';
import { useTour } from './tourStore';

interface Rect { x: number; y: number; w: number; h: number }
const PAD = 6;

/** Élément éclairé : mesuré à chaque image tant que l'étape dure (navigation, repli du menu, redimensionnement). */
function useTargetRect(target: string | undefined, stepId: string): Rect | null {
  const [rect, setRect] = useState<Rect | null>(null);
  useEffect(() => {
    if (!target) {
      setRect(null);
      return;
    }
    let raf = 0;
    let last = '';
    const measure = () => {
      const el = document.querySelector<HTMLElement>(`[data-tour="${CSS.escape(target)}"]`);
      const r = el?.getBoundingClientRect();
      const next = r && r.width > 0 ? { x: r.left - PAD, y: r.top - PAD, w: r.width + PAD * 2, h: r.height + PAD * 2 } : null;
      const sig = next ? `${next.x}|${next.y}|${next.w}|${next.h}` : '';
      if (sig !== last) {
        last = sig;
        setRect(next);
        if (el) el.scrollIntoView({ block: 'nearest' });
      }
      raf = requestAnimationFrame(measure);
    };
    measure();
    return () => cancelAnimationFrame(raf);
  }, [target, stepId]);
  return rect;
}

/**
 * Visite guidée (F-IMM-03) : voile assombri avec une découpe sur l'élément présenté, carte d'explication
 * à côté. Clavier : → ou Entrée pour continuer, ← pour revenir, Échap pour quitter (NF-07).
 */
export function TourOverlay() {
  const { key, steps, index, go, end } = useTour();
  const step = key ? steps[index] : undefined;
  const navigate = useNavigate();
  const rect = useTargetRect(step?.target, step?.id ?? '');
  const cardRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number; placement: Placement }>({ x: 0, y: 0, placement: 'center' });
  const animations = useAnimationLevel();
  const last = index === steps.length - 1;

  // L'étape ouvre l'écran du module présenté
  useEffect(() => {
    if (step?.route) navigate(step.route);
  }, [step?.id, step?.route, navigate]);

  useLayoutEffect(() => {
    const c = cardRef.current;
    if (!c) return;
    setPos(placeCard(rect, { w: c.offsetWidth, h: c.offsetHeight }, { w: window.innerWidth, h: window.innerHeight }));
  }, [rect, step?.id]);

  useEffect(() => {
    if (!step) return;
    cardRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        end('SKIPPED');
      } else if (e.key === 'ArrowRight' || (e.key === 'Enter' && e.target === cardRef.current)) {
        e.preventDefault();
        if (last) end('COMPLETED');
        else go(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        go(-1);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [step, last, go, end]);

  if (!step) return null;
  const smooth = animations === 'full' ? 'transition-all duration-300 ease-out' : '';
  return createPortal(
    <div className="fixed inset-0 z-[100]" data-testid="tour">
      {/* Voile : bloque les clics pendant la visite, sauf sur la carte */}
      <svg className="absolute inset-0 size-full" aria-hidden="true">
        <defs>
          <mask id="tour-hole">
            <rect width="100%" height="100%" fill="white" />
            {rect && <rect className={smooth} x={rect.x} y={rect.y} width={rect.w} height={rect.h} rx={10} fill="black" />}
          </mask>
        </defs>
        <rect width="100%" height="100%" fill="rgb(0 0 0 / 0.62)" mask="url(#tour-hole)" />
        {rect && <rect className={`${smooth} fill-none stroke-primary`} x={rect.x} y={rect.y} width={rect.w} height={rect.h} rx={10} strokeWidth={2} />}
      </svg>
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        tabIndex={-1}
        className={`absolute w-[min(22rem,calc(100vw-2rem))] rounded-xl border bg-popover p-4 text-popover-foreground shadow-2xl outline-none ${smooth}`}
        style={{ left: pos.x, top: pos.y }}
        data-placement={pos.placement}
      >
        <div className="mb-1 flex items-start justify-between gap-3">
          <p className="text-xs font-medium uppercase tracking-wide text-primary">Visite guidée · {index + 1} / {steps.length}</p>
          <button type="button" onClick={() => end('SKIPPED')} className="-m-1 rounded p-1 text-muted-foreground hover:text-foreground" aria-label="Quitter la visite">
            <X className="size-4" />
          </button>
        </div>
        <h2 id="tour-title" className="text-lg font-bold">{step.title}</h2>
        <p id="tour-body" className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{step.body}</p>
        <div className="mt-4 flex items-center justify-between gap-2">
          <div className="flex gap-1" aria-hidden="true">
            {steps.map((s, i) => <span key={s.id} className={`h-1.5 rounded-full ${i === index ? 'w-4 bg-primary' : 'w-1.5 bg-muted-foreground/40'} ${smooth}`} />)}
          </div>
          <div className="flex gap-2">
            {index > 0 && <Button variant="ghost" size="sm" onClick={() => go(-1)}><ChevronLeft />Précédent</Button>}
            {index === 0 && <Button variant="ghost" size="sm" onClick={() => end('SKIPPED')}>Plus tard</Button>}
            <Button size="sm" onClick={() => (last ? end('COMPLETED') : go(1))}>
              {last ? 'Terminer' : <>Suivant<ChevronRight /></>}
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
