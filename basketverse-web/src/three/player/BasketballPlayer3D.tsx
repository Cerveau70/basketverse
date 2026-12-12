/**
 * Point d'entrée unique du basketteur 3D (landing, préchargement, inspecteur, replay).
 *
 *   1. Si un modèle .glb est présent (public/models/basketball-player.glb, ou `modelUrl`), il est chargé.
 *   2. Sinon — ou pendant le chargement, ou si le fichier est invalide — le joueur procédural articulé
 *      s'affiche : il n'y a jamais d'écran vide ni d'erreur visible, même au premier lancement.
 *
 * Le joueur procédural est aussi forcé en qualité « low » et en mode réduit, pour tenir 60 i/s (NF-01).
 */
import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { DEFAULT_MODEL, modelAvailable, publicUrl } from './modelSource';
import type { PlayerAction, PoseOptions } from './poses';
import { ProceduralPlayer } from './ProceduralPlayer';

export type { PlayerAction } from './poses';

/** Chargeur glTF téléchargé seulement si un modèle existe vraiment. */
const GlbPlayer = lazy(async () => ({ default: (await import('./GlbPlayer')).GlbPlayer }));

export interface BasketballPlayer3DProps {
  /** Identifiant stable (teinte de peau, désynchronisation) */
  id: string;
  number: number | string;
  /** Couleur du maillot (#rrggbb) */
  color: string;
  action: PlayerAction;
  /** Taille du joueur (cm) : met le modèle à l'échelle (2,00 m par défaut) */
  heightCm?: number | null | undefined;
  /** Main forte (dribble, tir) */
  hand?: 'LEFT' | 'RIGHT' | null | undefined;
  withBall?: boolean | undefined;
  animate?: boolean | undefined;
  castShadow?: boolean | undefined;
  detail?: 'high' | 'low' | undefined;
  timeOffset?: number | undefined;
  shootPeriod?: number | undefined;
  /** Modèle .glb à utiliser ; `false` : toujours le joueur procédural */
  modelUrl?: string | false | undefined;
  shoe?: string | undefined;
}

/** Repli silencieux si le .glb est illisible : le joueur procédural prend le relais. */
class ModelBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }
  override componentDidCatch(error: unknown): void {
    console.warn('[BASKETVERSE] Modèle 3D illisible, joueur procédural utilisé :', error);
  }
  override render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** Modèle .glb disponible pour cette URL (null tant que la vérification n'a pas répondu). */
function useModel(url: string | false): string | null {
  const [ok, setOk] = useState<string | null>(null);
  useEffect(() => {
    if (!url) {
      setOk(null);
      return;
    }
    let alive = true;
    void modelAvailable(url).then((yes) => alive && setOk(yes ? url : null));
    return () => {
      alive = false;
    };
  }, [url]);
  return ok;
}

export function BasketballPlayer3D(props: BasketballPlayer3DProps) {
  const { id, number, color, action, heightCm, hand, withBall, animate = true, castShadow, detail = 'high', timeOffset, shootPeriod, modelUrl, shoe } = props;
  const url = useModel(modelUrl === false || detail === 'low' ? false : modelUrl ?? publicUrl(DEFAULT_MODEL));
  const scale = (heightCm ?? 200) / 200;
  const poseOptions: PoseOptions = { hand: hand === 'LEFT' ? 0 : 1, ...(shootPeriod ? { shootPeriod } : {}) };

  const procedural = (
    <ProceduralPlayer id={id} color={color} number={String(number)} action={action} withBall={withBall} animate={animate}
      castShadow={castShadow} detail={detail} timeOffset={timeOffset} poseOptions={poseOptions} shoe={shoe} />
  );

  return (
    <group scale={scale}>
      {url ? (
        <ModelBoundary fallback={procedural}>
          <Suspense fallback={procedural}>
            <GlbPlayer url={url} color={color} action={action} animate={animate} castShadow={castShadow} timeOffset={timeOffset} />
          </Suspense>
        </ModelBoundary>
      ) : procedural}
    </group>
  );
}
