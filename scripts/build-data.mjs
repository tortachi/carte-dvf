// Fabrique les données du site à partir des fichiers officiels geo-dvf :
//   data/ventes/{dép}/{commune}.json.gz   toutes les ventes d'une commune
//   data/index/{x}_{y}.json               communes ayant des ventes, par carreau de 0,2°
//   data/stats.json, stats-com.json       médianes par département et par commune
// Usage : node scripts/build-data.mjs [33 75 …]   (sans argument : toute la France)
// Derrière un proxy : NODE_USE_ENV_PROXY=1
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { createGunzip, gzipSync } from 'node:zlib';
import { Readable } from 'node:stream';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { gaps } from './editions.mjs';
import { SaleBuilder, usable, median, packSales, addToIndex } from '../js/core.js';

const BASE = 'https://files.data.gouv.fr/geo-dvf/latest/csv';
const OUT = fileURLToPath(new URL('../data/', import.meta.url));
const year = new Date().getFullYear();
const ALL = [...Array.from({ length: 95 }, (_, i) => String(i + 1).padStart(2, '0')).filter((d) => !['20', '57', '67', '68'].includes(d)), '2A', '2B', '971', '972', '973', '974'];
const DEPS = process.argv.length > 2 ? process.argv.slice(2) : ALL;
const com = {}, dep = {}, index = {}, years = new Set(), seen = {};
let total = 0, bytes = 0, files = 0;

async function sales(y, d) {
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await fetch(`${BASE}/${y}/departements/${d}.csv.gz`, { signal: AbortSignal.timeout(180000) });
      if (r.status === 404) return []; // millésime non publié
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      let b = null;
      const gz = createGunzip(), src = Readable.fromWeb(r.body);
      src.on('error', (e) => gz.destroy(e)); src.pipe(gz);
      for await (const line of createInterface({ input: gz, crlfDelay: Infinity })) if (b) b.add(line); else b = new SaleBuilder(line);
      return b ? b.finish() : [];
    } catch (e) {
      if (attempt === 4) throw new Error(`${y}/${d} : ${e.message}`);
      await new Promise((ok) => setTimeout(ok, 2000 * attempt));
    }
  }
}
// [médiane logements, maisons, appartements, puis les trois volumes]
const summary = ({ m, a }) => { const l = [m.concat(a), m, a]; return [...l.map((v) => (v.length ? Math.round(median(v)) : 0)), ...l.map((v) => v.length)]; };

async function run(d) {
  const all = { m: [], a: [] }, per = {}, lists = {};
  for (let y = year - 6; y <= year; y++) {
    const list = await sales(y, d);
    if (list.length) { years.add(y); (seen[d] ??= []).push(y); }
    total += list.length;
    addToIndex(index, list);
    for (const s of list) {
      // Une vente à cheval sur deux communes figure dans les deux fichiers.
      for (const c of new Set([s.com, ...s.parcels.map((p) => p.slice(0, 5))])) (lists[c] ??= []).push(s);
      if (!usable(s) || (s.kind !== 'maison' && s.kind !== 'appartement')) continue;
      const k = s.kind[0];
      all[k].push(s.ppm2); (per[s.com] ??= { m: [], a: [] })[k].push(s.ppm2);
    }
  }
  await rm(`${OUT}ventes/${d}`, { recursive: true, force: true });
  await mkdir(`${OUT}ventes/${d}`, { recursive: true });
  for (const [c, list] of Object.entries(lists)) {
    const z = gzipSync(JSON.stringify(packSales(list)), { level: 9 });
    bytes += z.length; files++;
    await writeFile(`${OUT}ventes/${d}/${c}.json.gz`, z);
  }
  if (all.m.length + all.a.length) dep[d] = summary(all);
  for (const [c, v] of Object.entries(per)) com[c] = summary(v);
  console.log(d, dep[d]?.join(' ') ?? 'aucune vente');
}
const queue = [...DEPS];
await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await run(queue.shift()); }));
// Garde-fou : ne jamais publier une source incomplète.
const missing = DEPS.filter((d) => !dep[d]);
if (missing.length) throw new Error(`Aucune vente pour : ${missing.join(', ')}`);
const holes = gaps(seen);
if (holes.length) throw new Error(`Années manquantes : ${holes.slice(0, 20).join(', ')}`);
const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
await writeFile(`${OUT}stats.json`, JSON.stringify({ years: [...years].sort(), dep: sorted(dep) }));
await writeFile(`${OUT}stats-com.json`, JSON.stringify(sorted(com)));
await rm(`${OUT}index`, { recursive: true, force: true });
await mkdir(`${OUT}index`, { recursive: true });
for (const [k, tile] of Object.entries(index)) await writeFile(`${OUT}index/${k}.json`, JSON.stringify(Object.fromEntries(Object.entries(tile).map(([c, [name, cells]]) => [c, [name, [...cells]]]))));
console.log(`${total} ventes, ${files} fichiers, ${(bytes / 1e6).toFixed(1)} Mo, années ${[...years].sort().join(', ')}`);
