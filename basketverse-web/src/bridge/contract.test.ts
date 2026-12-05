// Jeux d'essai partagés du pont (contracts/bridge/fixtures.json) : exécutés à l'identique côté Java
// (BridgeContractTest). Un écart entre les deux côtés fait échouer l'une des deux suites.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { validateCommand, validateEvent, validateReply } from './generated/validators.js';
import { checkCommand } from './validate';
import { BRIDGE_COMMANDS } from './protocol';

interface Case { name: string; message: Record<string, unknown>; valid: boolean; expectedError?: string }

const root = resolve(__dirname, '../../../contracts/bridge');
const schema = JSON.parse(readFileSync(resolve(root, 'bridge.schema.json'), 'utf8')) as { $defs: { BridgeCommand: { enum: string[] } } };
const { cases } = JSON.parse(readFileSync(resolve(root, 'fixtures.json'), 'utf8')) as { cases: Case[] };

function generatedAccepts(m: Record<string, unknown>): boolean {
  if (m.kind === 'command') return validateCommand(m);
  if (m.kind === 'reply') return validateReply(m);
  if (m.kind === 'event') return validateEvent(m);
  return false;
}

describe('contrat du pont — jeux d’essai partagés', () => {
  it.each(cases)('$name', (c) => {
    expect(generatedAccepts(c.message)).toBe(c.valid);
  });

  it.each(cases.filter((c) => c.message.kind === 'command'))('code identique au répartiteur Java : $name', (c) => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(checkCommand(c.message)?.code ?? null).toBe(c.valid ? null : c.expectedError);
  });
});

describe('validateurs générés', () => {
  it('sont à jour avec le schéma (comparaison avec une compilation directe)', () => {
    const ajv = new Ajv2020({ strict: true, strictTypes: false, strictRequired: false });
    const direct = ajv.compile(schema);
    for (const c of cases) expect(direct(c.message), c.name).toBe(generatedAccepts(c.message));
  });

  it('la liste blanche TypeScript est celle du schéma', () => {
    expect([...BRIDGE_COMMANDS].sort()).toEqual([...schema.$defs.BridgeCommand.enum].sort());
  });

  it('ne contiennent ni require, ni eval, ni new Function (CSP)', () => {
    const code = readFileSync(resolve(__dirname, 'generated/validators.js'), 'utf8');
    expect(code).not.toMatch(/\brequire\(|\beval\(|new Function/);
  });
});
