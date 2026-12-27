// Réunit les indicateurs publics par commune : data/communes.json
// Usage : node scripts/build-communes.mjs   (demande la commande « unzip »)
// Une source en panne ne bloque pas la publication : on reprend alors la dernière version en ligne.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { execFileSync, spawn } from 'node:child_process';
import { createGunzip } from 'node:zlib';
import { Readable } from 'node:stream';
import { createInterface } from 'node:readline';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dossierComplet, download, filosofi, incomes, irve, loyers, LIMIT, request, retry, shrunk, within, yearOf } from './editions.mjs';
import { splitCsv, tilesIn } from '../js/core.js';

const DG = 'https://www.data.gouv.fr/api/1/datasets/r/';
const PREVIOUS = process.env.PREVIOUS_COMMUNES || 'https://tortachi.github.io/carte-dvf/data/communes.json';
const PARENTS = { '75056': /^751\d\d$/, '69123': /^6938\d$/, '13055': /^132\d\d$/ };

async function get(url) {
  return retry(async () => { const r = await request(url); if (!r.ok) throw new Error(`${url} : HTTP ${r.status}`); return r; }, 3, 2000);
}
const cells = (line) => line.replace(/\r$/, '').split(';').map((c) => c.replace(/^"|"$/g, ''));
const num = (v) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
function table(text) {
  const [head, ...lines] = text.replace(/^\uFEFF/, '').split('\n').filter(Boolean);
  const h = cells(head);
  return { h, rows: lines.map((l) => { const c = cells(l); return Object.fromEntries(h.map((k, i) => [k, c[i]])); }) };
}
const csv = async (url) => table(await (await get(url)).text());

