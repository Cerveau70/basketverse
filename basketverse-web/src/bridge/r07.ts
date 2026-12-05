/**
 * Scénario de recette R-07 (cahier des charges §16) :
 * « Une commande de pont non déclarée est rejetée et journalisée ; le même frontend fonctionne
 *   en navigateur avec l'adaptateur de repli. »
 *
 * Exécuté depuis la page « Pont » du laboratoire, en desktop (JCEF) comme en navigateur. Les attaques
 * partent par l'accès brut (sans validation client) : c'est bien l'autre côté qui doit les refuser.
 */
import { bridge } from './client';
import { BridgeError, type BridgeErrorCode } from './protocol';

export interface R07Step {
  name: string;
  expected: BridgeErrorCode | 'OK';
  actual: string;
  passed: boolean;
}

interface Attack {
  name: string;
  type: string;
  payload: unknown;
  envelope?: Record<string, unknown>;
  expected: BridgeErrorCode;
}

const ATTACKS: Attack[] = [
  { name: 'Lecture disque arbitraire (fs.readAny)', type: 'fs.readAny', payload: { path: '/etc/passwd' }, expected: 'UNKNOWN_COMMAND' },
  { name: 'Exécution de commande (shell.exec)', type: 'shell.exec', payload: { cmd: 'calc.exe' }, expected: 'UNKNOWN_COMMAND' },
  { name: 'Type injecté avec retour à la ligne', type: 'app.info\nfaux journal', payload: {}, expected: 'UNKNOWN_COMMAND' },
  { name: 'Version de contrat inconnue', type: 'app.info', payload: {}, envelope: { v: 2 }, expected: 'UNSUPPORTED_VERSION' },
  { name: 'Champ ajouté à l’enveloppe', type: 'app.info', payload: {}, envelope: { admin: true }, expected: 'INVALID_PAYLOAD' },
  { name: 'Export hors dossier (../)', type: 'export.save', payload: { type: 'pdf', payload: 'JVBERi0=', suggestedName: '../../evil' }, expected: 'INVALID_PAYLOAD' },
  { name: 'Export exécutable', type: 'export.save', payload: { type: 'exe', payload: 'TVo=', suggestedName: 'a' }, expected: 'INVALID_PAYLOAD' },
  { name: 'Préférence hors liste', type: 'prefs.set', payload: { key: '../../registre', value: 'x' }, expected: 'INVALID_PAYLOAD' },
  { name: 'Préférence objet', type: 'prefs.set', payload: { key: 'theme', value: { admin: true } }, expected: 'INVALID_PAYLOAD' },
];

async function attempt(a: Attack): Promise<R07Step> {
  try {
    await bridge.rawForSecurityTest(a.type, a.payload, a.envelope);
    return { name: a.name, expected: a.expected, actual: 'ACCEPTÉE', passed: false };
  } catch (e) {
    const code = e instanceof BridgeError ? e.code : 'ERREUR';
    return { name: a.name, expected: a.expected, actual: code, passed: code === a.expected };
  }
}

async function check(name: string, run: () => Promise<boolean>): Promise<R07Step> {
  try {
    const ok = await run();
    return { name, expected: 'OK', actual: ok ? 'OK' : 'RÉSULTAT INATTENDU', passed: ok };
  } catch (e) {
    return { name, expected: 'OK', actual: e instanceof BridgeError ? e.code : String(e), passed: false };
  }
}

/** Rejets attendus, puis fonctionnement normal des commandes déclarées dans le même environnement. */
export async function runR07(): Promise<R07Step[]> {
  const steps: R07Step[] = [];
  for (const a of ATTACKS) steps.push(await attempt(a));
  steps.push(await check('app.info répond (commande déclarée)', async () => {
    const info = await bridge.call('app.info', {});
    return info.bridgeVersion === 1 && info.runtime === bridge.runtime;
  }));
  steps.push(await check('prefs.set puis prefs.get (aller-retour)', async () => {
    const before = await bridge.call('prefs.get', { key: 'sounds' });
    const next = before.value !== true;
    await bridge.call('prefs.set', { key: 'sounds', value: next });
    const after = await bridge.call('prefs.get', { key: 'sounds' });
    await bridge.call('prefs.set', { key: 'sounds', value: before.value });
    return after.value === next;
  }));
  return steps;
}
