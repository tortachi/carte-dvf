// Fabrique les données du site à partir des fichiers officiels geo-dvf :
//   data/ventes/{dép}/{commune}.json.gz   toutes les ventes d'une commune
//   data/ventes/{dép}/{commune}-{v}-{n}.json.gz   les mêmes par quartier, pour les grandes communes
//   data/index/{x}_{y}.json               communes ayant des ventes, par carreau de 0,2°, et leur découpage
//   data/stats.json, stats-com.json       médianes par département et par commune
// Usage : node scripts/build-data.mjs [33 75 …]   (sans argument : toute la France)
// Derrière un proxy : NODE_USE_ENV_PROXY=1
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { createGunzip, gzipSync } from 'node:zlib';
import { Readable } from 'node:stream';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { median, usable } from '../js/base.js';
import { isMainThread, serve, team } from './equipe.mjs';
import { addToIndex, cutSales, gaps, packSales, SaleBuilder } from './ventes.mjs';

const BASE = 'https://files.data.gouv.fr/geo-dvf/latest/csv';
const OUT = fileURLToPath(new URL('../data/', import.meta.url));
const year = new Date().getFullYear();
const ALL = [...Array.from({ length: 95 }, (_, i) => String(i + 1).padStart(2, '0')).filter((d) => !['20', '57', '67', '68'].includes(d)), '2A', '2B', '971', '972', '973', '974'];
const DEPS = process.argv.length > 2 ? process.argv.slice(2) : ALL;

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

/** Un département : écrit ses communes et rend ses chiffres. */
async function run(d) {
  const all = { m: [], a: [] }, per = {}, lists = {}, index = {}, years = [];
  let total = 0, bytes = 0, files = 0;
  for (let y = year - 6; y <= year; y++) {
    const list = await sales(y, d);
    if (list.length) years.push(y);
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
  const cuts = {}, save = async (name, list) => {
    const z = gzipSync(JSON.stringify(packSales(list)), { level: 9 });
    bytes += z.length; files++;
    await writeFile(`${OUT}ventes/${d}/${name}.json.gz`, z);
  };
  for (const [c, list] of Object.entries(lists)) {
    await save(c, list);
    const by = c.startsWith(d) && cutSales(list, c);
    if (!by) continue;
    cuts[c] = by.cut;
    for (const [i, part] of by.parts.entries()) await save(`${c}-${by.cut.v}-${i}`, part);
  }
  return { d, dep: all.m.length + all.a.length ? summary(all) : null, com: Object.fromEntries(Object.entries(per).map(([c, v]) => [c, summary(v)])), index, cuts, years, total, bytes, files };
}

if (isMainThread) await main(); else serve(run);

async function main() {
  const com = {}, dep = {}, index = {}, cuts = {}, years = new Set(), seen = {};
  let total = 0, bytes = 0, files = 0;
  // Deux départements à la fois par cœur : l'un se télécharge pendant que l'autre se calcule.
  for (const r of await team(new URL(import.meta.url), DEPS, 2)) {
    total += r.total; bytes += r.bytes; files += r.files;
    if (r.dep) dep[r.d] = r.dep;
    Object.assign(com, r.com); Object.assign(cuts, r.cuts);
    if (r.years.length) seen[r.d] = r.years;
    for (const y of r.years) years.add(y);
    // Une commune vendue dans deux fichiers voisins réunit les mailles des deux.
    for (const [k, tile] of Object.entries(r.index)) for (const [c, [name, cells]] of Object.entries(tile)) { const o = ((index[k] ??= {})[c] ??= [name, new Set()]); for (const x of cells) o[1].add(x); }
    console.log(r.d, r.dep?.join(' ') ?? 'aucune vente');
  }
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
  for (const [k, tile] of Object.entries(index)) await writeFile(`${OUT}index/${k}.json`, JSON.stringify(Object.fromEntries(Object.entries(tile).map(([c, [name, cells]]) => [c, cuts[c] ? [name, [...cells], cuts[c]] : [name, [...cells]]]))));
  console.log(`${total} ventes, ${files} fichiers, ${(bytes / 1e6).toFixed(1)} Mo, années ${[...years].sort().join(', ')}`);
}
