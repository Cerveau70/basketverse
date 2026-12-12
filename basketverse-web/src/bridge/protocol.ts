/**
 * Types TypeScript du contrat `contracts/bridge/bridge.schema.json` (v1).
 * Toute évolution du schéma incrémente BRIDGE_VERSION et met à jour ce fichier.
 */

export const BRIDGE_VERSION = 1 as const;

export const BRIDGE_COMMANDS = ['file.open', 'video.import', 'export.save', 'video.export', 'notify.show', 'prefs.get', 'prefs.set', 'app.info'] as const;
export type BridgeCommand = (typeof BRIDGE_COMMANDS)[number];

export type PrefKey = 'theme' | 'reducedMotion' | 'sounds' | 'locale' | 'lastTeamId';
/** Valeur scalaire uniquement (le schéma refuse objets et tableaux). */
export type PrefValue = string | boolean | number | null;

export interface CommandPayloads {
  'file.open': { accept?: string[]; multiple?: boolean };
  'video.import': { source: string };
  'export.save': { type: 'png' | 'pdf'; payload: string; suggestedName: string };
  /** Vidéo annotée (F-VID-10) envoyée par morceaux base64 ; JavaFX l'enregistre et, en MP4, la convertit. */
  'video.export': { exportId: string; index: number; last: boolean; chunk: string; format: 'webm' | 'mp4'; suggestedName: string };
  'notify.show': { title: string; body: string; level: 'info' | 'success' | 'warning' | 'error' };
  'prefs.get': { key: PrefKey };
  'prefs.set': { key: PrefKey; value: PrefValue };
  'app.info': Record<string, never>;
}

/** Métadonnées d'une vidéo importée (url présente seulement quand status vaut « ready »). */
export interface VideoMetadata {
  name: string;
  sizeBytes: number;
  status: 'processing' | 'ready' | 'failed';
  /** Vrai si JavaFX a converti la vidéo en WebM (VP9 + Opus), le Chromium embarqué ne lisant pas le H.264. */
  transcoded: boolean;
  url?: string;
  durationMs?: number;
  width?: number;
  height?: number;
  fps?: number;
  videoCodec?: string;
  audioCodec?: string;
}

export interface VideoProgress {
  id: string;
  status: VideoMetadata['status'];
  /** 0 à 1 */
  progress: number;
  metadata?: VideoMetadata;
  message?: string;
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
  'video.import': { id: string; metadata: VideoMetadata };
  'export.save': { path: string };
  'video.export': { exportId: string; received: number; path?: string };
  'notify.show': { id: string };
  'prefs.get': { key: PrefKey; value: PrefValue };
  'prefs.set': { key: PrefKey; value: PrefValue };
  'app.info': AppInfo;
}

export interface AppInfo {
  version: string;
  os: 'windows' | 'macos' | 'linux';
  runtime: 'jcef' | 'browser';
  bridgeVersion: typeof BRIDGE_VERSION;
  chromium?: string;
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

export interface SystemEvent {
  type: 'shortcut' | 'suspend' | 'resume' | 'close-requested';
  shortcut?: string;
}

interface EventBase<T extends string, P> {
  v: typeof BRIDGE_VERSION;
  id: string;
  kind: 'event';
  type: T;
  payload: P;
}

/** Événements JavaFX → React, validés contre le schéma avant d'être distribués. */
export type EventMessage =
  | EventBase<'system.event', SystemEvent>
  | EventBase<'notify.clicked', { id: string }>
  | EventBase<'prefs.changed', { key: PrefKey; value: PrefValue }>
  | EventBase<'video.progress', VideoProgress>;

export function isBridgeCommand(x: string): x is BridgeCommand {
  return (BRIDGE_COMMANDS as readonly string[]).includes(x);
}
