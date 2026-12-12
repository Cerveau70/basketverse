import {
  BRIDGE_VERSION, BridgeError,
  type BridgeCommand, type CommandMessage, type CommandPayloads, type CommandReplies, type EventMessage, type PrefValue, type VideoMetadata, type ReplyMessage, type SelectedFile,
} from './protocol';
import { assertCommand, eventError, isValidEvent, isValidReply, replyError, sanitizeType } from './validate';

/** Fonction injectée par le CefMessageRouter de JCEF côté Java. */
interface CefQuery {
  (q: { request: string; persistent?: boolean; onSuccess: (response: string) => void; onFailure: (code: number, message: string) => void }): number;
}

declare global {
  interface Window {
    cefQuery?: CefQuery;
    /** Point d'entrée des événements JavaFX → React (appelé via executeJavaScript). */
    __bvBridgeEvent?: (json: string) => void;
  }
}

export type Runtime = 'jcef' | 'browser';
type Listener = (e: EventMessage) => void;

interface Transport {
  readonly runtime: Runtime;
  send<C extends BridgeCommand>(msg: CommandMessage<C>): Promise<CommandReplies[C]>;
}

const DEFAULT_TIMEOUT_MS = 15_000;

function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function withTimeout<T>(p: Promise<T>, ms: number, type: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new BridgeError('TIMEOUT', `${type} : pas de réponse après ${ms} ms`)), ms);
    p.then((v) => { clearTimeout(timer); resolve(v); }, (e: unknown) => { clearTimeout(timer); reject(e); });
  });
}

/**
 * Transport desktop : JSON via cefQuery. Java revalide tout (origine, liste blanche, schéma) ;
 * ici, chaque réponse est elle-même validée contre le contrat avant d'être utilisée.
 */
class JcefTransport implements Transport {
  readonly runtime = 'jcef' as const;
  constructor(private readonly query: CefQuery) {}

  send<C extends BridgeCommand>(msg: CommandMessage<C>): Promise<CommandReplies[C]> {
    return new Promise((resolve, reject) => {
      this.query({
        request: JSON.stringify(msg),
        persistent: false,
        onSuccess: (raw) => {
          let reply: ReplyMessage;
          try {
            reply = JSON.parse(raw) as ReplyMessage;
          } catch {
            reject(new BridgeError('INTERNAL', 'Réponse du pont illisible'));
            return;
          }
          if (reply.v !== BRIDGE_VERSION) return reject(new BridgeError('UNSUPPORTED_VERSION', `Version ${String(reply.v)}`));
          if (!isValidReply(reply)) {
            console.warn(`[bridge] réponse hors contrat ignorée type=${sanitizeType(reply.type)} motif=${replyError()}`);
            return reject(new BridgeError('INTERNAL', 'Réponse du pont non conforme au contrat'));
          }
          if (reply.id !== msg.id) return reject(new BridgeError('INTERNAL', 'Identifiant de corrélation inattendu'));
          if (reply.error) return reject(new BridgeError(reply.error.code, reply.error.message));
          resolve(reply.payload as CommandReplies[C]);
        },
        onFailure: (_code, message) => {
          try {
            const reply = JSON.parse(message) as ReplyMessage;
            reject(new BridgeError(reply.error?.code ?? 'INTERNAL', reply.error?.message ?? message));
          } catch {
            reject(new BridgeError('INTERNAL', message));
          }
        },
      });
    });
  }
}

/** Morceaux d'exports vidéo en cours dans le navigateur. */
const browserExports = new Map<string, Uint8Array<ArrayBuffer>[]>();

/** Adaptateur de repli navigateur (§8.2) : input fichier, téléchargement HTTP, localStorage. */
class BrowserTransport implements Transport {
  readonly runtime = 'browser' as const;