// Chaque source rend { champ: { commune: valeur } } et l'année des données.
const SOURCES = {
  async population() {
    const list = await (await get('https://geo.api.gouv.fr/communes?fields=code,population,surface&type=arrondissement-municipal,commune-actuelle')).json();
    const pop = {}, dens = {};
    for (const c of list) if (c.population) { pop[c.code] = c.population; if (c.surface) dens[c.code] = Math.round(c.population / (c.surface / 100)); }
    return { year: null, pop, dens };
  },
  async loyers() {
    const last = await loyers();
    const read = async (url) => Object.fromEntries((await csv(url)).rows.map((r) => [r.INSEE_C, num(r.loypredm2)]).filter(([, v]) => v).map(([c, v]) => [c, +v.toFixed(1)]));
    return { year: last.year, loyA: await read(last.appartement), loyM: await read(last.maison) };
  },
  async revenus() {
    const dir = await mkdtemp(join(tmpdir(), 'filo-')), zip = join(dir, 'f.zip');
    try {
      await writeFile(zip, Buffer.from(await (await get(await filosofi())).arrayBuffer()));
      // Depuis l'édition 2025, l'INSEE publie une ligne par commune et par mesure.
      return incomes(table(execFileSync('unzip', ['-p', zip, 'DS_FILOSOFI_CC_data.csv'], { maxBuffer: 2e8 }).toString()).rows);
    } finally { await rm(dir, { recursive: true, force: true }); }
  },
  // Recensement : une seule très large table, lue ligne à ligne.
  async recensement() {
    const dir = await mkdtemp(join(tmpdir(), 'rp-')), zip = process.env.DOSSIER_ZIP || join(dir, 'd.zip');
    try {
      if (!process.env.DOSSIER_ZIP) await download(await dossierComplet(), zip);
      const child = spawn('unzip', ['-p', zip, 'dossier_complet.csv'], { stdio: ['ignore', 'pipe', 'ignore'] });
      const done = new Promise((ok) => child.on('close', ok).on('error', () => ok(1)));
      const evol = {}, sec = {}, prop = {}, hlm = {}, chom = {};
      let ix = null, y1 = 0, y0 = 0; // millésimes : le dernier, et le précédent pour la population
      for await (const line of createInterface({ input: child.stdout, crlfDelay: Infinity })) {
        const c = cells(line);
        if (!ix) { ix = Object.fromEntries(c.map((k, i) => [k, i])); const has = (f) => c.map((k) => +(k.match(new RegExp(`^P(\\d\\d)_${f}$`))?.[1] ?? 0)).filter(Boolean).sort((a, b) => b - a); [y1] = has('RSECOCC'); y0 = has('POP').find((y) => y < y1); if (!y1 || !y0) throw new Error('format inattendu'); continue; }
        const v = (k) => num(c[ix[k]]), ratio = (o, a, b, min) => { if (a !== null && b >= min) o[c[0]] = +((a / b) * 100).toFixed(1); };
        ratio(sec, v(`P${y1}_RSECOCC`), v(`P${y1}_LOG`), 20);
        ratio(prop, v(`P${y1}_RP_PROP`), v(`P${y1}_RP`), 20);
        ratio(hlm, v(`P${y1}_RP_LOCHLMV`), v(`P${y1}_RP`), 20);
        ratio(chom, v(`P${y1}_CHOM1564`), v(`P${y1}_ACT1564`), 50);
        const a = v(`P${y0}_POP`), b = v(`P${y1}_POP`);
        if (a >= 50 && b) evol[c[0]] = +(((b / a) ** (1 / (y1 - y0)) - 1) * 100).toFixed(1);
      }
      if (await done) throw new Error('archive incomplète');
      return { year: 2000 + y1, evol, sec, prop, hlm, chom };
    } finally { await rm(dir, { recursive: true, force: true }); }
  },
  async medecins() {
    const dir = await mkdtemp(join(tmpdir(), 'apl-')), file = join(dir, 'a.xlsx');
    try {
      await writeFile(file, Buffer.from(await (await get('https://data.drees.solidarites-sante.gouv.fr/api/v2/catalog/datasets/530_l-accessibilite-potentielle-localisee-apl/attachments/indicateur_d_apl_aux_medecins_generalistes_xlsx')).arrayBuffer()));
      const part = (p) => execFileSync('unzip', ['-p', file, p], { maxBuffer: 2e8 }).toString();
      // Un onglet par année, dans l'ordre : le dernier est le plus récent.
      const sheets = [...part('xl/workbook.xml').matchAll(/<sheet [^>]*name="APL (\d{4})"[^>]*sheetId="(\d+)"/g)].map((m) => [+m[1], m[2]]).sort((a, b) => b[0] - a[0]);
      const strings = [...part('xl/sharedStrings.xml').matchAll(/<si>(.*?)<\/si>/gs)].map((m) => m[1].replace(/<[^>]+>/g, ''));
      const med = {};
      for (const [, row] of part(`xl/worksheets/sheet${sheets[0][1]}.xml`).matchAll(/<row [^>]*>(.*?)<\/row>/gs)) {
        const c = Object.fromEntries([...row.matchAll(/<c r="([A-Z]+)\d+"([^>]*)>(?:<f>.*?<\/f>)?<v>([^<]*)/g)].map(([, k, a, v]) => [k, a.includes('t="s"') ? strings[+v] : v]));
        if (/^\w{5}$/.test(c.A) && num(c.C) !== null) med[c.A] = +num(c.C).toFixed(1);
      }
      return { year: sheets[0][0], med };
    } finally { await rm(dir, { recursive: true, force: true }); }
  },
  async fibre() {
    const { rows } = await csv('https://data.arcep.fr/fixe/maconnexioninternet/statistiques/last/commune/commune_techno.csv');
    const fibre = {};
    for (const r of rows) if (r.type === 'all' && num(r.nbr) > 0 && num(r.elig_ftth) !== null) fibre[r.code_insee] = Math.round((num(r.elig_ftth) / num(r.nbr)) * 100);
    return { year: +rows[0].date.slice(0, 4), fibre };
  },
  async dette() {
    const base = 'https://data.ofgl.fr/api/explore/v2.1/catalog/datasets/ofgl-base-communes-consolidee';
    const { results } = await (await get(`${base}/records?group_by=exer&select=exer&limit=50`)).json();
    const year = Math.max(...results.map((r) => parseInt(r.exer, 10)));
    const { rows } = await csv(`${base}/exports/csv?${new URLSearchParams({ select: 'insee,euros_par_habitant', where: `agregat="Encours de dette" and exer=date'${year}'`, delimiter: ';' })}`);
    return { year, dette: Object.fromEntries(rows.map((r) => [r.insee, num(r.euros_par_habitant)]).filter(([, v]) => v !== null).map(([c, v]) => [c, Math.round(v)])) };
  },
  async radon() {
    const { rows } = table((await (await get(DG + '531e3fbc-719b-4d71-8504-ce607eab553b')).text()).replaceAll(',', ';'));
    const radon = {};
    for (const r of rows) { const n = +r.classe_potentiel_radon?.match(/\d/)?.[0]; if (n && +r.valeur > 0) radon[r.geocode_commune] = n; }
    return { year: await yearOf('531e3fbc-719b-4d71-8504-ce607eab553b'), radon };
  },
  async taxes() {
    const base = 'https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/fiscalite-locale-des-particuliers';
    const { results } = await (await get(`${base}/records?group_by=exercice&select=exercice&limit=50`)).json();
    const year = Math.max(...results.map((r) => +r.exercice));
    const { rows } = await csv(`${base}/exports/csv?delimiter=%3B&select=insee_com,taux_global_tfb,taux_plein_teom,thsurtaxrstau&where=exercice%3D%22${year}%22`);
    const pick = (k) => Object.fromEntries(rows.map((r) => [r.insee_com, num(r[k])]).filter(([, v]) => v));
    return { year, tfb: pick('taux_global_tfb'), teom: pick('taux_plein_teom'), surtaxe: pick('thsurtaxrstau') };
  },
  // Part des prélèvements d'eau du robinet conformes aux limites de qualité, bactériologiques et chimiques.
  async eau() {
    const { resources } = await (await get('https://www.data.gouv.fr/api/1/datasets/5cf8d9ed8b4c4110294c841d/')).json(), now = new Date();
    // L'année en cours ne compte qu'à partir de juillet : avant, trop peu de prélèvements.
    const [last] = resources.map((r) => [+(r.title.match(/^dis-(\d{4})\.zip$/)?.[1] ?? 0), r.url]).filter(([y]) => y && (y < now.getFullYear() || now.getMonth() >= 6)).sort((a, b) => b[0] - a[0]);
    if (!last) throw new Error('fichier introuvable');
    const dir = await mkdtemp(join(tmpdir(), 'eau-')), zip = join(dir, 'e.zip');
    try {
      await download(last[1], zip);
      const read = async (name, need, each) => {
        const child = spawn('unzip', ['-p', zip, name], { stdio: ['ignore', 'pipe', 'inherit'] }), done = new Promise((ok, ko) => { child.on('close', (c) => (c ? ko(new Error(`unzip : ${c}`)) : ok())); child.on('error', ko); });
        let h = null;
        for await (const line of createInterface({ input: child.stdout, crlfDelay: Infinity })) {
          const c = splitCsv(line);
          if (!h) { h = c; for (const k of need) if (!h.includes(k)) throw new Error(`colonne ${k} absente`); } else each(need.map((k) => c[h.indexOf(k)]));
        }
        await done;
      };
      const nets = new Map(), sums = {}, eau = {};
      await read('DIS_PLV_*.txt', ['cdreseau', 'plvconformitebacterio', 'plvconformitechimique'], ([net, bac, chi]) => { const s = nets.get(net) ?? nets.set(net, [0, 0]).get(net); s[0]++; if (bac !== 'N' && chi !== 'N') s[1]++; });
      const seen = new Set();
      await read('DIS_COM_UDI_*.txt', ['inseecommune', 'cdreseau'], ([c, net]) => { const s = nets.get(net); if (!s || seen.has(c + net)) return; seen.add(c + net); const o = (sums[c] ??= [0, 0]); o[0] += s[0]; o[1] += s[1]; });
      for (const [c, [n, ok]] of Object.entries(sums)) if (n >= 5) eau[c] = +((ok / n) * 100).toFixed(1);
      return { year: last[0], eau };
    } finally { await rm(dir, { recursive: true, force: true }); }
  },
  // Logements autorisés par an pour 1 000 habitants, en moyenne sur les trois dernières années complètes.
  async permis() {
    const base = 'https://data.statistiques.developpement-durable.gouv.fr/dido/api/v1/', id = '9c90a880-4ba0-49b4-b99d-d7dd6c810dd0';
    const { datafiles } = await (await get(`${base}datasets/6513ee3a3b05e5cd969c270f`)).json(), today = new Date().toISOString();
    const last = datafiles.find((f) => f.rid === id)?.millesimes.filter((m) => m.date_diffusion < today).map((m) => m.millesime).sort().at(-1);
    if (!last) throw new Error('aucun millésime diffusé');
    const year = +last.slice(0, 4) - 1, total = {}, constr = {};
    const [{ rows }, people] = await Promise.all([csv(`${base}datafiles/${id}/csv?${new URLSearchParams({ millesime: last, withColumnName: true, withColumnDescription: false, withColumnUnit: false, ANNEE: `gte:${year - 2}`, TYPE_LGT: 'eq:Tous Logements' })}`), SOURCES.population()]);
    for (const r of rows) if (+r.ANNEE >= year - 2 && +r.ANNEE <= year && r.TYPE_LGT === 'Tous Logements') total[r.COMM] = (total[r.COMM] || 0) + (num(r.LOG_AUT) || 0);
    for (const [c, n] of Object.entries(total)) if (people.pop[c] >= 50) constr[c] = +(((n / 3) * 1000) / people.pop[c]).toFixed(1);
    return { year, constr };
  },
  async cambriolages() {
    const src = Readable.fromWeb((await get(DG + '44ef4323-1097-48d5-8719-3c544b55d294')).body), gz = createGunzip();
    src.on('error', (e) => gz.destroy(e)); src.pipe(gz);
    let h = null, year = 0, camb = {};
    for await (const line of createInterface({ input: gz, crlfDelay: Infinity })) {
      if (!h) { h = cells(line); if (!h[0].startsWith('CODGEO')) throw new Error('format inattendu'); continue; }
      if (!line.includes('Cambriolages de logement')) continue;
      const c = cells(line), y = +c[h.indexOf('annee')];
      if (y > year) { year = y; camb = {}; }
      // « ndiff » : effectif trop faible pour être diffusé, on ne publie donc rien.
      if (y === year && c[h.indexOf('est_diffuse')] === 'diff') { const v = num(c[h.indexOf('taux_pour_mille')]); if (v !== null) camb[c[0]] = +v.toFixed(1); }
    }
    return { year, camb };
  },
  async vacance() {
    const { h, rows } = await csv(DG + '2e0417b4-902d-4c60-90e7-bf5df148cb87');
    const y = Math.max(...h.map((k) => +(k.match(/^ff_pp_total_(\d\d)$/)?.[1] ?? 0)));
    const vac = {};
    for (const r of rows) { const a = num(r[`pp_vacant_${y}`]), b = num(r[`ff_pp_total_${y}`]); if (a !== null && b >= 50) vac[r[h[0]]] = +((a / b) * 100).toFixed(1); }
    return { year: 2000 + y, vac };
  },
  async zonage() {
    const { h, rows } = await csv(DG + '13f7282b-8a25-43ab-9713-8bb4e476df55');
    return { year: await yearOf('13f7282b-8a25-43ab-9713-8bb4e476df55'), abc: Object.fromEntries(rows.map((r) => [r[h[0]], r[h[3]]]).filter(([, v]) => v)) };
  },
  async dpe() {
    const deps = [...Array.from({ length: 95 }, (_, i) => String(i + 1).padStart(2, '0')).filter((d) => d !== '20'), '2A', '2B', '971', '972', '973', '974'];
    const pass = {};
    await Promise.all(Array.from({ length: 4 }, async () => {
      while (deps.length) {
        const d = deps.shift();
        const j = await (await get(`https://data.ademe.fr/data-fair/api/v1/datasets/dpe03existant/values_agg?field=code_insee_ban;etiquette_dpe&agg_size=1000;7&size=0&qs=code_departement_ban:${d}`)).json();
        for (const c of j.aggs) if (c.total >= 30) pass[c.value] = Math.round((c.aggs.filter((x) => x.value === 'F' || x.value === 'G').reduce((a, x) => a + x.total, 0) / c.total) * 100);
      }
    }));
    return { year: null, pass };
  },
};

