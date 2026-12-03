import { lazy, Suspense } from 'react';
import { NavLink, useParams } from 'react-router';
import { BridgePrototype } from '@/prototypes/bridge/BridgePrototype';
import { VideoPrototype } from '@/prototypes/video/VideoPrototype';
import { cn } from '@/lib/utils';
import '@/prototypes/prototypes.css';

const Scene3DPrototype = lazy(() => import('@/prototypes/scene3d/Scene3DPrototype').then((m) => ({ default: m.Scene3DPrototype })));

const TABS = [
  { id: 'video', label: 'Vidéo annotée' },
  { id: 'scene', label: 'Scène 3D' },
  { id: 'pont', label: 'Pont' },
] as const;

/** Prototypes du jalon J0, conservés comme bancs d'essai. */
export function PrototypesPage({ base = '/prototypes' }: { base?: string }) {
  const { id = 'video' } = useParams();
  return (
    <div className="flex h-full flex-col gap-4">
      <nav className="flex gap-1" aria-label="Prototypes">
        {TABS.map((t) => (
          <NavLink key={t.id} to={`${base}/${t.id}`}
            className={({ isActive }) => cn('rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:bg-accent hover:text-foreground', isActive && 'bg-accent text-foreground shadow-[inset_0_-2px_0_var(--primary)]')}>
            {t.label}
          </NavLink>
        ))}
      </nav>
      <div className="min-h-0 flex-1">
        {id === 'video' && <VideoPrototype />}
        {id === 'scene' && <Suspense fallback={<p className="text-muted-foreground">Chargement de la scène…</p>}><Scene3DPrototype /></Suspense>}
        {id === 'pont' && <BridgePrototype />}
      </div>
    </div>
  );
}