  async send<C extends BridgeCommand>(msg: CommandMessage<C>): Promise<CommandReplies[C]> {
    // Mêmes règles que côté JavaFX : version, liste blanche, schéma ; rejet et journalisation (§8.2, R-07).
    assertCommand(msg);
    const handlers: { [K in BridgeCommand]: (p: CommandPayloads[K]) => Promise<CommandReplies[K]> } = {
      'file.open': (p) => pickFiles(p),
      'video.import': (p) => importBrowserVideo(p.source),
      'export.save': async (p) => {
        // Téléchargement HTTP (§8.2) : Blob plutôt qu'URL data:, sans limite de taille du navigateur.
        const base64 = p.payload.startsWith('data:') ? p.payload.slice(p.payload.indexOf(',') + 1) : p.payload;
        const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
        const url = URL.createObjectURL(new Blob([bytes], { type: p.type === 'pdf' ? 'application/pdf' : 'image/png' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = `${p.suggestedName}.${p.type}`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
        return { path: a.download };
      },
      'video.export': async (p) => {
        // Repli navigateur : morceaux assemblés en mémoire, téléchargement WebM (aucune conversion sans FFmpeg).
        if (p.format !== 'webm') throw new BridgeError('INVALID_PAYLOAD', 'Le navigateur exporte en WebM ; le MP4 demande l’application desktop.');
        const parts = browserExports.get(p.exportId) ?? [];
        if (p.index !== parts.length) throw new BridgeError('INVALID_PAYLOAD', 'Morceau inattendu');
        parts.push(Uint8Array.from(atob(p.chunk), (c) => c.charCodeAt(0)));
        browserExports.set(p.exportId, parts);
        if (!p.last) return { exportId: p.exportId, received: parts.length };
        browserExports.delete(p.exportId);
        const url = URL.createObjectURL(new Blob(parts, { type: 'video/webm' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = `${p.suggestedName}.webm`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 120_000);
        return { exportId: p.exportId, received: parts.length, path: a.download };
      },
      'notify.show': async (p) => {
        console.info(`[notification:${p.level}] ${p.title} — ${p.body}`);
        return { id: newId() };
      },
      'prefs.get': async (p) => {
        let value: PrefValue = null;
        try {
          const raw = localStorage.getItem(`bv.pref.${p.key}`);
          const parsed: unknown = raw === null ? null : JSON.parse(raw);
          // Même contrainte que le schéma : valeur scalaire uniquement.
          if (parsed === null || ['string', 'boolean', 'number'].includes(typeof parsed)) value = parsed as PrefValue;
        } catch { /* stockage indisponible : valeur par défaut */ }
        return { key: p.key, value };
      },
      'prefs.set': async (p) => {
        try { localStorage.setItem(`bv.pref.${p.key}`, JSON.stringify(p.value)); } catch { /* ignoré */ }
        return { key: p.key, value: p.value };
      },
      'app.info': async () => ({ version: __APP_VERSION__, os: detectOs(), runtime: 'browser' as const, bridgeVersion: BRIDGE_VERSION }),
    };
    const handler = handlers[msg.type] as (p: CommandPayloads[C]) => Promise<CommandReplies[C]>;
    return handler(msg.payload);
  }
}

function detectOs(): 'windows' | 'macos' | 'linux' {
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes('win')) return 'windows';
  if (ua.includes('mac')) return 'macos';
  return 'linux';
}

/** Fichiers choisis par l'input du navigateur, retrouvés par leur identifiant (URL blob). */
const browserFiles = new Map<string, File>();

/**
 * Import vidéo dans le navigateur : pas de conversion possible, la vidéo doit être lisible telle quelle
 * (Chrome et Edge lisent MP4/H.264 et WebM). Les métadonnées sont lues par un élément vidéo hors écran.
 */
async function importBrowserVideo(source: string): Promise<{ id: string; metadata: VideoMetadata }> {
  const file = browserFiles.get(source);
  if (!file) throw new BridgeError('INVALID_PAYLOAD', 'Source inconnue');
  const probe = document.createElement('video');
  probe.preload = 'metadata';
  probe.muted = true;
  const ok = await new Promise<boolean>((resolve) => {
    probe.addEventListener('loadedmetadata', () => resolve(true), { once: true });
    probe.addEventListener('error', () => resolve(false), { once: true });
    probe.src = source;
  });
  if (!ok) throw new BridgeError('INVALID_PAYLOAD', 'Format vidéo non lisible par ce navigateur (MP4/H.264 ou WebM attendu)');
  const metadata: VideoMetadata = {
    name: file.name,
    sizeBytes: file.size,
    status: 'ready',
    transcoded: false,
    url: source,
    durationMs: Number.isFinite(probe.duration) ? Math.round(probe.duration * 1000) : 0,
    width: probe.videoWidth,
    height: probe.videoHeight,
  };
  probe.removeAttribute('src');
  return { id: newId(), metadata };
}

function pickFiles(p: CommandPayloads['file.open']): Promise<{ files: SelectedFile[] }> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    if (p.accept) input.accept = p.accept.join(',');
    input.multiple = p.multiple ?? false;
    input.addEventListener('change', () => {
      const files = [...(input.files ?? [])].map((f) => {
        const url = URL.createObjectURL(f);
        browserFiles.set(url, f);
        return { handle: url, name: f.name, size: f.size, mime: f.type, url };
      });
      resolve({ files });
    });
    input.addEventListener('cancel', () => resolve({ files: [] }));
    input.click();
  });
}

class BridgeClient {
  private readonly transport: Transport;
  private readonly listeners = new Set<Listener>();

