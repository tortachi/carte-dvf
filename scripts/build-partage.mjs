// Aperçus des liens vers les pages de communes et de départements, dessinés dans Chrome par le module du site (js/image.js).
// À lancer après npm run pages, qui en écrit la liste. Usage : npm run partage
import { readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { openBrowser, serve } from './navigateur.mjs';

const root = fileURLToPath(new URL('../', import.meta.url)),
  LOT = 25, // images par aller-retour
  start = Date.now();
const todo = JSON.parse(await readFile(`${root}partage/cartes.json`, 'utf8')),
  total = todo.length,
  site = await serve(root),
  browser = await openBrowser();
for (const f of await readdir(`${root}partage`)) if (f.endsWith('.jpg')) await rm(`${root}partage/${f}`); // images d'une édition précédente
let bytes = 0;
/** Exécuté dans la page : dessine un lot et rend chaque image en base64. */
const paint = async (lot) => {
  const { banner, spot } = await import('/js/image.js'),
    map = (window.france ??= await (await fetch('/explorer/carte.json')).json());
  const out = [];
  for (const [id, { at, on, ...card }] of lot) {
    if (at) card.map = { ...map, ...spot(map, ...at) };
    else if (on === null || map.deps[on]) card.map = { ...map, on };
    out.push([id, (await banner(card)).toDataURL('image/jpeg', 0.6).split(',')[1]]);
  }
  return out;
};
try {
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      const page = await browser.open(site.base);
      await page.goto('deviner/'); // une page légère, qui a la police du site
      while (todo.length)
        for (const [id, data] of await page.eval(paint, todo.splice(0, LOT))) {
          const image = Buffer.from(data, 'base64');
          if (image.length < 5000) throw new Error(`Aperçu vide : ${id}`);
          bytes += image.length;
          await writeFile(`${root}partage/${id}.jpg`, image);
        }
      if (page.errors.length) throw new Error(page.errors.join(' | '));
    }),
  );
} finally {
  await browser.close();
  site.close();
}
await rm(`${root}partage/cartes.json`);
console.log(`${total} aperçus, ${(bytes / 1e6).toFixed(0)} Mo, en ${Math.round((Date.now() - start) / 1000)} s`);
