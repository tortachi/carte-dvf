// Recherche d'adresses dans la base d'une copie privée. Réponses de même forme que celles du service de l'IGN.
import { cellOf } from './bases.mjs';

const SHORT = { st: 'saint', ste: 'sainte', av: 'avenue', ave: 'avenue', bd: 'boulevard', bld: 'boulevard', boul: 'boulevard', pl: 'place', r: 'rue', ch: 'chemin', che: 'chemin', imp: 'impasse', all: 'allee', rte: 'route', sq: 'square', crs: 'cours', fg: 'faubourg', fbg: 'faubourg', res: 'residence', gal: 'general', dr: 'docteur', pdt: 'president', mal: 'marechal' }; // prettier-ignore
const SMALL = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'l', 'd', 'et', 'a', 'au', 'aux', 'en']);
const TYPES = new Set(['rue', 'avenue', 'boulevard', 'place', 'chemin', 'impasse', 'allee', 'route', 'square', 'cours', 'quai', 'passage', 'sentier', 'lotissement', 'residence', 'faubourg', 'voie', 'ruelle', 'esplanade', 'promenade', 'villa', 'cite']); // prettier-ignore
/** « 5 R. de l'Église » → ['5', 'r', 'de', 'l', 'eglise']. */
export const words = (s) =>
  String(s)
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
/** Mots tels qu'ils sont rangés dans la base : abréviations développées. */
export const indexed = (s) => words(s).map((w) => SHORT[w] ?? w);

/** Sépare le numéro du reste : « 12 bis rue X » → { number: 12, rep: 'bis', terms: ['rue', 'x'] }. */
export function understand(q) {
  const m = q.match(/^\s*(\d{1,4})\s*(?:(bis|ter|quater|[a-d])(?=[\s,]))?[\s,]+(?=.*\p{L})/iu);
  let rest = q.slice(m?.[0].length ?? 0);
  if (!words(rest).length) rest = q;
  const all = words(rest),
    kept = all.filter((w) => !SMALL.has(w));
  return { number: m ? +m[1] : null, rep: (m?.[2] || '').toLowerCase(), terms: kept.length ? kept : all };
}
const meters = (x, y, lon, lat) => Math.hypot((lon - x) * 111320 * Math.cos((y * Math.PI) / 180), (lat - y) * 110540);

const cache = new WeakMap();
/** Communes gardées en mémoire : une trentaine de milliers. */
function towns(db) {
  if (!cache.has(db)) {
    const list = db.prepare('SELECT * FROM commune').all();
    for (const c of list) c.words = indexed(c.name).filter((w) => !SMALL.has(w));
    cache.set(db, { list, by: new Map(list.map((c) => [c.code, c])) });
  }
  return cache.get(db);
}
const weight = (c) => Math.log10(1 + c.n) / 6;
// Une rue de Paris 15e pèse autant que Paris entier.
const size = (c) => (c.city === c.name ? weight(c) : 1);
const feature = (lon, lat, properties) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties });
const streetFeature = (s, c, hit) => {
  const no = hit && `${hit[0]}${hit[1] ? ` ${hit[1]}` : ''}`,
    name = hit ? `${no} ${s.name}` : s.name;
  return feature(hit?.[2] ?? s.lon, hit?.[3] ?? s.lat, {
    label: `${name} ${s.cp} ${c.city}`,
    name,
    street: s.name,
    ...(hit && { housenumber: no }),
    postcode: s.cp,
    citycode: s.code,
    city: c.city,
    context: c.context,
    type: hit ? 'housenumber' : 'street',
  });
};
/** Un mot saisi répond à un mot rangé s'il lui est égal, ou s'il en est le début. */
const fits = (list, w) => (list.includes(w) || list.includes(SHORT[w]) ? 1 : list.some((x) => x.startsWith(w)) ? 0.8 : 0);

