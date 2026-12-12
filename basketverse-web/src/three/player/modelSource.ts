/**
 * Modèles .glb facultatifs du basketteur (public/models/). Avant de demander un modèle à three.js, on
 * vérifie qu'il existe vraiment : un serveur de développement ou le serveur local de l'application desktop
 * peuvent répondre « 200 » avec la page index.html pour un fichier absent. Sans modèle valide, la scène
 * utilise le joueur procédural, sans erreur ni requête répétée.
 */
import type { PlayerAction } from './poses';

export const DEFAULT_MODEL = 'models/basketball-player.glb';

/** URL d'un fichier de public/, valable en navigateur, depuis un build à base relative et dans JCEF. */
export function publicUrl(path: string): string {
  const base = (import.meta.env?.BASE_URL as string | undefined) ?? '/';
  return `${base.endsWith('/') ? base : `${base}/`}${path.replace(/^\/+/, '')}`;
}

/** Réponse acceptable pour un modèle binaire glTF : ni page HTML de repli, ni fichier vide. */
export function looksLikeModel(status: number, contentType: string | null, contentLength: string | null): boolean {
  if (status < 200 || status >= 300) return false;
  const type = (contentType ?? '').toLowerCase();
  if (type.includes('text/html')) return false;
  if (contentLength !== null && Number(contentLength) === 0) return false;
  return true;
}

const probes = new Map<string, Promise<boolean>>();

/** Le modèle est-il disponible ? Une seule vérification par URL et par session. */
export function modelAvailable(url: string): Promise<boolean> {
  const hit = probes.get(url);
  if (hit) return hit;
  const p = (typeof fetch === 'undefined'
    ? Promise.resolve(false)
    : fetch(url, { method: 'HEAD', cache: 'no-cache' })
      .then((r) => looksLikeModel(r.status, r.headers.get('content-type'), r.headers.get('content-length')))
      .catch(() => false));
  probes.set(url, p);
  return p;
}

/** Noms de clips d'animation reconnus dans un .glb, par action (insensible à la casse). */
const CLIP_NAMES: Record<PlayerAction, string[]> = {
  idle: ['idle', 'stand', 'repos'],
  run: ['run', 'jog', 'sprint', 'course'],
  dribble: ['dribble'],
  shoot: ['shoot', 'shot', 'jumpshot', 'tir'],
  pass: ['pass', 'passe'],
  defend: ['defend', 'defense', 'défense', 'guard'],
};

/** Clip à jouer pour une action : correspondance par nom, sinon le premier clip, sinon aucun. */
export function pickClip(names: readonly string[], action: PlayerAction): number {
  const lower = names.map((n) => n.toLowerCase());
  for (const key of CLIP_NAMES[action]) {
    const i = lower.findIndex((n) => n.includes(key));
    if (i >= 0) return i;
  }
  return names.length > 0 ? 0 : -1;
}
