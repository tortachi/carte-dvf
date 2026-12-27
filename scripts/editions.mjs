// Retrouve la dernière édition des fichiers dont l'adresse change chaque année, et les télécharge.
import { AsyncLocalStorage } from 'node:async_hooks';
import { createReadStream, createWriteStream } from 'node:fs';
import { access, mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

/** Temps accordé à une source, tous essais compris. La publication entière s'arrête à 45 minutes : aucune source ne doit les prendre. */
export const LIMIT = 15 * 60000;
const clock = new AsyncLocalStorage();
/** Exécute une tâche en temps limité : passé ce délai, ses téléchargements sont coupés et elle échoue. */
export async function within(ms, fn) {
  const signal = AbortSignal.timeout(ms);
  try { return await clock.run(signal, fn); }
  catch (e) { if (signal.aborted) throw new Error(`trop lent, abandonné après ${Math.round(ms / 60000)} min`, { cause: e }); throw e; }
}
/** « fetch » qui respecte le temps accordé à la source en cours, y compris pendant la lecture du fichier. */
export const request = (url) => fetch(url, { signal: clock.getStore() });

/** Recommence une tâche qui échoue, en attendant un peu plus à chaque fois. */
export async function retry(fn, tries = 4, wait = 5000) {
  for (let i = 1; ; i++) {
    try { return await fn(); }
    catch (e) { if (i === tries || clock.getStore()?.aborted) throw e; console.log(`Nouvel essai ${i + 1}/${tries} : ${e.cause?.message || e.message}`); await new Promise((ok) => setTimeout(ok, wait * i)); }
  }
}
/** Télécharge un gros fichier ; une connexion coupée en route le reprend du début. */
export const download = (url, file, tries, wait) => retry(async () => {
  const r = await request(url);
  if (!r.ok) throw new Error(`${url} : HTTP ${r.status}`);
  await pipeline(Readable.fromWeb(r.body), createWriteStream(file));
}, tries, wait);
/** Gros fichier de l'INSEE, gardé dans INSEE_DIR s'il est défini. Il n'y entre qu'une fois complet. */
export async function kept(url, file, dir = process.env.INSEE_DIR) {
  if (!dir) { await download(url, file); return file; }
  const place = join(dir, url.split('/').pop());
  if (await access(place).then(() => true, () => false)) return place;
  await mkdir(dir, { recursive: true });
  await download(url, `${place}.part`);
  await rename(`${place}.part`, place);
  return place;
}
export const page = (url) => retry(async () => { const r = await request(url); if (!r.ok) throw new Error(`${url} : HTTP ${r.status}`); return r; }, 3, 2000);

/** Écrit une liste par carreau, et la liste des carreaux, qui sert à les reprendre plus tard. */
export async function saveTiles(out, tiles) {
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  for (const [k, list] of tiles) await writeFile(`${out}${k}.json`, JSON.stringify(list));
  await writeFile(`${out}liste.json`, JSON.stringify([...tiles.keys()]));
}
const ONLINE = process.env.PREVIOUS_DATA || 'https://tortachi.github.io/carte-dvf/data/';
/** Sans copie locale, la publication serait refusée : on reprend les carreaux déjà en ligne. */
export async function tilesOnline(name, out) {
  if (await access(out).then(() => true, () => false)) return;
  try {
    await within(LIMIT / 3, async () => {
      const get = async (k) => (await page(`${ONLINE}${name}/${k}.json`)).text();
      const list = await get('liste'), left = JSON.parse(list), files = [['liste', list]];
      await Promise.all(Array.from({ length: 12 }, async () => { while (left.length) { const k = left.pop(); files.push([k, await get(k)]); } }));
      await mkdir(out, { recursive: true });
      for (const [k, text] of files) await writeFile(`${out}${k}.json`, text);
      console.log(`${name} : ${files.length - 1} carreaux repris du site en ligne`);
    });
  } catch (e) { console.warn(`Copie en ligne illisible (${name}) : ${e.message}`); }
}

export const add = (tiles, key, row) => { const l = tiles.get(key); if (l) l.push(row); else tiles.set(key, [row]); };
/** Lit un fichier CSV ligne à ligne ; une colonne attendue mais absente arrête tout. */
export async function rows(file, cells, need, each) {
  let h = null;
  for await (const line of createInterface({ input: createReadStream(file), crlfDelay: Infinity })) {
    const c = cells(line.replace(/^\uFEFF/, ''));
    if (!h) { h = c; for (const k of need) if (!h.includes(k)) throw new Error(`colonne ${k} absente`); continue; }
    if (c.length === h.length) each(Object.fromEntries(h.map((k, i) => [k, c[i]])));
  }
}
/** Fabrique les carreaux de chaque source ; une source en panne garde ceux déjà en ligne. */
export async function harvest(sources, names, out) {
  const dir = await mkdtemp(join(tmpdir(), 'src-'));
  try {
    for (const k of names.length ? names : Object.keys(sources)) {
      try { const tiles = await within(LIMIT / 2, () => sources[k](dir)); await saveTiles(out(k), tiles); console.log(`${k} : ${tiles.size} carreaux, ${[...tiles.values()].reduce((a, l) => a + l.length, 0)} lignes`); }
      catch (e) { console.warn(`::warning::Source « ${k} » indisponible : ${e.message}`); await tilesOnline(k, out(k)); }
    }
  } finally { await rm(dir, { recursive: true, force: true }); }
}
/** Fichiers d'un jeu de données de data.gouv.fr. */
export const resources = async (id) => (await (await page(`https://www.data.gouv.fr/api/1/datasets/${id}/`)).json()).resources;
/** Simplifie un tracé (Douglas-Peucker), en degrés : 0,00004 vaut environ 4 m. */
export function thin(p, tolerance = 0.00004) {
  if (p.length < 3) return p;
  const keep = new Set([0, p.length - 1]), stack = [[0, p.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop(), [ax, ay] = p[a], dx = p[b][0] - ax, dy = p[b][1] - ay, len = Math.hypot(dx, dy);
    let best = 0, at = -1;
    for (let i = a + 1; i < b; i++) { const d = len ? Math.abs(dy * (p[i][0] - ax) - dx * (p[i][1] - ay)) / len : Math.hypot(p[i][0] - ax, p[i][1] - ay); if (d > best) { best = d; at = i; } }
    if (best > tolerance) { keep.add(at); stack.push([a, at], [at, b]); }
  }
  return p.filter((_, i) => keep.has(i));
}
const five = ([x, y]) => [+x.toFixed(5), +y.toFixed(5)];
/** Allège une surface ; un contour réduit à moins de quatre points garde son tracé d'origine. */
export const lighten = (x) => { if (typeof x[0][0] !== 'number') return x.map(lighten); const t = thin(x); return (t.length < 4 ? x : t).map(five); };

/** Un indicateur qui perd un tiers de ses communes d'une édition à l'autre est sans doute tronqué. */
export const shrunk = (now, before) => before >= 100 && now < before * 0.67;

/** Adresses des fichiers d'une page de l'INSEE qui répondent au motif, la plus récente d'abord. */
export function latestFile(html, id, pattern, rank) {
  const found = [...new Set([...html.matchAll(/\/fr\/statistiques\/fichier\/(\d+)\/([\w.-]+\.zip)/g)].filter((m) => m[1] === String(id)).map((m) => m[2]))]
    .map((f) => [f, f.match(pattern)]).filter(([, m]) => m).map(([f, m]) => [f, rank(m)]).sort((a, b) => (a[1] < b[1] ? 1 : -1));
  if (!found.length) throw new Error(`INSEE ${id} : aucun fichier reconnu`);
  return `https://www.insee.fr/fr/statistiques/fichier/${id}/${found[0][0]}`;
}
const insee = async (id, pattern, rank) => latestFile(await (await page(`https://www.insee.fr/fr/statistiques/${id}`)).text(), id, pattern, rank);
export const dossierComplet = () => insee(5359146, /^dossier_complet_(\d\d)_(\d\d)_(\d{4})\.zip$/, (m) => m[3] + m[2] + m[1]);
export const filosofi = () => insee(7756729, /^base-cc-filosofi-(\d{4})-geo(\d{4})_csv\.zip$/i, (m) => m[1] + m[2]);
export const equipements = () => insee(8217525, /^BPE(\d\d)\.zip$/, (m) => m[1]);

/** Carte des loyers : un nouveau jeu de données par an sur data.gouv.fr. */
export async function loyers() {
  const { data } = await (await page('https://www.data.gouv.fr/api/1/datasets/?page_size=20&q=carte%20des%20loyers%20indicateurs%20commune')).json();
  const [last] = data.map((d) => [+(d.title.match(/Carte des loyers.*en (\d{4})/)?.[1] ?? 0), d]).filter(([y]) => y).sort((a, b) => b[0] - a[0]);
  if (!last) throw new Error('carte des loyers introuvable');
  const url = (re) => { const r = last[1].resources.find((x) => re.test(x.title) && x.format === 'csv'); if (!r) throw new Error('fichier de loyers introuvable'); return r.url; };
  return { year: last[0], appartement: url(/^Indicateurs? de loyer appartement$/), maison: url(/^Indicateurs? de loyer maison$/) };
}
/** Année de dernière mise à jour d'un fichier de data.gouv.fr. */
export const yearOf = async (id) => +(await (await page(`https://www.data.gouv.fr/api/2/datasets/resources/${id}/`)).json()).resource.last_modified.slice(0, 4);

/** Couche IGN des bornes de recharge : son nom contient la date de l'édition. */
export function latestIrve(xml) {
  const [last] = [...xml.matchAll(/<Name>(irve_geojson_(\d\d)-(\d\d)-(\d{4})_wfs:irve)<\/Name>/g)].sort((a, b) => (a[4] + a[3] + a[2] < b[4] + b[3] + b[2] ? 1 : -1));
  if (!last) throw new Error('couche des bornes introuvable');
  return last[1];
}
export const irve = async () => latestIrve(await (await page('https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetCapabilities')).text());

/** Niveau de vie médian et taux de pauvreté par commune ; les valeurs secrètes sont vides. */
export function incomes(rows) {
  const out = { year: 0, rev: {}, pauv: {} };
  for (const r of rows) {
    const field = r.GEO_OBJECT === 'COM' && { MED_SL: 'rev', PR_MD60: 'pauv' }[r.FILOSOFI_MEASURE], v = parseFloat(r.OBS_VALUE);
    if (!field || !Number.isFinite(v)) continue;
    out[field][r.GEO] = v; out.year = Math.max(out.year, +r.TIME_PERIOD);
  }
  if (!out.year) throw new Error('revenus : format inattendu');
  return out;
}