/** « q » : texte saisi ; « lon », « lat » : centre de la carte, pour préférer les réponses proches. */
export function search(db, { q = '', lon, lat, limite }) {
  const { number, rep, terms } = understand(q.slice(0, 200)),
    near = lon && lat && Number.isFinite(+lon + +lat) ? [+lon, +lat] : null;
  if (!terms.length) return null;
  const { list, by } = towns(db),
    found = [];
  const close = (x, y) => (near ? 0.5 * Math.exp(-meters(...near, x, y) / 30000) : 0);
  if (number === null)
    for (const c of list) {
      let sum = 0;
      for (const w of terms) {
        const f = fits(c.words, w) || (/^\d+$/.test(w) && c.cp.startsWith(w) ? 0.9 : 0);
        if (!f) {
          sum = 0;
          break;
        }
        sum += f;
      }
      if (sum)
        found.push({ c, score: 0.45 + (0.5 * sum) / Math.max(c.words.length, terms.length) + 0.9 * weight(c) + close(c.lon, c.lat) });
    }
  // Tous les mots doivent être là ; le dernier peut être en cours de frappe.
  const match = (loose) =>
    terms
      .map((w, i) => {
        const l = [...new Set([w, SHORT[w] ?? w])].map((x) => `"${x}"${(loose && x.length > 2) || i === terms.length - 1 ? '*' : ''}`);
        return `(${l.join(' OR ')})`;
      })
      .join(' AND ');
  const read = db.prepare('SELECT s.* FROM words JOIN street s ON s.id = words.rowid WHERE words MATCH ? ORDER BY words.rowid LIMIT ?');
  const around = near && list.filter((c) => Math.abs(c.lon - near[0]) < 0.25 && Math.abs(c.lat - near[1]) < 0.17).sort((a, b) => b.n - a.n).slice(0, 80); // prettier-ignore
  const nearby =
    around?.length &&
    db.prepare(
      `SELECT s.* FROM street s WHERE s.code IN (${around.map(() => '?').join()}) AND s.id IN (SELECT rowid FROM words WHERE words MATCH ?) LIMIT 1500`,
    );
  let rows = [];
  for (const loose of [false, true]) {
    const m = match(loose);
    // Les rues des plus grandes communes portent les plus petits numéros : une liste coupée garde les plus probables.
    rows = read.all(m, 1500);
    if (rows.length === 1500 && nearby) rows.push(...nearby.all(...around.map((c) => c.code), m));
    if (rows.length) break;
  }
  const seen = new Set();
  for (const s of rows) {
    if (seen.has(s.id)) continue;
    seen.add(s.id);
    const c = by.get(s.code),
      name = indexed(s.name).filter((w) => !SMALL.has(w)),
      hits = terms.map((w) => fits(name, w));
    // Un mot qui ne désigne que la commune ne fait pas une réponse : « Bordeaux » n'est pas une rue de Bordeaux.
    if (!hits.some((h, i) => h && !TYPES.has(SHORT[terms[i]] ?? terms[i])) && !(terms.length === 1 && hits[0])) continue;
    const got = hits.reduce((a, x) => a + x, 0),
      town = c.words.every((w) => terms.some((t) => t === w || SHORT[t] === w));
    found.push({ c, s, score: (0.7 * got) / Math.max(name.length, got) + (town ? 0.35 : 0) + 0.5 * size(c) + close(s.lon, s.lat) });
  }
  found.sort((a, b) => b.score - a.score);
  // « 8 mai 1945 » : le nombre fait partie du nom, ce n'est pas un numéro.
  const own = (s) => words(s.name).includes(String(number)) && !terms.some((w) => TYPES.has(SHORT[w] ?? w));
  if (number !== null) {
    // Une rue qui possède le numéro demandé passe devant celles qui ne l'ont pas.
    found.splice(60);
    for (const f of found) {
      const nums = own(f.s) ? [] : JSON.parse(f.s.nums).filter((x) => x[0] === number);
      f.hit = nums.find((x) => x[1] === rep) ?? (rep ? null : nums[0]);
      if (f.hit) f.score += 0.5;
    }
    found.sort((a, b) => b.score - a.score);
  }
  const max = Math.min(Math.max(Math.trunc(limite) || 6, 1), 20),
    features = [],
    labels = new Set();
  for (const { c, s, hit } of found) {
    const f = s
      ? streetFeature(s, c, hit)
      : feature(c.lon, c.lat, {
          label: c.name,
          name: c.name,
          city: c.name,
          citycode: c.code,
          postcode: c.cp,
          context: c.context,
          type: 'municipality',
        });
    if (labels.has(f.properties.label)) continue;
    labels.add(f.properties.label);
    features.push(f);
    if (features.length === max) break;
  }
  return { type: 'FeatureCollection', features };
}
/** Adresse la plus proche d'un point, à moins de 500 m environ. */
export function reverse(db, { lon, lat }) {
  if (!lon || !lat || !(Math.abs(lon) <= 180 && Math.abs(lat) <= 90)) return null;
  const at = [+lon, +lat],
    ids = new Set(),
    cells = db.prepare('SELECT street FROM near WHERE cell = ?');
  for (const dx of [-0.005, 0, 0.005])
    for (const dy of [-0.005, 0, 0.005]) for (const r of cells.all(cellOf(at[0] + dx, at[1] + dy))) ids.add(r.street);
  const read = db.prepare('SELECT * FROM street WHERE id = ?');
  let best = null;
  for (const id of ids) {
    const s = read.get(id);
    for (const x of JSON.parse(s.nums)) {
      const d = meters(...at, x[2], x[3]);
      if (!best || d < best.d) best = { d, s, x };
    }
  }
  if (!best) return { type: 'FeatureCollection', features: [] };
  const f = streetFeature(best.s, towns(db).by.get(best.s.code), best.x);
  f.properties.distance = Math.round(best.d);
  return { type: 'FeatureCollection', features: [f] };
}
