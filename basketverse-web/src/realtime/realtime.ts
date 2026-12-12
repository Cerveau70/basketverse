/**
 * Canal temps réel (feuille de route, phase 6b : « tableau de bord temps réel via WebSocket »).
 * Le serveur ne pousse que des signaux « changement » (équipe + domaine) ; les écrans rechargent leurs
 * données par l'API REST, avec les droits habituels. Connexion par ticket à usage unique, reconnexion
 * automatique avec délai croissant, réabonnement à l'équipe active.
 */
import { api } from '@/api/client';

export type RealtimeStatus = 'off' | 'connecting' | 'live';
export interface ChangeSignal { teamId: string; topic: string; at: string }
type Listener = (s: ChangeSignal) => void;

/** Délai avant la n-ième tentative de reconnexion : 1 s, 2 s, 4 s… plafonné à 30 s. */
export function backoffDelay(attempt: number): number {
  return Math.min(30_000, 1000 * 2 ** Math.max(0, Math.min(attempt, 5)));
}

/** Lecture défensive d'un message serveur ; null si ce n'est pas un signal de changement valide. */
export function parseSignal(text: string): ChangeSignal | null {
  try {
    const m = JSON.parse(text) as Record<string, unknown>;
    if (m.type !== 'changed' || typeof m.teamId !== 'string' || typeof m.topic !== 'string') return null;
    return { teamId: m.teamId, topic: m.topic, at: typeof m.at === 'string' ? m.at : '' };
  } catch {
    return null;
  }
}

class RealtimeClient {
  private ws: WebSocket | null = null;
  private team: string | null = null;
  private attempt = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private ping: ReturnType<typeof setInterval> | null = null;
  private users = 0;
  private listeners = new Set<Listener>();
  private statusListeners = new Set<(s: RealtimeStatus) => void>();
  status: RealtimeStatus = 'off';

  /** Un écran utilise le canal pour l'équipe donnée ; retourne la fonction de libération. */
  acquire(teamId: string): () => void {
    this.users++;
    if (this.team !== teamId) {
      this.team = teamId;
      this.sendSubscribe();
    }
    if (!this.ws && !this.timer) this.connect();
    return () => {
      this.users = Math.max(0, this.users - 1);
      // Fermeture différée : la navigation entre deux écrans abonnés ne coupe pas la connexion
      setTimeout(() => this.users === 0 && this.close(), 2000);
    };
  }

  onChange(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  onStatus(l: (s: RealtimeStatus) => void): () => void {
    this.statusListeners.add(l);
    return () => this.statusListeners.delete(l);
  }

  private setStatus(s: RealtimeStatus) {
    if (this.status === s) return;
    this.status = s;
    this.statusListeners.forEach((l) => l(s));
  }

  private async connect() {
    if (typeof WebSocket === 'undefined' || this.users === 0) return;
    this.setStatus('connecting');
    let url: string;
    try {
      url = (await api<{ url: string }>('/realtime/ticket', { method: 'POST', body: '{}' })).url;
    } catch {
      this.retry();
      return;
    }
    if (this.users === 0) return this.setStatus('off');
    const ws = new WebSocket(url);
    this.ws = ws;
    ws.onopen = () => {
      this.attempt = 0;
      this.sendSubscribe();
      this.ping = setInterval(() => ws.readyState === WebSocket.OPEN && ws.send('{"type":"ping"}'), 30_000);
    };
    ws.onmessage = (e) => {
      const text = String(e.data);
      if (text.includes('"subscribed"')) this.setStatus('live');
      const s = parseSignal(text);
      if (s && s.teamId === this.team) this.listeners.forEach((l) => l(s));
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.cleanup();
      this.retry();
    };
  }

  private sendSubscribe() {
    if (this.ws?.readyState === WebSocket.OPEN && this.team) {
      this.ws.send(JSON.stringify({ type: 'subscribe', teamId: this.team }));
    }
  }

  private retry() {
    this.setStatus(this.users > 0 ? 'connecting' : 'off');
    if (this.users === 0 || this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.connect();
    }, backoffDelay(this.attempt++));
  }

  private cleanup() {
    if (this.ping) clearInterval(this.ping);
    this.ping = null;
    this.ws = null;
  }

  private close() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const ws = this.ws;
    this.cleanup();
    ws?.close(1000);
    this.team = null;
    this.attempt = 0;
    this.setStatus('off');
  }
}

export const realtime = new RealtimeClient();
