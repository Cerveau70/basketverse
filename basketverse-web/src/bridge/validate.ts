/**
 * Validation des messages du pont par le schéma partagé (§8.2), côté React.
 * Les validateurs sont générés depuis contracts/bridge/bridge.schema.json (npm run gen:bridge) ;
 * le côté Java applique le même fichier (BridgeSchemaValidator). Mêmes jeux d'essai des deux côtés.
 */
import { validateCommand, validateEvent, validateReply, type ValidateFn } from './generated/validators.js';
import { BRIDGE_VERSION, BridgeError, isBridgeCommand, type BridgeErrorCode } from './protocol';

const CORRELATION_ID = /^[A-Za-z0-9-]{8,64}$/;

function firstError(fn: ValidateFn): string {
  const e = fn.errors?.[0];
  return e ? `${e.instancePath || '/'} : ${e.message ?? e.keyword}` : 'non conforme';
}

function isObject(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

/** Assainit un type reçu avant de l'écrire dans la console (pas d'injection de lignes). */
export function sanitizeType(t: unknown): string {
  return String(t).replace(/[^\w.-]/g, '_').slice(0, 64);
}

/**
 * Contrôle d'une commande, dans le même ordre que BridgeDispatcher (Java) afin que les deux
 * côtés renvoient le même code pour le même message. Renvoie null si la commande est conforme.
 */
export function checkCommand(msg: unknown): { code: BridgeErrorCode; message: string } | null {
  if (!isObject(msg)) return { code: 'INVALID_PAYLOAD', message: 'Enveloppe JSON attendue' };
  if (typeof msg.id !== 'string' || !CORRELATION_ID.test(msg.id)) return { code: 'INVALID_PAYLOAD', message: 'Identifiant de corrélation invalide' };
  if (msg.v !== BRIDGE_VERSION) return { code: 'UNSUPPORTED_VERSION', message: `Version de contrat attendue : ${BRIDGE_VERSION}` };
  if (msg.kind !== 'command') return { code: 'INVALID_PAYLOAD', message: 'kind doit valoir « command »' };
  if (typeof msg.type !== 'string' || !isBridgeCommand(msg.type)) return { code: 'UNKNOWN_COMMAND', message: `Commande non déclarée : ${sanitizeType(msg.type)}` };
  if (!isObject(msg.payload)) return { code: 'INVALID_PAYLOAD', message: 'payload doit être un objet' };
  if (!validateCommand(msg)) return { code: 'INVALID_PAYLOAD', message: `Message non conforme au contrat : ${firstError(validateCommand)}` };
  return null;
}

/** Lève une BridgeError si la commande n'est pas conforme (et la journalise en console, R-07). */
export function assertCommand(msg: unknown): void {
  const problem = checkCommand(msg);
  if (!problem) return;
  const m = isObject(msg) ? msg : {};
  console.warn(`[bridge] commande rejetée (${problem.code}) id=${sanitizeType(m.id)} type=${sanitizeType(m.type)} motif=${problem.message}`);
  throw new BridgeError(problem.code, problem.message);
}

/** Une réponse venue de JavaFX doit respecter le contrat ; sinon elle est ignorée (INTERNAL). */
export function isValidReply(msg: unknown): boolean {
  return validateReply(msg);
}

export function replyError(): string {
  return firstError(validateReply);
}

/** Un événement venu de JavaFX doit respecter le contrat ; sinon il est ignoré. */
export function isValidEvent(msg: unknown): boolean {
  return validateEvent(msg);
}

export function eventError(): string {
  return firstError(validateEvent);
}
