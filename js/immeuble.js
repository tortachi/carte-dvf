// Immeuble, copropriété, collège de secteur et réseau mobile : règles de lecture des données publiques, sans affichage.
import { distance, inPolygon } from './core.js';

const plain = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
const SHORT = { AV: 'AVENUE', AVE: 'AVENUE', BD: 'BOULEVARD', BLD: 'BOULEVARD', BVD: 'BOULEVARD', R: 'RUE', PL: 'PLACE', CHE: 'CHEMIN', CH: 'CHEMIN', IMP: 'IMPASSE', ALL: 'ALLEE', RTE: 'ROUTE', SQ: 'SQUARE', CRS: 'COURS', QU: 'QUAI', RES: 'RESIDENCE', PAS: 'PASSAGE', ST: 'SAINT', STE: 'SAINTE', DR: 'DOCTEUR', GAL: 'GENERAL', GEN: 'GENERAL', MAL: 'MARECHAL', PDT: 'PRESIDENT', PRES: 'PRESIDENT', CDT: 'COMMANDANT', CNE: 'CAPITAINE', PROF: 'PROFESSEUR' };
/** Nom de rue comparable d'un fichier à l'autre : « Av. du Gal Leclerc » = « AVENUE DU GENERAL LECLERC ». */
export const street = (s) => plain(s).split(' ').map((w) => SHORT[w] || w).join(' ');
/** Mot le plus long d'un nom de rue, pour la recherche. */
export const keyword = (s) => street(s).split(' ').slice(1).sort((a, b) => b.length - a.length)[0] || street(s);

/** Collèges publics de secteur d'une adresse, d'après les tronçons de la carte scolaire. Plusieurs codes : le secteur dépend du numéro. */
export function sectorOf(rows, name, number) {
  const n = parseInt(number, 10), want = street(name);
  const all = rows.filter((r) => r.secteur_unique !== 'O' && r.type_et_libelle && street(r.type_et_libelle) === want);
  const own = Number.isFinite(n) ? all.filter((r) => n >= (r.n_de_voie_debut ?? 0) && n <= (r.n_de_voie_fin ?? 9999) && (!r.parite || r.parite === 'PI' || (r.parite === 'P') === (n % 2 === 0))) : all;
  const pick = own.length ? own : all.length ? [] : rows.filter((r) => r.secteur_unique === 'O');
  return [...new Set(pick.map((r) => r.code_rne).filter(Boolean))];
}

const WALLS = { 1: 'pierre', 2: 'meulière', 3: 'béton', 4: 'brique', 5: 'aggloméré', 6: 'bois' };
/** Bâtiment d'habitation qui contient le point, sinon le plus proche ; null si les fichiers ne disent rien. */
export function building(features, [lon, lat]) {
  const known = features.filter((f) => f.geometry && (f.properties.date_d_apparition || f.properties.nombre_de_logements));
  let best = null;
  for (const f of known) {
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    const d = polys.some((p) => inPolygon(lon, lat, p[0])) ? 0 : Math.min(...polys.flatMap((p) => p[0].map(([x, y]) => distance(lon, lat, x, y))));
    if (!best || d < best.d) best = { d, p: f.properties };
  }
  if (!best) return null;
  const { p } = best, year = parseInt(p.date_d_apparition, 10);
  return { d: best.d, year: year > 1000 ? year : null, homes: p.nombre_de_logements || null, floors: p.nombre_d_etages || null, height: p.hauteur || null, walls: [...new Set(String(p.materiaux_des_murs ?? '').split('').map((c) => WALLS[c]).filter(Boolean))] };
}

/** Référence cadastrale du registre des copropriétés, ramenée à celle du cadastre (arrondissements de Paris et de Lyon). */
export const parcelRef = (r) => (/^(75056|69123)\d{3}/.test(r) ? `${r.slice(0, 2)}${r.slice(5, 8)}000${r.slice(8)}` : r);
/** Copropriétés de la parcelle ; à défaut de référence cadastrale, celles situées à moins de 15 m. Marseille : l'arrondissement manque au registre. */
export function coownerships(list, id, at) {
  const same = (r) => r === id || (r.startsWith('13055') && id.startsWith('132') && r.slice(5) === id.slice(5));
  const own = list.filter((c) => c[8].some(same));
  return own.length ? { exact: true, list: own } : { exact: false, list: list.filter((c) => !c[8].length && distance(...at, c[0], c[1]) < 15) };
}

/** Antenne la plus proche de chaque opérateur : [nom, distance 4G, distance 5G], du plus proche au plus lointain. */
export function antennas(list, at, max = 15000) {
  const best = new Map();
  for (const [op, lon, lat, gen] of list) {
    const d = distance(...at, lon, lat); if (d > max) continue;
    if (!best.has(op)) best.set(op, [op, Infinity, Infinity]);
    const b = best.get(op); b[1] = Math.min(b[1], d); if (gen === 5) b[2] = Math.min(b[2], d);
  }
  return [...best.values()].sort((a, b) => a[1] - b[1]);
}
