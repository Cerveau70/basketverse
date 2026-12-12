/** Nombre qui défile jusqu'à sa valeur (tableau d'affichage). La valeur finale est affichée d'emblée si les animations sont réduites. */
import { useEffect, useRef, useState } from 'react';
import { useAnimationLevel } from '@/theme/motion';

export function CountUp({ value, decimals = 0, durationMs = 900 }: { value: number; decimals?: number; durationMs?: number }) {
  const full = useAnimationLevel() === 'full';
  const [shown, setShown] = useState(full ? 0 : value);
  const from = useRef(0);
  useEffect(() => {
    if (!full) { setShown(value); return; }
    const start = performance.now();
    const origin = from.current;
    let raf = 0;
    const tick = (now: number) => {
      const k = Math.min(1, Math.max(0, (now - start) / durationMs));
      const v = origin + (value - origin) * (1 - (1 - k) ** 3);
      from.current = v;
      setShown(v);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, full, durationMs]);
  const text = (n: number) => n.toLocaleString('fr-FR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return <span className="tabular-nums"><span aria-hidden="true">{text(shown)}</span><span className="sr-only">{text(value)}</span></span>;
}
