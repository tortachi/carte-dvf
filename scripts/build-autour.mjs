// Ce qui entoure un logement, rangé par carreaux de 0,2° (0,1° pour les pistes cyclables) lus à la demande.
//   data/accidents/  [[longitude, latitude, année, gravité de 0 à 2], …]
//   data/lieux/      [[type, longitude, latitude, nom, détail], …]
//   data/velo/       [[1 séparé ou 2 sur chaussée, longitude, latitude, longitude, latitude, …], …]
//   data/zfe.json    zones à faibles émissions en vigueur
// Usage : node scripts/build-autour.mjs [accidents|lieux|velo|zfe]
import { access, readFile, writeFile } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { tileOf } from '../js/base.js';
import { splitCsv } from './csv.mjs';
import { add, download, harvest, lighten, LIMIT, page, resources, rows, thin, within } from './editions.mjs';

const out = (k) => fileURLToPath(new URL(`../data/${k}/`, import.meta.url));
const num = (s) => parseFloat(String(s).trim().replace(',', '.'));
const semi = (l) => l.split(';').map((c) => c.replace(/^"|"$/g, ''));
const YEARS = 5;

/** Gravité d'un accident, d'après celle de ses usagers (1 indemne, 2 tué, 3 hospitalisé, 4 blessé léger). */
export const worst = (list) => (list.includes(2) ? 2 : list.includes(3) ? 1 : 0);
/** Nature d'un aménagement cyclable : 1 séparé des voitures, 2 sur la chaussée, 0 non retenu. */
export function lane(a, b) {
  const kind = (s = '') => (/PISTE|VOIE VERTE|MIXTE PIETON/.test(s) ? 1 : /BANDE CYCLABLE|SENS CYCLABLE BANDE|COULOIR BUS|VELO RUE/.test(s) ? 2 : 0);
  const k = [kind(a), kind(b)].filter(Boolean); return k.length ? Math.min(...k) : 0;
}
/** Une friche encore à l'abandon : le nom de son propriétaire n'est jamais repris. */
export function wasteland(r) {
  const [, lon, lat] = r.geompoint.match(/POINT \(([-\d.]+) ([-\d.]+)\)/) || [];
  if (!lon || !/^friche (avec|sans) projet$/.test(r.site_statut)) return null;
  const type = /^(inconnu|autre|mixte|NA|)$/.test(r.site_type) ? 'Friche' : r.site_type[0].toUpperCase() + r.site_type.slice(1), area = parseInt(r.unite_fonciere_surface, 10);
  return ['friche', +(+lon).toFixed(5), +(+lat).toFixed(5), type, [r.site_statut === 'friche avec projet' ? 'projet en cours' : 'sans projet connu', area > 0 && `terrain de ${area.toLocaleString('fr-FR').replace(/\s/g, '\u00a0')}\u00a0m²`, /avérée/.test(r.sol_pollution_existe) && 'sol pollué'].filter(Boolean).join(', ')];
}
/** Zones en vigueur ou à venir, avec la seule règle utile : la vignette exigée des voitures. */
export const zones = (features, day) => features.map((f) => { const p = f.properties; return { type: 'Feature', geometry: f.geometry, properties: { debut: p.date_debut || '', fin: p.date_fin || p.date_fin_init || '', vp: /^V\d$/.test(p.vp_critair) ? +p.vp_critair[1] : p.vp_critair ? 6 : 0 } }; }).filter((f) => f.geometry && (!f.properties.fin || f.properties.fin >= day));

