/**
 * Emblème BASKETVERSE (public/brand/logo.webp, fond transparent). Version 2× pour les écrans haute densité.
 * Chemin relatif à la base du build : fonctionne en navigateur, en build servi et dans JCEF.
 */
import { cn } from '@/lib/utils';

const BASE = import.meta.env.BASE_URL;
export const LOGO_SRC = `${BASE}brand/logo.webp`;
const LOGO_2X = `${BASE}brand/logo@2x.webp`;

export function BrandLogo({ className, decorative = false }: { className?: string | undefined; decorative?: boolean }) {
  return (
    <img
      src={LOGO_SRC}
      srcSet={`${LOGO_SRC} 1x, ${LOGO_2X} 2x`}
      alt={decorative ? '' : 'BASKETVERSE'}
      aria-hidden={decorative || undefined}
      width={640}
      height={419}
      decoding="async"
      draggable={false}
      className={cn('block h-auto w-auto select-none object-contain', className)}
    />
  );
}
