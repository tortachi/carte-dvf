// Lecture des fichiers geo-dvf et rangement des ventes. L'affichage relit ce format avec unpackSales (js/core.js).
import { createHash } from 'node:crypto';
import { BOUNDS, KIND_IDS, median, tileOf, usable } from '../js/base.js';
import { splitCsv } from './csv.mjs';

const num = (s) => (s === '' || s === undefined ? null : Number(s));

/** Colonnes lues dans les fichiers DVF : si l'une change de nom, mieux vaut s'arrêter que compter des surfaces nulles. */
export const COLUMNS = ['id_mutation', 'date_mutation', 'numero_disposition', 'nature_mutation', 'valeur_fonciere', 'adresse_numero', 'adresse_suffixe', 'adresse_nom_voie', 'code_postal', 'code_commune', 'nom_commune', 'id_parcelle', 'code_type_local', 'surface_reelle_bati', 'nombre_pieces_principales', 'code_nature_culture', 'code_nature_culture_speciale', 'surface_terrain', 'lot1_numero', 'lot2_numero', 'longitude', 'latitude'];
/** Accumule des lignes geo-dvf, puis rend une vente par mutation (et non par ligne). */
export class SaleBuilder {
  constructor(header) {
    this.ix = Object.fromEntries(splitCsv(header.replace(/^\uFEFF/, '').trim()).map((k, i) => [k, i]));
    const lost = COLUMNS.filter((k) => !(k in this.ix));
    if (lost.length) throw new Error(`Format DVF inattendu, colonnes absentes : ${lost.join(', ')}`);
    this.groups = new Map();
  }
  add(line) {
    line = line.replace(/\r$/, '');
    if (!line) return;
    const cells = splitCsv(line);
    const id = cells[this.ix.id_mutation];
    const g = this.groups.get(id);
    if (g) g.push(cells); else this.groups.set(id, [cells]);
  }
  finish() {
    const out = [];
    for (const [id, rows] of this.groups) { const s = this.#sale(id, rows); if (s) out.push(s); }
    return out;
  }
  #sale(id, rows) {
    const g = (r, k) => r[this.ix[k]] ?? '';
    // Le prix est répété sur chaque ligne : on le compte une seule fois par disposition.
    const prices = new Map();
    for (const r of rows) { const v = num(g(r, 'valeur_fonciere')); if (v !== null) prices.set(g(r, 'numero_disposition'), v); }
    if (!prices.size) return null;
    const price = [...prices.values()].reduce((a, b) => a + b, 0);

    // Un local est répété pour chaque nature de culture de sa parcelle ; deux lots
    // identiques dans la même culture sont en revanche deux locaux distincts.
    const locals = new Map(), lands = new Map();
    for (const r of rows) {
      const parcel = g(r, 'id_parcelle');
      const culture = [g(r, 'code_nature_culture'), g(r, 'code_nature_culture_speciale'), g(r, 'surface_terrain')].join('|');
      const ground = num(g(r, 'surface_terrain'));
      if (ground) lands.set(parcel + '|' + culture, ground);
      const type = g(r, 'code_type_local');
      if (type) {
        const key = [parcel, type, g(r, 'surface_reelle_bati'), g(r, 'nombre_pieces_principales'), g(r, 'lot1_numero'), g(r, 'lot2_numero'), g(r, 'adresse_numero')].join('|');
        let l = locals.get(key);
        if (!l) locals.set(key, l = { r, type, parcel, seen: new Map() });
        l.seen.set(culture, (l.seen.get(culture) || 0) + 1);
      }
    }
    const items = [];
    for (const l of locals.values()) {
      const n = Math.max(...l.seen.values());
      for (let i = 0; i < n; i++) items.push({
        type: { 1: 'maison', 2: 'appartement', 3: 'dependance', 4: 'local' }[l.type] || 'local',
        area: num(g(l.r, 'surface_reelle_bati')) || 0,
        rooms: num(g(l.r, 'nombre_pieces_principales')) || 0, parcel: l.parcel,
      });
    }
    const main = items.filter((i) => i.type !== 'dependance');
    const types = new Set(main.map((i) => i.type));
    // Vente sur plan : le bien n'existe pas encore, la source n'en donne ni le type ni la surface.
    const plan = !items.length && /futur d.ach/i.test(g(rows[0], 'nature_mutation'));
    const kind = plan ? 'plan' : types.size > 1 ? 'mixte' : types.size === 1 ? [...types][0] : items.length ? 'dependance' : 'terrain';
    const land = [...lands.values()].reduce((a, b) => a + b, 0);
    const area = kind === 'terrain' ? land : (main.length ? main : items).reduce((a, b) => a + b.area, 0);
    const nature = g(rows[0], 'nature_mutation');

    const located = rows.filter((r) => g(r, 'longitude') !== '');
    const at = located.find((r) => main.length && g(r, 'id_parcelle') === main[0].parcel) || located[0] || rows[0];
    const ref = main.length ? rows.find((r) => g(r, 'id_parcelle') === main[0].parcel) : rows[0];
    // À partir de 9000, le cadastre attribue des numéros fictifs.
    const no = parseInt(g(ref, 'adresse_numero'), 10);
    const addr = [no && no < 9000 ? no + g(ref, 'adresse_suffixe').toLowerCase() : '', titleCase(g(ref, 'adresse_nom_voie'))].filter(Boolean).join(' ');

    const bounds = BOUNDS[kind];
    const ppm2 = bounds && area > 0 ? price / area : null;
    let note = null;
    if (!/^Vente/.test(nature)) note = 'nature';
    else if (price < 1000) note = 'symbolique';
    else if (bounds && main.length > 1) note = 'groupee';
    else if (ppm2 !== null && (ppm2 < bounds[0] || ppm2 > bounds[1])) note = 'atypique';
    return {
      id, date: g(rows[0], 'date_mutation'), nature, price, kind, area, land,
      rooms: main.reduce((a, b) => a + b.rooms, 0), ppm2, note, addr,
      com: g(ref, 'code_commune'), city: g(ref, 'nom_commune'), zip: g(ref, 'code_postal').replace(/\.0$/, '').padStart(5, '0'),
      lon: num(g(at, 'longitude')), lat: num(g(at, 'latitude')),
      parcel: main.length ? main[0].parcel : g(at, 'id_parcelle'),
      parcels: [...new Set(rows.map((r) => g(r, 'id_parcelle')))],
      items: items.map(({ type, area, rooms }) => ({ type, area, rooms })),
    };
  }
}

