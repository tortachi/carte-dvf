// Règles de la page « Vivre près du travail » : les lieux de travail, leurs zones de trajet, les communes à portée.
import { covers } from './autour.js';
import { TYPES } from './pret.js';

export const MODES = { voiture: ['En voiture', 'car'], transports: ['En transports', null], pied: ['À pied', 'pedestrian'] };
export const TIMES = [15, 30, 45, 60, 90];
export const KINDS = { logement: 'Tous', maison: 'Maison', appartement: 'Appartement' };
export const ORDERS = {
  prix: ['Prix, du moins cher au plus cher', (a, b) => a.ppm2 - b.ppm2],
  trajet: ['Trajet le plus court', (a, b) => Math.max(...a.times) - Math.max(...b.times) || a.ppm2 - b.ppm2],
};
/** Trois paliers par trajet : pour 45 minutes, 15, 30 et 45. */
export const steps = (min) => [min / 3, (min * 2) / 3, min];
export const zoneUrl = ({ at, mode }, min) =>
  `https://data.geopf.fr/navigation/isochrone?resource=bdtopo-valhalla&point=${at.map((x) => x.toFixed(5)).join()}&costType=time&costValue=${min}&timeUnit=minute&profile=${MODES[mode][1]}&direction=arrival&crs=EPSG:4326&geometryFormat=geojson`;

/** Cadre d'une zone : écarte la plupart des communes sans calcul. */
export function frame(g) {
  const pts = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).flatMap((p) => p[0]);
  return pts.reduce(([w, s, e, n], [x, y]) => [Math.min(w, x), Math.min(s, y), Math.max(e, x), Math.max(n, y)], [180, 90, -180, -90]);
}
/** Trajet d'une commune d'après des zones, de la plus petite à la plus grande : la première qui la contient. */
export function byZones(zones) {
  const boxed = zones.map(([min, g]) => [min, g, frame(g)]);
  return (c) => {
    const p = [c[3], c[4]],
      hit = boxed.find(([, g, [w, s, e, n]]) => p[0] >= w && p[0] <= e && p[1] >= s && p[1] <= n && covers(p, g));
    return hit ? { min: hit[0] } : null;
  };
}
/** Communes à portée de tous les lieux de travail. « ways » : pour chaque lieu, le trajet d'une commune, { min, … } ou null. */
export function within(communes, ways, { type = 'logement', budget = 0 } = {}) {
  const out = [];
  for (const c of communes) {
    const v = c[TYPES[type]];
    if (c[3] === null || !v) continue;
    const trips = ways.map((way) => way(c));
    if (trips.every(Boolean))
      out.push({ c, trips, times: trips.map((t) => t.min), ppm2: v[0], recent: !!v[1], surface: budget ? budget / v[0] : null });
  }
  return out;
}
/** Région dont les horaires couvrent un point, d'après data/transports/regions.json. */
export function regionOf(regions, [x, y], communes) {
  let near = null,
    best = 0.2 ** 2; // une vingtaine de kilomètres : au-delà, on est en mer ou à l'étranger
  for (const c of communes) {
    const d = c[3] === null ? 1 : ((c[3] - x) * Math.cos((y * Math.PI) / 180)) ** 2 + (c[4] - y) ** 2;
    if (d < best) [near, best] = [c, d];
  }
  const dep = near?.[1].slice(0, near[1].startsWith('97') ? 3 : 2);
  return regions.find((r) => r.deps.includes(dep)) ?? null;
}

/** Bornes qui partagent les prix en cinq parts égales. */
export function fifths(found) {
  const l = found.map((r) => r.ppm2).sort((a, b) => a - b);
  return [...new Set([1, 2, 3, 4].map((i) => l[Math.floor((l.length * i) / 5)]))];
}

/** Adresse de la page : « #a=lat,lon,30,voiture&na=nom&b=…&type=maison&budget=250000 ». Rien n'en est envoyé au site. */
export function readPlan(hash) {
  const p = new URLSearchParams(hash.replace(/^#/, '')),
    work = (k) => {
      const [lat, lon, min, mode] = (p.get(k) ?? '').split(',');
      if (!lat || !(Math.abs(lat) <= 85) || !(Math.abs(lon) <= 180) || !TIMES.includes(+min) || !Object.hasOwn(MODES, mode)) return null;
      return { at: [+lon, +lat], min: +min, mode, name: (p.get(`n${k}`) ?? '').slice(0, 120) };
    },
    budget = +p.get('budget');
  return {
    works: [work('a'), work('b')],
    type: Object.hasOwn(KINDS, p.get('type')) ? p.get('type') : 'logement',
    budget: budget >= 10000 && budget <= 1e7 ? budget : 0,
    order: Object.hasOwn(ORDERS, p.get('tri')) ? p.get('tri') : 'prix',
  };
}
export function writePlan({ works, type, budget, order }) {
  const p = new URLSearchParams();
  works.forEach((w, i) => {
    if (!w) return;
    p.set('ab'[i], [w.at[1].toFixed(4), w.at[0].toFixed(4), w.min, w.mode].join());
    p.set(`n${'ab'[i]}`, w.name);
  });
  if (type !== 'logement') p.set('type', type);
  if (budget) p.set('budget', budget);
  if (order !== 'prix') p.set('tri', order);
  return `#${p.toString().replaceAll('%2C', ',')}`;
}
