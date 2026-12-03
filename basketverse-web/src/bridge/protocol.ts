/**
 * Types TypeScript du contrat `contracts/bridge/bridge.schema.json` (v1).
 * Toute évolution du schéma incrémente BRIDGE_VERSION et met à jour ce fichier.
 */

export const BRIDGE_VERSION = 1 as const;

export const BRIDGE_COMMANDS = ['file.open', 'video.import', 'export.save', 'notify.show', 'prefs.get', 'prefs.set', 'app.info'] as const;
export type BridgeCommand = (typeof BRIDGE_COMMANDS)[number];

export type PrefKey = 'theme' | 'reducedMotion' | 'sounds' | 'locale' | 'lastTeamId';

export interface CommandPayloads {
  'file.open': { accept?: string[]; multiple?: boolean };
  'video.import': { source: string };
  'export.save': { type: 'png' | 'pdf'; payload: string; suggestedName: string };
  'notify.show': { title: string; body: string; level: 'info' | 'success' | 'warning' | 'error' };
  'prefs.get': { key: PrefKey };
  'prefs.set': { key: PrefKey; value: unknown };
  'app.info': Record<string, never>;
}

export interface SelectedFile {
  /** Identifiant opaque émis par JavaFX, ou URL blob: en navigateur. */
  handle: string;
  name: string;
  size: number;
  mime: string;
  /** URL lisible par le lecteur (fichier local servi par l'origine de l'application, ou blob:). */
  url: string;
}

export interface CommandReplies {
  'file.open': { files: SelectedFile[] };
  'video.import': { id: string; metadata: Record<string, unknown> };
  'export.save': { path: string };
  'notify.show': { id: string };
  'prefs.get': { key: PrefKey; value: unknown };
  'prefs.set': { key: PrefKey; value: unknown };
  'app.info': { version: string; os: 'windows' | 'macos' | 'linux'; runtime: 'jcef' | 'browser'; chromium?: string };
}

export type BridgeErrorCode = 'UNKNOWN_COMMAND' | 'INVALID_PAYLOAD' | 'UNSUPPORTED_VERSION' | 'TIMEOUT' | 'CANCELLED' | 'IO_ERROR' | 'INTERNAL';

export class BridgeError extends Error {
  constructor(readonly code: BridgeErrorCode, message: string) {
    super(message);
    this.name = 'BridgeError';
  }
}

export interface CommandMessage<C extends BridgeCommand = BridgeCommand> {
  v: typeof BRIDGE_VERSION;
  id: string;
  kind: 'command';
  type: C;
  timeoutMs?: number;
  payload: CommandPayloads[C];
}

export interface ReplyMessage {
  v: typeof BRIDGE_VERSION;
  id: string;
  kind: 'reply';
  type: string;
  payload?: unknown;
  error?: { code: BridgeErrorCode; message: string };
}

export interface EventMessage {
  v: typeof BRIDGE_VERSION;
  id: string;
  kind: 'event';
  type: 'system.event' | 'notify.clicked' | 'prefs.changed';
  payload: Record<string, unknown>;
}

export function isBridgeCommand(x: string): x is BridgeCommand {
  return (BRIDGE_COMMANDS as readonly string[]).includes(x);
}
