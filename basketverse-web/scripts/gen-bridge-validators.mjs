// Génère les validateurs TypeScript du pont depuis contracts/bridge/bridge.schema.json (§8.2).
// Code autonome (Ajv standalone) : aucune compilation dynamique (eval / new Function) dans l'application,
// donc compatible avec la politique de sécurité du contenu. Lancer : npm run gen:bridge
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Ajv2020 } from 'ajv/dist/2020.js';
import standaloneCode from 'ajv/dist/standalone/index.js';

const here = dirname(fileURLToPath(import.meta.url));
const schemaPath = resolve(here, '../../contracts/bridge/bridge.schema.json');
const outDir = resolve(here, '../src/bridge/generated');
const schema = JSON.parse(readFileSync(schemaPath, 'utf8'));

const ajv = new Ajv2020({ code: { source: true, esm: true, lines: false }, allErrors: false, strict: true, strictTypes: false, strictRequired: false });
ajv.addSchema(schema);
const id = schema.$id;
const exportsMap = {
  validateCommand: `${id}#/$defs/CommandMessage`,
  validateReply: `${id}#/$defs/ReplyMessage`,
  validateEvent: `${id}#/$defs/EventMessage`,
};
const header = '// Fichier généré par scripts/gen-bridge-validators.mjs depuis contracts/bridge/bridge.schema.json — NE PAS MODIFIER.\n/* eslint-disable */\n// @ts-nocheck\n';
const code = standaloneCode.default ?? standaloneCode;
mkdirSync(outDir, { recursive: true });
// Ajv émet un require() même en mode ESM : on le remplace par la fonction équivalente (longueur en points de code),
// identique à la règle Java (String.codePointCount). Le fichier généré n'a ainsi aucune dépendance.
const UCS2 = 'function ucs2length(str) { let n = 0; for (const _ of str) n++; return n; }';
let generated = code(ajv, exportsMap).replace(/const (\w+) = require\("ajv\/dist\/runtime\/ucs2length"\)\.default;/g, (_m, name) => `const ${name} = ucs2length;`);
if (/require\(/.test(generated)) throw new Error('Dépendance d\'exécution inattendue dans le code généré');
writeFileSync(resolve(outDir, 'validators.js'), `${header}${UCS2}\n${generated}`);
writeFileSync(resolve(outDir, 'validators.d.ts'), `// Fichier généré — NE PAS MODIFIER.
export interface SchemaError { instancePath: string; message?: string; keyword: string }
export interface ValidateFn { (data: unknown): boolean; errors?: SchemaError[] | null }
${Object.keys(exportsMap).map((k) => `export declare const ${k}: ValidateFn;`).join('\n')}
`);
console.log('Validateurs du pont générés :', Object.keys(exportsMap).join(', '));
