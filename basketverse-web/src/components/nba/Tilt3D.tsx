/** Carte qui s'incline en 3D sous le pointeur, avec un reflet. Immobile si les animations sont réduites. */
import { useRef, type PointerEvent, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { useAnimationLevel } from '@/theme/motion';

export function Tilt3D({ children, className, max = 9 }: { children: ReactNode; className?: string; max?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const full = useAnimationLevel() === 'full';
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!full || !el || e.pointerType === 'touch') return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    el.style.setProperty('--rx', `${((0.5 - y) * max).toFixed(2)}deg`);
    el.style.setProperty('--ry', `${((x - 0.5) * max).toFixed(2)}deg`);
    el.style.setProperty('--gx', `${(x * 100).toFixed(0)}%`);
    el.style.setProperty('--gy', `${(y * 100).toFixed(0)}%`);
  };
  const leave = () => {
    ref.current?.style.setProperty('--rx', '0deg');
    ref.current?.style.setProperty('--ry', '0deg');
  };
  return (
    <div className="[perspective:900px]">
      <div ref={ref} onPointerMove={move} onPointerLeave={leave}
        className={cn('group/tilt relative h-full transition-transform duration-200 ease-out [transform-style:preserve-3d] [transform:rotateX(var(--rx,0deg))_rotateY(var(--ry,0deg))]', className)}>
        {children}
        <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-0 transition-opacity duration-200 group-hover/tilt:opacity-100 [background:radial-gradient(circle_at_var(--gx,50%)_var(--gy,50%),rgba(255,255,255,0.22),transparent_55%)]" />
      </div>
    </div>
  );
}