const previous = await fetch(PREVIOUS, { signal: AbortSignal.timeout(120000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const covered = (k) => { const i = previous?.fields.indexOf(k) ?? -1; return i < 0 ? 0 : Object.values(previous.com).filter((v) => v[i] !== null && v[i] !== undefined).length; };
const data = {}, years = {};
let fresh = 0;
await Promise.all(Object.entries(SOURCES).map(async ([name, fn]) => {
  try {
    const { year, ...fields } = await within(LIMIT, () => retry(fn, 2)); // un fichier coupé en route est redemandé
    for (const [k, v] of Object.entries(fields)) { if (Object.keys(v).length < 100) throw new Error(`${k} : presque vide`); if (shrunk(Object.keys(v).length, covered(k))) throw new Error(`${k} : ${Object.keys(v).length} communes au lieu de ${covered(k)}`); data[k] = v; years[k] = year; }
    fresh++;
    console.log(name, year ?? '', Object.entries(fields).map(([k, v]) => `${k}=${Object.keys(v).length}`).join(' '));
  } catch (e) { console.warn(`::warning::Source « ${name} » indisponible : ${e.message}`); }
}));
if (!fresh) throw new Error('Aucune source disponible');
if (previous) for (const k of previous.fields) if (!data[k]) {
  const i = previous.fields.indexOf(k);
  data[k] = Object.fromEntries(Object.entries(previous.com).map(([c, v]) => [c, v[i]]).filter(([, v]) => v !== null && v !== undefined));
  years[k] = previous.years[k];
}
// Paris, Lyon, Marseille : les arrondissements héritent des valeurs de la ville quand ils n'en ont pas.
const codes = new Set(Object.values(data).flatMap((o) => Object.keys(o)));
for (const o of Object.values(data)) for (const [p, re] of Object.entries(PARENTS)) if (o[p] !== undefined) for (const c of codes) if (re.test(c) && o[c] === undefined) o[c] = o[p];
for (const p of Object.keys(PARENTS)) codes.delete(p);

const fields = Object.keys(data).sort();
const com = {};
for (const c of [...codes].sort()) if (/^(\d\d|2[AB])\d{3}$/.test(c)) com[c] = fields.map((k) => data[k][c] ?? null);
await writeFile(new URL('../data/communes.json', import.meta.url), JSON.stringify({ fields, years, com }));
console.log(`${Object.keys(com).length} communes, ${fields.join(' ')}`);

// Contours des quartiers prioritaires 2024 (moins utile que le reste : un échec n'arrête rien).
try {
  const online = async () => ({ features: (await (await get(new URL('qpv.json', PREVIOUS))).json()).features.map((f) => ({ ...f, properties: { nom_quartier: f.properties.nom } })) });
  const g = await within(LIMIT / 5, () => retry(async () => (await get('https://opendata.caissedesdepots.fr/api/explore/v2.1/catalog/datasets/quartiers-prioritaires-de-la-politique-de-la-ville-au-1er-janvier-2024/exports/geojson')).json(), 2)).catch((e) => { console.warn(`::warning::Quartiers prioritaires : ${e.message}`); return within(LIMIT / 5, online); }); // à défaut, ceux du site en ligne
  // Simplification (Douglas-Peucker, environ 4 m) : le fichier est lu par les téléphones.
  const thin = (p) => {
    if (p.length < 5) return p;
    const keep = new Set([0, p.length - 1]), stack = [[0, p.length - 1]];
    while (stack.length) {
      const [a, b] = stack.pop(), [ax, ay] = p[a], dx = p[b][0] - ax, dy = p[b][1] - ay, len = Math.hypot(dx, dy);
      let best = 0, at = -1;
      for (let i = a + 1; i < b; i++) { const d = len ? Math.abs(dy * (p[i][0] - ax) - dx * (p[i][1] - ay)) / len : Math.hypot(p[i][0] - ax, p[i][1] - ay); if (d > best) { best = d; at = i; } }
      if (best > 0.00004) { keep.add(at); stack.push([a, at], [at, b]); }
    }
    return keep.size < 4 ? p : p.filter((_, i) => keep.has(i));
  };
  const round = (x) => (typeof x[0][0] === 'number' ? thin(x).map((c) => [+c[0].toFixed(5), +c[1].toFixed(5)]) : x.map(round));
  const features = g.features.filter((f) => f.geometry).map((f) => ({ type: 'Feature', geometry: { type: f.geometry.type, coordinates: round(f.geometry.coordinates) }, properties: { nom: f.properties.nom_quartier } }));
  if (features.length < 1000) throw new Error('presque vide');
  await writeFile(new URL('../data/qpv.json', import.meta.url), JSON.stringify({ type: 'FeatureCollection', features }));
  // Les mêmes par carreaux de 0,2° : la fiche d'une parcelle ne lit que le sien.
  const tiles = new Map(), dir = new URL('../data/qpv/', import.meta.url);
  for (const f of features) {
    const xy = f.geometry.coordinates.flat(Infinity), x = xy.filter((_, i) => i % 2 === 0), y = xy.filter((_, i) => i % 2);
    for (const k of tilesIn([Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)])) { if (!tiles.has(k)) tiles.set(k, []); tiles.get(k).push(f); }
  }
  await rm(dir, { recursive: true, force: true }); await mkdir(dir, { recursive: true });
  for (const [k, list] of tiles) await writeFile(new URL(`${k}.json`, dir), JSON.stringify(list));
  console.log(`${features.length} quartiers prioritaires, ${tiles.size} carreaux`);
} catch (e) { console.warn(`::warning::Quartiers prioritaires indisponibles : ${e.message}`); }

const lastIrve = () => fetch(new URL('irve.json', PREVIOUS)).then((r) => r.json()).then((d) => d.layer); // à défaut, celle du site en ligne
try { const layer = await within(LIMIT / 5, irve).catch(lastIrve); await writeFile(new URL('../data/irve.json', import.meta.url), JSON.stringify({ layer })); console.log(layer); }
catch (e) { console.warn(`::warning::Bornes de recharge : ${e.message}`); }
