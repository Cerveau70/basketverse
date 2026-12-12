#!/usr/bin/env node
/**
 * Audit d'accessibilité (NF-07, WCAG 2.1 niveau AA) de l'application en fonctionnement.
 *
 * Prérequis : backend et interface lancés (lancer-backend.cmd, puis `npm run build && npm run preview`),
 * navigateur de test installé une fois : `npx playwright install chromium`.
 * Usage : `npm run audit:a11y` (options : BV_URL=http://localhost:4173, BV_PASSWORD=…).
 *
 * Pour chaque rôle (entraîneur, joueur) et chaque thème (sombre, clair), chaque écran est ouvert puis
 * analysé par axe-core ; le parcours au clavier vérifie que le focus reste toujours visible. Code de
 * sortie 1 à la première non-conformité, avec le détail.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';

const require = createRequire(import.meta.url);
const AXE = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const BASE = process.env.BV_URL ?? 'http://localhost:4173';
const PASSWORD = process.env.BV_PASSWORD ?? 'Basket2027!';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

const ROUTES = {
  coach: ['/', '/effectif', '/tactique', '/bibliotheque', '/video', '/entrainements', '/parcours', '/matchs', '/matchs?onglet=saison', '/rotations', '/suivi', '/parametres'],
  joueur: ['/', '/bibliotheque', '/entrainements', '/parcours', '/suivi', '/parametres'],
};

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const failures = [];

async function audit(page, where) {
  if (!(await page.evaluate(() => 'axe' in window))) await page.addScriptTag({ content: AXE });
  const v = await page.evaluate(async (tags) => (await window.axe.run(document, { runOnly: { type: 'tag', values: tags } })).violations
    .map((x) => `${x.id} (${x.impact}) ×${x.nodes.length} : ${x.help} — ${x.nodes[0].target.join(' ')}`), TAGS);
  for (const line of v) failures.push(`${where} — ${line}`);
  return v.length;
}

async function focusAlwaysVisible(page, where) {
  await page.mouse.click(2, page.viewportSize().height - 2);
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press('Tab');
    const bad = await page.evaluate(() => {
      const e = document.activeElement;
      if (!e || e === document.body) return null;
      const cs = getComputedStyle(e);
      const visible = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow && cs.boxShadow !== 'none');
      // Segments internes des champs date/heure : focus dessiné par le navigateur
      if (!visible && !(e instanceof HTMLInputElement && /date|time/.test(e.type))) return e.outerHTML.slice(0, 120);
      return null;
    });
    if (bad) { failures.push(`${where} — focus invisible : ${bad}`); return; }
  }
}

for (const [who, routes] of Object.entries(ROUTES)) {
  for (const theme of ['dark', 'light']) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(`${BASE}/#/connexion`);
    await page.fill('input[type=email]', `${who}@basketverse.local`);
    await page.fill('input[type=password]', PASSWORD);
    await page.keyboard.press('Enter');
    await page.waitForURL((u) => !u.hash.includes('connexion'), { timeout: 15000 });
    await page.waitForTimeout(1500);
    if (await page.getByRole('dialog').count()) await page.keyboard.press('Escape'); // visite guidée
    if ((await page.evaluate(() => document.documentElement.dataset.theme)) !== theme) {
      await page.getByRole('button', { name: theme === 'light' ? 'Passer au thème clair' : 'Passer au thème sombre' }).click();
    }
    for (const r of routes) {
      await page.goto(`${BASE}/#${r}`);
      await page.waitForTimeout(1800);
      const where = `${who} · ${theme} · ${r}`;
      const n = await audit(page, where);
      if (theme === 'dark') await focusAlwaysVisible(page, where);
      console.log(`${n ? '✗' : '✓'} ${where}`);
    }
    await page.close();
  }
}
// Pages publiques
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
for (const r of ['/connexion', '/bienvenue']) {
  await page.goto(`${BASE}/#${r}`);
  await page.waitForTimeout(2000);
  console.log(`${(await audit(page, `public · ${r}`)) ? '✗' : '✓'} public · ${r}`);
}
await browser.close();

if (failures.length) {
  console.error(`\n${failures.length} non-conformité(s) :\n${failures.map((f) => `  - ${f}`).join('\n')}`);
  process.exit(1);
}
console.log('\nAucune non-conformité WCAG 2.1 A/AA détectée.');