  constructor() {
    this.transport = typeof window !== 'undefined' && typeof window.cefQuery === 'function' ? new JcefTransport(window.cefQuery) : new BrowserTransport();
    if (typeof window !== 'undefined') {
      window.__bvBridgeEvent = (json: string) => {
        try {
          const e: unknown = JSON.parse(json);
          if (!isValidEvent(e)) {
            console.warn(`[bridge] événement hors contrat ignoré motif=${eventError()}`);
            return;
          }
          this.listeners.forEach((l) => l(e as EventMessage));
        } catch (err) {
          console.warn('[bridge] événement rejeté', err);
        }
      };
    }
  }

  get runtime(): Runtime {
    return this.transport.runtime;
  }

  /**
   * Envoie une commande de la liste blanche. Elle est validée contre le schéma avant l'envoi :
   * une commande non conforme est refusée ici, avant même d'atteindre Java (qui la refuserait aussi).
   */
  call<C extends BridgeCommand>(type: C, payload: CommandPayloads[C], timeoutMs = DEFAULT_TIMEOUT_MS): Promise<CommandReplies[C]> {
    const msg: CommandMessage<C> = { v: BRIDGE_VERSION, id: newId(), kind: 'command', type, timeoutMs, payload };
    try {
      assertCommand(msg);
    } catch (e) {
      return Promise.reject(e instanceof Error ? e : new Error(String(e)));
    }
    return withTimeout(this.transport.send(msg), timeoutMs, type);
  }

  /**
   * Accès brut réservé aux tests de sécurité (R-07) : envoie un message sans validation client, pour
   * vérifier que JavaFX le refuse de lui-même. En navigateur, l'adaptateur de repli applique les mêmes règles.
   */
  rawForSecurityTest(type: string, payload: unknown, envelope: Record<string, unknown> = {}): Promise<unknown> {
    const msg = { v: BRIDGE_VERSION, id: newId(), kind: 'command', type, payload, ...envelope } as unknown as CommandMessage;
    return withTimeout(this.transport.send(msg), 5000, type);
  }

  onEvent(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  async openFile(p: CommandPayloads['file.open']): Promise<SelectedFile[]> {
    // Le dialogue natif peut rester ouvert longtemps : délai généreux.
    const r = await this.call('file.open', p, 10 * 60_000);
    return r.files;
  }
}

export const bridge = new BridgeClient();
