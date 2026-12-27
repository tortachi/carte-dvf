// Commerces, services et santé de proximité, d'après la Base permanente des équipements (INSEE).
//   data/equip/{x}_{y}.json   carreaux de 0,2° : [[type, longitude, latitude, nom], …]
// Usage : node scripts/build-equipements.mjs [fichier.zip]   (demande la commande « unzip »)
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EQUIP } from '../js/equip.js';
import { tileOf } from '../js/core.js';
import { download, equipements, LIMIT, request, retry, within } from './editions.mjs';

const OUT = fileURLToPath(new URL('../data/equip/', import.meta.url));
const PREVIOUS = process.env.PREVIOUS_EQUIP || 'https://tortachi.github.io/carte-dvf/data/equip/';
const TYPE = Object.fromEntries(Object.entries(EQUIP).flatMap(([k, e]) => e.codes.map((c) => [c, k])));

/** Reprend les carreaux du site en ligne, d'après la liste publiée avec eux. */
async function online() {
  const get = (k) => retry(async () => { const r = await request(`${PREVIOUS}${k}.json`); if (!r.ok) throw new Error(`${k} : HTTP ${r.status}`); return r.text(); }, 3, 2000);
  const list = await get('liste'), left = JSON.parse(list), files = [];
  await Promise.all(Array.from({ length: 12 }, async () => { while (left.length) { const k = left.pop(); files.push([k, await get(k)]); } }));
  await mkdir(OUT, { recursive: true });
  for (const [k, text] of [...files, ['liste', list]]) await writeFile(`${OUT}${k}.json`, text);
  console.log(`${files.length} carreaux repris du site en ligne`);
}
const dir = await mkdtemp(join(tmpdir(), 'bpe-'));
try {
  let zip = process.argv[2];
  if (!zip) {
    zip = join(dir, 'bpe.zip');
    await within(LIMIT, async () => download(await equipements(), zip));
  }
  const tiles = new Map(), counts = {};
  let h = null;
  const child = spawn('unzip', ['-p', zip, '*.csv'], { stdio: ['ignore', 'pipe', 'inherit'] });
  const done = new Promise((ok, ko) => { child.on('close', (c) => (c ? ko(new Error(`unzip : ${c}`)) : ok())); child.on('error', ko); });
  for await (const line of createInterface({ input: child.stdout, crlfDelay: Infinity })) {
    const c = line.split(';').map((x) => x.replace(/^"|"$/g, ''));
    if (!h) { h = Object.fromEntries(c.map((k, i) => [k, i])); for (const k of ['TYPEQU', 'NOMRS', 'LONGITUDE', 'LATITUDE']) if (!(k in h)) throw new Error(`colonne ${k} absente`); continue; }
    const type = TYPE[c[h.TYPEQU]], lon = parseFloat(c[h.LONGITUDE]), lat = parseFloat(c[h.LATITUDE]);
    if (!type || !lon || !lat) continue;
    counts[type] = (counts[type] || 0) + 1;
    const key = tileOf(lon, lat), list = tiles.get(key) ?? tiles.set(key, []).get(key);
    // Pas de nom quand il s'agit souvent de celui d'une personne (médecins, artisans).
    list.push([type, +lon.toFixed(5), +lat.toFixed(5), EQUIP[type].anonymous ? '' : c[h.NOMRS].slice(0, 60)]);
  }
  await done;
  for (const k of Object.keys(EQUIP)) if (!(counts[k] > 1000)) throw new Error(`« ${k} » presque vide : la nomenclature a-t-elle changé ?`);
  await rm(OUT, { recursive: true, force: true });
  await mkdir(OUT, { recursive: true });
  for (const [k, list] of tiles) await writeFile(`${OUT}${k}.json`, JSON.stringify(list));
  await writeFile(`${OUT}liste.json`, JSON.stringify([...tiles.keys()]));
  console.log(`${tiles.size} carreaux`, counts);
} catch (e) {
  // Sans copie locale, la publication serait refusée : on garde ce qui est déjà en ligne.
  await access(OUT).catch(() => within(LIMIT / 3, online)).catch((x) => console.warn(`Copie en ligne illisible : ${x.message}`));
  throw e;
} finally { await rm(dir, { recursive: true, force: true }); }
