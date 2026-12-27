// Commerces, services et santé de proximité, d'après la Base permanente des équipements (INSEE).
//   data/equip/{x}_{y}.json   carreaux de 0,2° : [[type, longitude, latitude, nom], …]
// Usage : node scripts/build-equipements.mjs [fichier.zip]   (demande la commande « unzip »)
import { mkdtemp, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EQUIP } from '../js/equip.js';
import { tileOf } from '../js/core.js';
import { download, equipements, LIMIT, saveTiles, tilesOnline, within } from './editions.mjs';

const OUT = fileURLToPath(new URL('../data/equip/', import.meta.url));
const TYPE = Object.fromEntries(Object.entries(EQUIP).flatMap(([k, e]) => e.codes.map((c) => [c, k])));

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
    list.push([type, +lon.toFixed(5), +lat.toFixed(5), EQUIP[type].anonymous || EQUIP[type].hidden?.includes(c[h.TYPEQU]) ? '' : c[h.NOMRS].slice(0, 60)]);
  }
  await done;
  for (const k of Object.keys(EQUIP)) if (!(counts[k] > 1000)) throw new Error(`« ${k} » presque vide : la nomenclature a-t-elle changé ?`);
  await saveTiles(OUT, tiles);
  console.log(`${tiles.size} carreaux`, counts);
} catch (e) {
  await tilesOnline('equip', OUT);
  throw e;
} finally { await rm(dir, { recursive: true, force: true }); }