const SOURCES = {
  async accidents(dir) {
    const list = await resources('53698f4ca3a729239d2036df'), of = (re) => new Map(list.filter((r) => re.test(r.title)).map((r) => [+r.title.match(/(20\d\d)\.csv$/)?.[1], r.url]).filter(([y]) => y));
    const where = of(/^car[ac]\w*[-_]\d{4}\.csv$/i), who = of(/^usagers[-_]\d{4}\.csv$/i), years = [...where.keys()].filter((y) => who.has(y)).sort((a, b) => b - a).slice(0, YEARS), tiles = new Map(); let n = 0;
    if (years.length < YEARS) throw new Error('années manquantes');
    for (const y of years) {
      const a = join(dir, 'a.csv'), b = join(dir, 'b.csv'), hurt = new Map(); await Promise.all([download(where.get(y), a), download(who.get(y), b)]);
      await rows(b, semi, ['Num_Acc', 'grav'], (r) => { const l = hurt.get(r.Num_Acc); if (l) l.push(+r.grav); else hurt.set(r.Num_Acc, [+r.grav]); });
      await rows(a, semi, ['lat', 'long', 'an'], (r) => {
        const lon = num(r.long), lat = num(r.lat), g = hurt.get(r.Num_Acc ?? r.Accident_Id);
        if (lon && lat && g) { n++; add(tiles, tileOf(lon, lat), [+lon.toFixed(5), +lat.toFixed(5), y, worst(g)]); }
      });
    }
    if (n < 200000) throw new Error(`${n} accidents seulement`);
    return tiles;
  },
  async lieux(dir) {
    const tiles = new Map(), count = {}, put = (r) => { count[r[0]] = (count[r[0]] || 0) + 1; add(tiles, tileOf(r[1], r[2]), r); };
    const [fs, fr] = await Promise.all([resources('62503e25bc0f6370f4a651ce').then((l) => l.find((r) => /^Liste des structures/.test(r.title))?.url), resources('61892a26c94e39bde1dbf7ac').then((l) => l.find((r) => r.title === 'friches-standard.csv')?.url)]);
    if (!fs || !fr) throw new Error('fichiers introuvables');
    const a = join(dir, 'fs.csv'), b = join(dir, 'fr.csv'); await Promise.all([download(fs, a), download(fr, b)]);
    await rows(a, (l) => splitCsv(l, ';'), ['lib_fs', 'latitude', 'longitude', 'format_fs'], (r) => { const lon = num(r.longitude), lat = num(r.latitude); if (lon && lat && r.format_fs === 'Fixe') put(['fs', +lon.toFixed(5), +lat.toFixed(5), r.lib_fs.slice(0, 80), '']); });
    await rows(b, (l) => splitCsv(l, ';'), ['geompoint', 'site_type', 'site_statut', 'unite_fonciere_surface', 'sol_pollution_existe'], (r) => { const w = wasteland(r); if (w) put(w); });
    const SINOE = 'https://data.ademe.fr/data-fair/api/v1/datasets/sinoe-(r)-annuaire-des-decheteries-dma/', { aggs } = await (await page(`${SINOE}values_agg?field=ANNEE&agg_size=50`)).json();
    let url = `${SINOE}lines?size=2000&select=N_SERVICE,GPS_LAT,GPS_LONG&qs=${encodeURIComponent(`ANNEE:${Math.max(...aggs.map((x) => +x.value))}`)}`;
    while (url) { const j = await (await page(url)).json(); for (const r of j.results) if (r.GPS_LONG && r.GPS_LAT) put(['dechet', +r.GPS_LONG.toFixed(5), +r.GPS_LAT.toFixed(5), r.N_SERVICE.slice(0, 80), '']); url = j.next; }
    for (const [k, min] of [['fs', 2000], ['dechet', 3000], ['friche', 10000]]) if (!(count[k] > min)) throw new Error(`${k} : ${count[k] || 0} lieux seulement`);
    return tiles;
  },
  async velo(dir) {
    const last = (await resources('60a37b7f303fdf4f2654b73d')).filter((r) => /^france-\d{8}\.geojson$/.test(r.title)).sort((a, b) => (a.title < b.title ? 1 : -1))[0], file = process.env.VELO || join(dir, 'velo.json'), tiles = new Map(); let n = 0, rest = '';
    if (!process.env.VELO) await download(last.url, file);
    const MARK = '{"type":"Feature",', read = (s) => {
      const f = JSON.parse(MARK + s), k = f.geometry?.type === 'LineString' && lane(f.properties.ame_d, f.properties.ame_g); if (!k) return;
      const line = thin(f.geometry.coordinates).flatMap(([x, y]) => [+x.toFixed(5), +y.toFixed(5)]); n++; add(tiles, tileOf(line[0] * 2, line[1] * 2), [k, ...line]);
    };
    // Le fichier dépasse 300 Mo : il est lu morceau par morceau. Le premier est l'en-tête.
    let head = true;
    for await (const chunk of createReadStream(file, { encoding: 'utf8', highWaterMark: 1 << 22 })) {
      const parts = (rest + chunk).split(MARK); rest = parts.pop();
      for (const p of parts) if (head) head = false; else read(p.trimEnd().replace(/,$/, ''));
    }
    read(rest.trimEnd().replace(/\]\s*\}$/, ''));
    if (n < 200000) throw new Error(`${n} tronçons seulement`);
    return tiles;
  },
};

/** Cadre [ouest, sud, est, nord] d'un tracé. */
export function frame(coordinates) {
  const p = coordinates.flat(Infinity), x = p.filter((_, i) => i % 2 === 0), y = p.filter((_, i) => i % 2);
  return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)];
}
async function lowEmissionZones() {
  const file = fileURLToPath(new URL('../data/zfe.json', import.meta.url)), day = new Date().toISOString().slice(0, 10);
  try {
    await within(LIMIT / 5, async () => {
      const url = (await resources('625438b890bf88454b283a55')).find((r) => r.title === 'aires.geojson')?.url, list = zones((await (await page(url)).json()).features, day);
      if (list.length < 5) throw new Error('presque vide');
      const features = list.map((f) => ({ ...f, geometry: { type: f.geometry.type, coordinates: lighten(f.geometry.coordinates) } }));
      await writeFile(file, JSON.stringify({ type: 'FeatureCollection', features }));
      console.log(`${list.length} zones à faibles émissions`);
    });
  } catch (e) {
    console.warn(`::warning::Zones à faibles émissions : ${e.message}`);
    if (!(await access(file).then(() => true, () => false))) await page('https://tortachi.github.io/carte-dvf/data/zfe.json').then(async (r) => writeFile(file, await r.text())).catch(() => {});
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const names = process.argv.slice(2);
  if (!names.length || names.includes('zfe')) {
    await lowEmissionZones();
    const file = new URL('../data/zfe.json', import.meta.url);
    await writeFile(new URL('../data/zfe-cadres.json', import.meta.url), JSON.stringify(JSON.parse(await readFile(file, 'utf8')).features.map((f) => frame(f.geometry.coordinates))));
  }
  if (!names.length || names.some((k) => k !== 'zfe')) await harvest(SOURCES, names.filter((k) => k !== 'zfe'), out);
}
