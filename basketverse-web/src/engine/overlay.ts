import type { Keyframe } from './timeline';

/** Surimpression telle que décrite dans l'OpenAPI (schéma Overlay) et le modèle §9. */
export interface Overlay {
  readonly id: string;
  readonly type: 'point' | 'curve';
  readonly color: string;
  readonly size: number;
  readonly label?: string;
  readonly style?: 'solid' | 'dashed' | 'arrow';
  readonly kind?: 'movement' | 'pass' | 'dribble' | 'run';
  readonly reveal?: 'progressive' | 'full';
  readonly keyframes: readonly Keyframe[];
}

export interface OverlayDocument {
  readonly fps?: number;
  readonly overlays: readonly Overlay[];
}
