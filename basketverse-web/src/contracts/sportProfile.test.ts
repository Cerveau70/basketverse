import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { describe, expect, it } from 'vitest';

/**
 * Contrat des profils de sport (F-GEN-01/02/05). Le même fichier est chargé par le backend :
 * un profil invalide ne doit jamais atteindre la base.
 */
const root = join(__dirname, '..', '..', '..', 'contracts', 'sport-profile');
const schema = JSON.parse(readFileSync(join(root, 'sport-profile.schema.json'), 'utf8')) as object;
const ajv = new Ajv2020({ allErrors: true, strict: true });
const validate = ajv.compile(schema);

interface Coded {
  code: string;
}
interface Profile {
  code: string;
  positions: Coded[];
  lineupSize: number;
  skillCategories: (Coded & { skills: Coded[] })[];
  rating: { min: number; max: number; improvementThreshold?: number };
}

/** Règles que JSON Schema n'exprime pas : unicité des codes, cohérence des bornes. */
function semanticErrors(p: Profile): string[] {
  const errors: string[] = [];
  const dup = (codes: string[], what: string) => {
    const seen = new Set<string>();
    for (const c of codes) {
      if (seen.has(c)) errors.push(`${what} en double : ${c}`);
      seen.add(c);
    }
  };
  dup(p.positions.map((x) => x.code), 'poste');
  dup(p.skillCategories.map((x) => x.code), 'famille');
  dup(p.skillCategories.flatMap((c) => c.skills.map((s) => s.code)), 'compétence');
  if (p.rating.min >= p.rating.max) errors.push('notation : min doit être < max');
  const th = p.rating.improvementThreshold;
  if (th !== undefined && (th < p.rating.min || th > p.rating.max)) errors.push('seuil hors de l\'échelle de notation');
  if (p.lineupSize < 1) errors.push('lineupSize invalide');
  return errors;
}

const profileFiles = readdirSync(join(root, 'profiles')).filter((f) => f.endsWith('.json'));

describe('profils de sport', () => {
  it.each(profileFiles)('%s respecte le schéma et les règles métier', (file) => {
    const p = JSON.parse(readFileSync(join(root, 'profiles', file), 'utf8')) as Profile;
    const ok = validate(p);
    expect(validate.errors ?? [], JSON.stringify(validate.errors)).toEqual([]);
    expect(ok).toBe(true);
    expect(semanticErrors(p)).toEqual([]);
    expect(file).toBe(`${p.code}.json`);
  });

  it('le profil Basketball contient les 5 postes et les 4 familles notées de 1 à 10 (F-GEN-02)', () => {
    const p = JSON.parse(readFileSync(join(root, 'profiles', 'basketball.json'), 'utf8')) as Profile;
    expect(p.positions.map((x) => x.code)).toEqual(['pg', 'sg', 'sf', 'pf', 'c']);
    expect(p.skillCategories.map((x) => x.code)).toEqual(['offensive', 'defensive', 'physical', 'mental']);
    expect(p.skillCategories.map((c) => c.skills.length)).toEqual([9, 7, 6, 5]);
    expect(p.rating).toMatchObject({ min: 1, max: 10 });
    expect(p.lineupSize).toBe(5);
  });

  it('un sport fictif valide passe sans toucher au code (préfigure R-08)', () => {
    const fictif = {
      schemaVersion: 1, code: 'disque-volant', version: 1, name: 'Disque volant',
      positions: [{ code: 'handler', label: 'Passeur' }, { code: 'cutter', label: 'Coureur' }],
      lineupSize: 7,
      skillCategories: [{ code: 'technique', label: 'Technique', skills: [{ code: 'backhand', label: 'Revers' }] }],
      rating: { min: 1, max: 5 },
      field: { type: 'Terrain', lengthM: 100, widthM: 37, halfFieldAvailable: false },
      vocabulary: { player: 'Joueur', team: 'Équipe', coach: 'Coach', match: 'Partie', session: 'Séance', system: 'Stratégie' },
      equipment: [{ code: 'disc', label: 'Disque' }],
      sessionPhases: [{ code: 'warmup', label: 'Échauffement' }],
    };
    expect(validate(fictif)).toBe(true);
    expect(semanticErrors(fictif)).toEqual([]);
  });

  it('rejette un profil incohérent', () => {
    expect(validate({ schemaVersion: 1, code: 'X!' })).toBe(false);
    const p = JSON.parse(readFileSync(join(root, 'profiles', 'basketball.json'), 'utf8')) as Profile;
    expect(semanticErrors({ ...p, positions: [...p.positions, { code: 'pg' }], rating: { min: 10, max: 1, improvementThreshold: 20 } })).toHaveLength(3);
  });
});