export function parseSales(csv) {
  const lines = csv.split('\n');
  const b = new SaleBuilder(lines[0]);
  for (let i = 1; i < lines.length; i++) b.add(lines[i]);
  return b.finish();
}

export function titleCase(s) {
  return s.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase())
    .replace(/ (De|Du|Des|La|Le|Les|Et|Sur|Aux?)(?= )/g, (m) => m.toLowerCase());
}

const DAY = 864e5;
const delta = (a) => a.map((x, i) => (i ? x - a[i - 1] : x));
const micro = (x) => (x === null ? null : Math.round(x * 1e5)); // 1e-5 degré, environ un mètre
/**
 * Format compact des fichiers communaux : des colonnes plutôt que des lignes, triées par numéro
 * de mutation, et une table des lieux (parcelle, position, adresse) partagée entre les ventes.
 */
export function packSales(sales) {
  const num = (s) => { const [y, n] = s.id.split('-'); return y * 1e8 + +n; };
  const list = sales.map((s) => [num(s), s]).sort((a, b) => a[0] - b[0]);
  const table = [], seen = new Map();
  const t = (s) => { if (!seen.has(s)) { seen.set(s, table.length); table.push(s); } return seen.get(s); };
  const spot = (s) => [s.parcel, s.lon, s.lat, s.addr, s.com, s.city, s.zip].join('|');
  const spots = [...new Map(list.map(([, s]) => [spot(s), s])).entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const at = new Map(spots.map(([k], i) => [k, i])), split = spots.map(([, s]) => s.addr.match(/^(\d+[a-z]*) (.+)$/) || [0, 0, s.addr]);
  const rows = list.map(([, s]) => s);
  // Cas courant : un seul local principal et n dépendances sans surface. On ne garde alors que n.
  const items = (s) => {
    const annex = s.items.filter((i) => i.type === 'dependance' && !i.area && !i.rooms).length, [a] = s.items;
    if (s.items.length === annex + 1 && s.items.some((i) => i.type === s.kind && i.area === s.area && i.rooms === s.rooms)) return annex;
    return a ? s.items.map((i) => [KIND_IDS.indexOf(i.type), i.area, i.rooms].join(':')).join(' ') : '';
  };
  return {
    v: 2, table,
    spots: { parcel: spots.map(([, s]) => (s.parcel.startsWith(s.com) ? s.parcel.slice(5) : s.parcel)), lon: spots.map(([, s]) => micro(s.lon)), lat: spots.map(([, s]) => micro(s.lat)), no: split.map(([, n]) => (/^\d+$/.test(n) ? +n : n)), street: split.map(([, , r]) => t(r)), com: spots.map(([, s]) => t(s.com)), city: spots.map(([, s]) => t(s.city)), zip: spots.map(([, s]) => t(s.zip)) },
    id: delta(list.map(([n]) => n)), date: delta(rows.map((s) => Date.parse(s.date) / DAY)), nature: rows.map((s) => t(s.nature)), price: rows.map((s) => s.price),
    kind: rows.map((s) => KIND_IDS.indexOf(s.kind)), area: rows.map((s) => s.area), land: rows.map((s) => s.land), rooms: rows.map((s) => s.rooms), note: rows.map((s) => (s.note ? t(s.note) : -1)),
    spot: rows.map((s) => at.get(spot(s))), more: rows.map((s) => s.parcels.filter((p) => p !== s.parcel).join(' ') || 0), items: rows.map(items),
  };
}

/** Au-delà de CUT_FROM ventes, une commune est aussi publiée par quartiers d'environ CUT_TO ventes au plus. */
const CUT_FROM = 4000, CUT_TO = 2500;
/**
 * Découpe une grande commune en groupes de sections cadastrales voisines. Une vente figure dans chaque quartier
 * où elle a une parcelle. Rend null pour une petite commune, sinon :
 *   cut   ce que lit la carte : v (version du découpage), m (médiane au m² de la commune par type),
 *         p (par quartier : ouest, sud, est, nord en 1e-4 degré, puis ses sections)
 *   parts les ventes de chaque quartier
 */
export function cutSales(sales, code) {
  if (sales.length <= CUT_FROM) return null;
  const section = (p) => (p.startsWith(code) ? p.slice(5, 10) : p.slice(0, 10)), groups = new Map();
  const mean = (l, k) => l.reduce((a, s) => a + s[k], 0) / (l.length || 1);
  for (const s of sales) for (const k of new Set(s.parcels.map(section))) { const g = groups.get(k); if (g) g.push(s); else groups.set(k, [s]); }
  const placed = sales.filter((s) => s.lon !== null), center = [mean(placed, 'lon'), mean(placed, 'lat')];
  const sections = [...groups].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, list]) => {
    const l = list.filter((s) => s.lon !== null);
    return { k, list, at: l.length ? [mean(l, 'lon'), mean(l, 'lat')] : center };
  });
  const span = (l, i) => Math.max(...l.map((g) => g.at[i])) - Math.min(...l.map((g) => g.at[i]));
  const split = (l) => {
    const n = l.reduce((a, g) => a + g.list.length, 0);
    if (n <= CUT_TO || l.length === 1) return [l];
    const axis = span(l, 0) * 0.7 > span(l, 1) ? 0 : 1, order = [...l].sort((a, b) => a.at[axis] - b.at[axis]);
    let i = 0, seen = 0;
    while (i < order.length - 1 && (seen < n / 2 || !i)) seen += order[i++].list.length;
    return [...split(order.slice(0, i)), ...split(order.slice(i))];
  };
  const parts = [], p = [];
  for (const l of split(sections)) {
    const list = [...new Set(l.flatMap((g) => g.list))], xy = list.filter((s) => s.lon !== null), ends = (k, f, r) => r(xy.reduce((a, s) => f(a, micro(s[k])), micro(xy[0]?.[k] ?? 0)) / 10);
    parts.push(list);
    p.push([ends('lon', Math.min, Math.floor), ends('lat', Math.min, Math.floor), ends('lon', Math.max, Math.ceil), ends('lat', Math.max, Math.ceil), l.map((g) => g.k).sort().join(' ')]);
  }
  const m = {};
  for (const kind of KIND_IDS) { const v = sales.filter((s) => s.kind === kind && s.com === code && usable(s)).map((s) => s.ppm2); if (v.length >= 10) m[kind] = Math.round(median(v) * 100) / 100; }
  return { parts, cut: { v: createHash('sha256').update(JSON.stringify(p)).digest('hex').slice(0, 6), m, p } };
}

/** Index { carreau: { commune: [nom, mailles de 0,01° où elle a des ventes] } }. */
export function addToIndex(index, sales) {
  for (const s of sales) if (s.lon !== null) {
    const com = ((index[tileOf(s.lon, s.lat)] ??= {})[s.com] ??= [s.city, new Set()]);
    com[1].add(`${Math.floor(s.lon * 100)},${Math.floor(s.lat * 100)}`);
  }
}

/** Années manquantes au milieu de la période, pour chaque département : { dép: [années présentes] }. */
export function gaps(years) {
  const all = Object.values(years).flat(), a = Math.min(...all), b = Math.max(...all), out = [];
  for (const [d, list] of Object.entries(years)) for (let y = a; y <= b; y++) if (!list.includes(y)) out.push(`${y}/${d}`);
  return out;
}
