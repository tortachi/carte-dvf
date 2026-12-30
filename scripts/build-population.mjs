// Écrit data/population/<département>.json : habitants de chaque commune à chaque recensement depuis 1876.
// Usage : node scripts/build-population.mjs   (demande la commande « unzip »)
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { kept, LIMIT, page, within } from './editions.mjs';

const ID = 3698339;
/** Édition la plus récente du fichier, d'après la page de l'INSEE ; l'année est dans son nom. */
export function latest(html) {
  const last = [...html.matchAll(/base-pop-historiques-1876-(\d{4})\.xlsx/g)].sort((a, b) => b[1] - a[1])[0];
  if (!last) throw new Error(`INSEE ${ID} : aucun fichier reconnu`);
  return `https://www.insee.fr/fr/statistiques/fichier/${ID}/${last[0]}`;
}
const plain = (s) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&');
/** Lignes d'une feuille Excel : [{ A: '01001', E: '889' }, …]. « strings » : les textes, que les cellules désignent par leur rang. */
export function sheet(xml, strings) {
  const texts = [...strings.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => plain(m[1]));
  return [...xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map(
    (r) =>
    Object.fromEntries([...r[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*)><v>([^<]*)<\/v>/g)].map(([, col, more, v]) => [col, more.includes('t="s"') ? texts[+v] : v])), // prettier-ignore
  );
}
/** Recensements gardés : tous jusqu'en 1999, puis un sur cinq jusqu'au dernier ; l'INSEE publie désormais chaque année. */
export const chosen = (year, last) => year < 2006 || (last - year) % 5 === 0;
/** Un fichier par département : { years, com: { code: [habitants, …] } }, null quand le recensement manque. */
export function history(rows) {
  const at = rows.findIndex((r) => r.A === 'CODGEO');
  if (at < 0) throw new Error('ligne d’en-tête introuvable');
  const all = Object.entries(rows[at])
      .map(([col, name]) => [col, +(/^P(?:MUN|SDC|TOT)(\d{4})$/.exec(name)?.[1] ?? 0)])
      .filter(([, y]) => y)
      .sort((a, b) => a[1] - b[1]),
    last = all.at(-1)?.[1],
    cols = all.filter(([, y]) => chosen(y, last)),
    years = cols.map(([, y]) => y),
    out = {};
  for (const r of rows.slice(at + 1)) {
    if (!/^(\d\d|2[AB])\d{3}$/.test(r.A ?? '')) continue;
    const dep = r.A.slice(0, r.A.startsWith('97') ? 3 : 2);
    (out[dep] ??= { years, com: {} }).com[r.A] = cols.map(([c]) => (r[c] === undefined || r[c] === '' ? null : Math.round(+r[c])));
  }
  return out;
}

async function main() {
  const dir = await mkdtemp(join(tmpdir(), 'pop-')),
    run = promisify(execFile);
  try {
    await within(LIMIT, async () => {
      const file = await kept(latest(await (await page(`https://www.insee.fr/fr/statistiques/${ID}`)).text()), join(dir, 'p.xlsx')),
        [xml, strings] = await Promise.all(['xl/worksheets/sheet1.xml', 'xl/sharedStrings.xml'].map(async (f) => (await run('unzip', ['-p', file, f], { maxBuffer: 3e8 })).stdout)), // prettier-ignore
        deps = history(sheet(xml, strings)),
        count = Object.values(deps).reduce((n, d) => n + Object.keys(d.com).length, 0);
      if (count < 34000 || Object.keys(deps).length < 100) throw new Error(`seulement ${count} communes`);
      const out = fileURLToPath(new URL('../data/population/', import.meta.url));
      await rm(out, { recursive: true, force: true });
      await mkdir(out, { recursive: true });
      await Promise.all(Object.entries(deps).map(([d, l]) => writeFile(`${out}${d}.json`, JSON.stringify(l))));
      const { years } = deps['33'];
      console.log(`Population : ${count} communes, ${years.length} recensements de ${years[0]} à ${years.at(-1)}`);
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
