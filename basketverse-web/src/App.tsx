import { lazy, Suspense, useEffect, useState } from 'react';
import { bridge } from './bridge/client';
import { BridgePrototype } from './prototypes/bridge/BridgePrototype';
import { VideoPrototype } from './prototypes/video/VideoPrototype';

// Three.js n'est chargé qu'à l'ouverture de l'onglet (ouverture d'un module < 2 s, NF-01).
const Scene3DPrototype = lazy(() => import('./prototypes/scene3d/Scene3DPrototype').then((m) => ({ default: m.Scene3DPrototype })));

const TABS = [
  { id: 'video', label: 'Vidéo annotée' },
  { id: 'scene', label: 'Scène 3D' },
  { id: 'bridge', label: 'Pont' },
] as const;
type TabId = (typeof TABS)[number]['id'];

function initialTab(): TabId {
  const h = window.location.hash.slice(1);
  return TABS.some((t) => t.id === h) ? (h as TabId) : 'video';
}

export function App() {
  const [tab, setTab] = useState<TabId>(initialTab);
  useEffect(() => {
    const onHash = () => setTab(initialTab());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const select = (id: TabId) => {
    setTab(id);
    window.history.replaceState(null, '', `#${id}`);
  };

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand__ball" aria-hidden="true" />
          BASKETVERSE <span className="brand__tag">Phase 0 · prototypes</span>
        </div>
        <nav className="tabs" role="tablist" aria-label="Prototypes">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className="tab" onClick={() => select(t.id)}>
              {t.label}
            </button>
          ))}
        </nav>
        <span className="badge">{bridge.runtime === 'jcef' ? 'Desktop' : 'Navigateur'}</span>
      </header>
      <main className="main">
        {tab === 'video' && <VideoPrototype />}
        {tab === 'scene' && (
          <Suspense fallback={<p className="muted">Chargement de la scène…</p>}>
            <Scene3DPrototype />
          </Suspense>
        )}
        {tab === 'bridge' && <BridgePrototype />}
      </main>
    </div>
  );
}
