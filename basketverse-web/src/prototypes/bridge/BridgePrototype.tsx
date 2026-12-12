import { useEffect, useState } from 'react';
import { bridge } from '../../bridge/client';
import { BridgeError, type CommandReplies } from '../../bridge/protocol';
import { runR07, type R07Step } from '../../bridge/r07';

interface LogLine {
  at: string;
  text: string;
  ok: boolean;
}

/** Banc d'essai du pont : app.info, préférences, rejet d'une commande non déclarée et recette R-07. */
export function BridgePrototype() {
  const [info, setInfo] = useState<CommandReplies['app.info'] | null>(null);
  const [log, setLog] = useState<LogLine[]>([]);
  const [r07, setR07] = useState<R07Step[] | null>(null);
  const [r07Running, setR07Running] = useState(false);

  const push = (text: string, ok: boolean) => setLog((l) => [{ at: new Date().toLocaleTimeString('fr-FR'), text, ok }, ...l].slice(0, 20));

  useEffect(() => {
    bridge.call('app.info', {}).then(setInfo, (e: unknown) => push(`app.info : ${String(e)}`, false));
    return bridge.onEvent((e) => push(`événement ${e.type} ${JSON.stringify(e.payload)}`, true));
  }, []);

  const tryUnknown = async () => {
    try {
      await bridge.rawForSecurityTest('fs.readAny', { path: '/etc/passwd' });
      push('fs.readAny a été accepté : ANOMALIE', false);
    } catch (e) {
      const code = e instanceof BridgeError ? e.code : 'ERREUR';
      push(`fs.readAny refusé (${code}) : attendu`, true);
    }
  };

  const startR07 = async () => {
    setR07Running(true);
    try {
      setR07(await runR07());
    } finally {
      setR07Running(false);
    }
  };

  const tryPrefs = async () => {
    try {
      await bridge.call('prefs.set', { key: 'reducedMotion', value: true });
      const r = await bridge.call('prefs.get', { key: 'reducedMotion' });
      push(`prefs.get reducedMotion = ${JSON.stringify(r.value)}`, r.value === true);
    } catch (e) {
      push(`prefs : ${String(e)}`, false);
    }
  };

  const tryNotify = async () => {
    try {
      await bridge.call('notify.show', { title: 'BASKETVERSE', body: 'Le pont fonctionne.', level: 'success' });
      push('notify.show envoyé', true);
    } catch (e) {
      push(`notify.show : ${String(e)}`, false);
    }
  };

  return (
    <section className="proto" aria-label="Banc d'essai du pont">
      <header className="proto__head">
        <div>
          <h2>Pont React ↔ JavaFX</h2>
          <p className="muted">Contrat v1 · <code>contracts/bridge/bridge.schema.json</code></p>
        </div>
      </header>
      <dl className="facts">
        <div><dt>Environnement</dt><dd>{bridge.runtime === 'jcef' ? 'Desktop (JCEF)' : 'Navigateur (adaptateur de repli)'}</dd></div>
        <div><dt>Version</dt><dd>{info?.version ?? '…'}</dd></div>
        <div><dt>Système</dt><dd>{info?.os ?? '…'}</dd></div>
        <div><dt>Chromium</dt><dd>{info?.chromium ?? '—'}</dd></div>
      </dl>
      <div className="toolbar">
        <button type="button" className="btn" onClick={() => void tryPrefs()}>Tester prefs.set / prefs.get</button>
        <button type="button" className="btn" onClick={() => void tryNotify()}>Tester notify.show</button>
        <button type="button" className="btn btn--primary" onClick={() => void tryUnknown()}>Envoyer une commande non déclarée</button>
      </div>
      <section className="r07" aria-label="Recette R-07">
        <div className="toolbar">
          <button type="button" className="btn btn--primary" disabled={r07Running} onClick={() => void startR07()}>
            {r07Running ? 'Recette en cours…' : 'Lancer la recette R-07'}
          </button>
          {r07 && (
            <strong className={r07.every((s) => s.passed) ? 'ok' : 'ko'} data-testid="r07-verdict">
              {r07.every((s) => s.passed) ? `R-07 réussie (${r07.length}/${r07.length})` : `R-07 en échec (${r07.filter((s) => s.passed).length}/${r07.length})`}
            </strong>
          )}
        </div>
        {r07 && (
          <table className="r07__table">
            <thead><tr><th scope="col">Étape</th><th scope="col">Attendu</th><th scope="col">Obtenu</th></tr></thead>
            <tbody>
              {r07.map((s) => (
                <tr key={s.name} className={s.passed ? 'ok' : 'ko'}><td>{s.name}</td><td className="mono">{s.expected}</td><td className="mono">{s.actual}</td></tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="muted">
          {bridge.runtime === 'jcef'
            ? 'Journal des rejets : menu Aide › Ouvrir le dossier des journaux (fichier bridge-AAAA-MM-JJ.log).'
            : 'Adaptateur de repli : les rejets sont journalisés dans la console du navigateur (F12).'}
        </p>
      </section>
      <ol className="log" aria-live="polite">
        {log.map((l, i) => (
          <li key={i} className={l.ok ? 'ok' : 'ko'}><span className="mono">{l.at}</span> {l.text}</li>
        ))}
      </ol>
    </section>
  );
}
