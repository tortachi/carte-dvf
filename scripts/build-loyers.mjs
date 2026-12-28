// Écrit data/loyers.json : loyers observés par les observatoires locaux, par zone, et la zone de chaque commune.
// Usage : node scripts/build-loyers.mjs   (demande la commande « unzip »)
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { download, LIMIT, page, retry, within } from './editions.mjs';

const SET = 'https://www.data.gouv.fr/api/1/datasets/resultats-des-observatoires-locaux-des-loyers-par-agglomeration/';
/** Type de logement et nombre de pièces, tels que le site les cherche. */
const ROWS = {
  'Appart 1P': 'A1',
  'Appart 2P': 'A2',
  'Appart 3P': 'A3',
  'Appart 4P+': 'A4',
  'Maison 1-3P': 'M3',
  'Maison 4P+': 'M4',
};
const ENOUGH = 50; // enquêtes sous lesquelles un loyer n'est pas repris
const plain = (s) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
export function table(text) {
  const [head, ...lines] = text.split(/\r?\n/).filter((l) => l.trim()),
    cols = head.split(';').map(plain);
  return lines.map((l) => {
    const v = l.split(';');
    return Object.fromEntries(cols.map((c, i) => [c, (v[i] ?? '').replace(/^"|"$/g, '').trim()]));
  });
}
const num = (s) => parseFloat((s || '').replace(',', '.'));
/** « 01 », « Zone 1 » et « L3300.1.01 » désignent la même zone. */
const zoneId = (s) =>
  (s || '')
    .split('.')
    .at(-1)
    .replace(/^zone\s*/i, '')
    .replace(/^0+(?=\w)/, '');
/** Loyers au m² par zone { zone: { A1: [quart bas, médiane, quart haut, enquêtes] } } ; la zone « » est l'agglomération entière. */
export function rents(rows) {
  const out = {};
  for (const r of rows) {
    const key = ROWS[r.nombre_pieces_homogene] ?? (r.nombre_pieces_homogene ? null : { Appartement: 'A', Maison: 'M' }[r.type_habitat]);
    // Une ligne ne doit porter que sur le type et la taille, pas sur l'époque ou l'ancienneté du bail.
    if (!key || r.zone_complementaire || r.nombre_pieces_local) continue;
    if (Object.entries(r).some(([k, v]) => v && /^(epoque|anciennete)/.test(k))) continue;
    const v = [r.loyer_1_quartile, r.loyer_median, r.loyer_3_quartile, r.nombre_observations].map(num);
    if (v.some((x) => !Number.isFinite(x)) || v[3] < ENOUGH || v[1] < 2 || v[1] > 80) continue;
    (out[zoneId(r.zone_calcul)] ??= {})[key] = v;
  }
  return out;
}
/** Zone de chaque commune ; une commune partagée entre plusieurs zones prend l'agglomération entière. */
export function zonesOf(rows) {
  const out = {};
  for (const r of rows) {
    const code = (r.insee || r.commune || '').padStart(5, '0'),
      zone = zoneId(r.zone);
    if (!/^\d[\dAB]\d{3}$/.test(code)) continue;
    out[code] = code in out && out[code] !== zone ? '' : zone;
  }
  return out;
}
/** Dernière édition de chaque agglomération, de la plus récente à la plus ancienne. */
export function editions(resources) {
  const by = new Map();
  for (const { url } of resources) {
    const m = url?.match(/Base_OP_(\d{4})_(\w+)\.zip$/);
    if (m) by.set(m[2], [...(by.get(m[2]) ?? []), [+m[1], url]]);
  }
  return [...by].map(([id, l]) => [id, l.sort((a, b) => b[0] - a[0])]);
}

async function main() {
  const file = fileURLToPath(new URL('../data/loyers.json', import.meta.url)),
    dir = await mkdtemp(join(tmpdir(), 'loyers-'));
  await mkdir(fileURLToPath(new URL('../data/', import.meta.url)), { recursive: true });
  try {
    await within(LIMIT / 2, async () => {
      const list = editions((await (await page(SET)).json()).resources),
        last = Math.max(...list.map(([, l]) => l[0][0])),
        out = { com: {}, zones: {} },
        bad = [],
        found = [];
      const read = (zip, name) => execFileSync('unzip', ['-p', zip, name], { maxBuffer: 1e8 }).toString('latin1');
      const one = async ([id, l]) => {
        // Trop vieux de trois ans, un loyer n'aide plus ; la dernière édition est parfois encore vide.
        for (const [year, url] of l.filter(([y]) => y > last - 4).slice(0, 3))
          try {
            const zip = join(dir, `${id}-${year}.zip`);
            await download(url, zip, 2, 2000);
            const z = rents(table(read(zip, '*Base_OP*.csv'))),
              com = zonesOf(table(read(zip, '*onage*.csv')));
            if (Object.keys(z).length && Object.keys(com).length) {
              found.push([year, id, z, com]);
              return;
            }
          } catch (e) {
            console.log(`${id} ${year} : ${e.message.split('\n')[0]}`);
          }
        if (l[0][0] > last - 4) bad.push(id);
      };
      const queue = [...list];
      await Promise.all(
        [1, 2, 3, 4, 5].map(async () => {
          while (queue.length) await one(queue.shift());
        }),
      );
      // Une commune suivie par deux observatoires garde l'édition la plus récente.
      for (const [year, id, z, com] of found.sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : 1)))
        for (const [code, zone] of Object.entries(com)) {
          const own = z[zone] ?? {},
            all = z[''] ?? {},
            local = zone && Object.keys(own).length > 0,
            key = `${id}${local ? `-${zone}` : ''}`;
          if (!local && !z['']) continue;
          // Dans une petite zone, une taille trop rare prend le loyer de l'agglomération, signalé par un cinquième nombre.
          out.zones[key] ??= { an: year, ...Object.fromEntries(Object.entries(all).map(([k, v]) => [k, local ? [...v, 1] : v])), ...own };
          out.com[code] = key;
        }
      const n = Object.keys(out.com).length;
      if (n < 800) throw new Error(`${n} communes seulement`);
      await writeFile(file, JSON.stringify(out));
      console.log(`Loyers observés : ${n} communes, ${Object.keys(out.zones).length} zones, ${found.length} agglomérations`);
      if (bad.length) console.log(`Sans loyers lisibles : ${bad.join(', ')}`);
    });
  } catch (e) {
    console.warn(`::warning::Loyers observés : ${e.message}`);
    const kept = await readFile(file).catch(() => null);
    if (!kept)
      await retry(async () => writeFile(file, await (await page('https://tortachi.github.io/carte-dvf/data/loyers.json')).text()), 1).catch(
        () => {},
      );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
