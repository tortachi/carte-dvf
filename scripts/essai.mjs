// Ouvre un site assemblé dans Chrome et vérifie que chaque écran s'affiche, sans erreur de script.
// Usage : node scripts/essai.mjs [dossier] [latitude,longitude d'une ville présente dans les données]
// Il dit seulement que tout s'ouvre ; scripts/parcours.mjs vérifie que chaque geste fait ce qu'il promet.
import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { openBrowser, serve } from './navigateur.mjs';

const [dir = '.', at = '44.84,-0.575'] = process.argv.slice(2);

const dep = (await readdir(join(dir, 'prix'), { withFileTypes: true })).filter((d) => d.isDirectory())[0].name;
const town = (await readdir(join(dir, 'prix', dep))).find((f) => /-\w{5}\.html$/.test(f));
const text = (sel, re) => `${re}.test(document.querySelector('${sel}')?.innerText || '')`;
const SCREENS = [
  ['carte de France', '', `document.querySelectorAll('#view table tbody tr').length > 0 && ${text('#view', '/€/')}`],
  ['ventes d’une ville', `#c=${at},14`, `${text('#view', '/Prix médian/')} && !!document.querySelector('#view .hero')`],
  ['estimation', `#c=${at},14&o=estimer`, "!!document.querySelector('.est input')"],
  ['préparer un achat', 'acheter/', "document.querySelectorAll('#pret-form input').length > 2 && " + text('#pret', '/€/')],
  ['deviner le prix', 'deviner/', "document.querySelectorAll('.where circle').length === 1 && !!document.querySelector('#prix')"],
  ['explorer', 'explorer/', "document.querySelectorAll('.france path').length > 90 && !!document.querySelector('#classement .note')"],
  ...(existsSync(join(dir, 'data/reseaux/trains.json')) ? [['carte des réseaux', 'reseaux/', "!!window.__map?.getLayer('trains')"]] : []),
  ['remonter le temps', 'autrefois/', "!!window.__avant?.getLayer('image')"],
  ['où tape le soleil', 'soleil/', "!!window.__map?.getLayer('batiments')"],
  ['vivre près du travail', 'travail/', '!!window.__map?.isStyleLoaded()'],
  // Cette page a besoin des indicateurs, absents quand un seul département est préparé : scripts/parcours.mjs l'essaie alors.
  ...(existsSync(join(dir, 'data/indicateurs/resume.json'))
    ? [
        ['comparer des données', 'comparer/', "document.querySelectorAll('#nuage circle').length > 0"],
        ['trouver ma commune', 'trouver/', "document.querySelectorAll('#trouvees tbody tr').length > 0"],
      ]
    : []),
  ['liste des communes', `prix/${dep}/`, "!!document.querySelector('.tools input') && document.querySelectorAll('tbody tr').length > 0"],
  ['page de commune', `prix/${dep}/${town}`, text('.hero', '/€/')],
];

const { base, close } = await serve(dir),
  browser = await openBrowser();
let failed = 0;
try {
  for (const [name, path, ready] of SCREENS) {
    const page = await browser.open(base),
      start = Date.now();
    await page.goto(path);
    const problem = await page.until(name, `() => ${ready}`).then(
      () => '',
      () => 'rien ne s’affiche',
    );
    const time = ((Date.now() - start) / 1000).toFixed(1);
    await new Promise((r) => setTimeout(r, 500)); // une erreur juste après l'affichage compte aussi
    const bad = page.errors.join(' | ').slice(0, 400) || problem;
    if (bad) failed++;
    console.log(bad ? `::error::${name} : ${bad}` : `${name} : affiché en ${time} s`);
    await page.close();
  }
} finally {
  await browser.close();
  close();
}
if (failed) process.exitCode = 1;
