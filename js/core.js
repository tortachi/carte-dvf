// Logique pure (sans DOM) de l'affichage : partagée par le navigateur, le worker, les pages et les tests.
import { BOUNDS, distance, KIND_IDS, median, quantile, usable } from './base.js';

export * from './base.js';
export const KINDS = {
  logement: { label: 'Logements', kinds: ['maison', 'appartement'], area: 'habitable' },
  maison: { label: 'Maisons', kinds: ['maison'], area: 'habitable' },
  appartement: { label: 'Appartements', kinds: ['appartement'], area: 'habitable' },
  terrain: { label: 'Terrains', kinds: ['terrain'], area: 'de terrain' },
  local: { label: 'Locaux pro', kinds: ['local'], area: 'bâtie' },
  autre: { label: 'Autres', kinds: ['dependance', 'mixte', 'plan'], area: 'bâtie' },
};
export const KIND_LABEL = {
  maison: 'Maison',
  appartement: 'Appartement',
  terrain: 'Terrain',
  local: 'Local professionnel',
  dependance: 'Dépendance',
  mixte: 'Ensemble mixte',
  plan: 'Bien vendu sur plan',
};
/** Cadre [ouest, sud, est, nord] de coordonnées GeoJSON, quel que soit leur emboîtement. */
export function boxOf(coordinates) {
  const xy = coordinates.flat(Infinity),
    b = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < xy.length; i += 2) {
    b[0] = Math.min(b[0], xy[i]);
    b[1] = Math.min(b[1], xy[i + 1]);
    b[2] = Math.max(b[2], xy[i]);
    b[3] = Math.max(b[3], xy[i + 1]);
  }
  return b;
}
export const merged = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
/** Position écrite dans l'adresse de la page, « latitude,longitude,zoom ». */
export function readPosition(text) {
  const [lat, lon, zoom, ...more] = (text || '').split(',').map(parseFloat);
  return !more.length && Math.abs(lat) <= 85 && Math.abs(lon) <= 180 && Number.isFinite(zoom) ? { center: [lon, lat], zoom } : null;
}
/** Zone dessinée, dans l'adresse de la page : « latitude,longitude » de chaque coin, séparés par « _ ». */
export const writeZone = (ring) => ring.map(([lon, lat]) => `${lat.toFixed(5)},${lon.toFixed(5)}`).join('_');
export function readZone(text) {
  const ring = (text || '').split('_').map((c) => readPosition(`${c},0`)?.center);
  return ring.length >= 3 && ring.length <= 100 && ring.every(Boolean) ? ring : null;
}
/** Réunit les communes chargées ; une vente présente dans deux communes n'est gardée qu'une fois. */
export function mergeSales(lists) {
  const byId = new Map();
  for (const list of lists) for (const s of list) if (!byId.has(s.id)) byId.set(s.id, s);
  return [...byId.values()];
}

const undelta = (a) => {
  let n = 0;
  return a.map((x) => (n += x));
};
const DAY = 864e5,
  dateOf = (n) => new Date(n * DAY).toISOString().slice(0, 10);
const WAYS = {
  All: 'Allée',
  Av: 'Avenue',
  Bd: 'Boulevard',
  Car: 'Carrefour',
  Che: 'Chemin',
  Chs: 'Chaussée',
  Cite: 'Cité',
  Cor: 'Corniche',
  Crs: 'Cours',
  Dom: 'Domaine',
  Esp: 'Esplanade',
  Fg: 'Faubourg',
  Ham: 'Hameau',
  Imp: 'Impasse',
  Lot: 'Lotissement',
  Mte: 'Montée',
  Pas: 'Passage',
  Pl: 'Place',
  Prom: 'Promenade',
  Qu: 'Quai',
  Quai: 'Quai',
  Qua: 'Quartier',
  Res: 'Résidence',
  Rle: 'Ruelle',
  Rpt: 'Rond-point',
  Rte: 'Route',
  Sen: 'Sentier',
  Sq: 'Square',
  Tra: 'Traverse',
  Vla: 'Villa',
  Vge: 'Village',
};
/** Les fichiers fiscaux abrègent le type de voie : « Imp Birouette ». */
const fullStreet = (s) => s.replace(/^\S+(?= \S)/, (w) => WAYS[w] || w);
export function unpackSales(d) {
  if (d.v !== 2) throw new Error('Version de données inconnue');
  const { table, spots: p } = d,
    days = new Map();
  const day = (n) => {
    if (!days.has(n)) days.set(n, dateOf(n));
    return days.get(n);
  };
  const places = p.parcel.map((x, i) => {
    const com = table[p.com[i]],
      street = fullStreet(table[p.street[i]]);
    return {
      addr: p.no[i] ? `${p.no[i]} ${street}` : street,
      com,
      city: table[p.city[i]],
      zip: table[p.zip[i]],
      lon: p.lon[i] === null ? null : p.lon[i] / 1e5,
      lat: p.lat[i] === null ? null : p.lat[i] / 1e5,
      parcel: x.length === 9 ? com + x : x,
    };
  });
  const ids = undelta(d.id),
    dates = undelta(d.date);
  return ids.map((n, i) => {
    const kind = KIND_IDS[d.kind[i]],
      area = d.area[i],
      rooms = d.rooms[i],
      price = d.price[i],
      it = d.items[i],
      at = places[d.spot[i]];
    const items =
      typeof it === 'number'
        ? [{ type: kind, area, rooms }, ...Array.from({ length: it }, () => ({ type: 'dependance', area: 0, rooms: 0 }))]
        : it
          ? it.split(' ').map((x) => {
              const [a, b, c] = x.split(':').map(Number);
              return { type: KIND_IDS[a], area: b, rooms: c };
            })
          : [];
    return {
      id: `${Math.floor(n / 1e8)}-${n % 1e8}`,
      date: day(dates[i]),
      nature: table[d.nature[i]],
      price,
      kind,
      area,
      land: d.land[i],
      rooms,
      ppm2: BOUNDS[kind] && area > 0 ? price / area : null,
      note: d.note[i] < 0 ? null : table[d.note[i]],
      ...at,
      parcels: d.more[i] ? [at.parcel, ...d.more[i].split(' ')] : [at.parcel],
      items,
    };
  });
}

/** À partir de ce niveau de zoom, la carte montre les ventes elles-mêmes, commune par commune. */
export const LOCAL_ZOOM = 11.7,
  MAX_COMMUNES = 12;
/** Cadre [ouest, sud, est, nord] d'une carte de w sur hh pixels, d'après son centre et son zoom. */
export function frameOf([lon, lat], zoom, w, hh) {
  const deg = 360 / (512 * 2 ** zoom),
    dx = (w / 2) * deg,
    dy = (hh / 2) * deg * Math.cos((lat * Math.PI) / 180);
  return [lon - dx, lat - dy, lon + dx, lat + dy];
}
/** Fichier d'une commune, ou d'un de ses quartiers (« v-n »). */
export const salesUrl = (code, part, root) =>
  new URL(`data/ventes/${code.slice(0, code.startsWith('97') ? 3 : 2)}/${part ? `${code}-${part}` : code}.json.gz?v=2`, root).href;
/** Quartiers d'une commune à lire pour un cadre et une parcelle ; [''] désigne le fichier entier d'une commune non découpée. */
export function partsIn(code, cut, [w, s, e, n], parcel) {
  if (!cut) return [''];
  const section = parcel && (parcel.startsWith(code) ? parcel.slice(5, 10) : parcel.slice(0, 10));
  return cut.p.flatMap(([a, b, c, d, list], i) =>
    (a <= e * 1e4 && c >= w * 1e4 && b <= n * 1e4 && d >= s * 1e4) || (section && list.split(' ').includes(section))
      ? [`${cut.v}-${i}`]
      : [],
  );
}
/** Communes ayant des ventes dans le cadre, de la plus proche du centre à la plus lointaine. */
export function communesIn(tiles, [w, s, e, n]) {
  const cx = (w + e) / 2,
    cy = (s + n) / 2,
    k = Math.cos((cy * Math.PI) / 180),
    best = new Map();
  for (const tile of tiles)
    for (const [code, [name, cells, cut]] of Object.entries(tile))
      for (const c of cells) {
        const [x, y] = c.split(',').map((v) => v / 100);
        if (x > e || x + 0.01 < w || y > n || y + 0.01 < s) continue;
        const d = Math.hypot((x + 0.005 - cx) * k, y + 0.005 - cy);
        if (!best.has(code) || d < best.get(code).d) best.set(code, { code, name, cut, d });
      }
  return [...best.values()].sort((a, b) => a.d - b.d);
}

export function matches(s, f) {
  if (!KINDS[f.type].kinds.includes(s.kind)) return false;
  const year = +s.date.slice(0, 4);
  const inside = (v, lo, hi) => (lo == null || v >= lo) && (hi == null || v <= hi);
  return (
    inside(year, f.from, f.to) &&
    inside(s.price, f.priceMin, f.priceMax) &&
    inside(s.area, f.areaMin, f.areaMax) &&
    inside(s.land, f.landMin, f.landMax) &&
    inside(s.rooms, f.roomsMin, f.roomsMax)
  );
}

/** Quatre seuils (quintiles) pour une rampe de cinq teintes. */
export function breaks(values) {
  const v = [...values].sort((a, b) => a - b);
  if (v.length < 5) return null;
  const b = [0.2, 0.4, 0.6, 0.8].map((q) => niceRound(quantile(v, q)));
  return b.every((x, i) => !i || x > b[i - 1]) ? b : null;
}
export function niceRound(x) {
  const step = x >= 1000 ? 50 : x >= 100 ? 10 : x >= 10 ? 1 : 0.1;
  return +(Math.round(x / step) * step).toFixed(1);
}
export const classOf = (v, b) => (b ? b.filter((x) => v >= x).length : 2);

export function histogram(values, bins = 28) {
  const v = [...values].sort((a, b) => a - b);
  if (v.length < 2) return null;
  let lo = quantile(v, 0.01),
    hi = quantile(v, 0.98);
  if (hi <= lo) return null;
  const raw = (hi - lo) / bins,
    mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  lo = Math.floor(lo / step) * step;
  hi = Math.ceil(hi / step) * step;
  const counts = new Array(Math.round((hi - lo) / step)).fill(0);
  // Les extrêmes sont rangés dans la première et la dernière barre.
  for (const x of v) counts[Math.max(0, Math.min(counts.length - 1, Math.floor((x - lo) / step)))]++;
  return { lo, hi, step, counts };
}

/** Médiane et volume par trimestre (ou par semestre quand les ventes sont rares). */
export function trend(sales) {
  if (!sales.length) return { unit: 'trimestre', points: [] };
  const semester = sales.length < 500;
  const per = semester ? 2 : 4;
  const key = (d) => +d.slice(0, 4) * per + Math.floor((+d.slice(5, 7) - 1) / (12 / per));
  const map = new Map();
  for (const s of sales) {
    const k = key(s.date);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(s.ppm2);
  }
  const ks = [...map.keys()],
    points = [];
  for (let k = Math.min(...ks); k <= Math.max(...ks); k++) {
    const v = map.get(k) || [];
    points.push({ year: Math.floor(k / per), part: (k % per) + 1, n: v.length, med: v.length >= 5 ? median(v) : null });
  }
  return { unit: semester ? 'semestre' : 'trimestre', points };
}

/**
 * Prix des deux dernières années publiées comparés aux deux précédentes, à type de bien égal :
 * chaque type est comparé à lui-même, puis pondéré par ses ventes. « net » dit si l'écart dépasse
 * ce que le hasard des ventes explique (seuil de 95 %). Null si les ventes sont trop rares pour conclure.
 */
const MAX_ERROR = 0.05;
export function evolution(sales, end = lastMonth(sales)) {
  if (!end) return null;
  const back = (n) => `${+end.slice(0, 4) - n}${end.slice(4)}`,
    [mid, start] = [back(2), back(4)],
    kinds = {};
  for (const s of sales) if (s.date > start && s.date <= end) (kinds[s.kind] ??= [[], []])[s.date > mid ? 0 : 1].push(Math.log(s.ppm2));
  let weight = 0,
    sum = 0,
    error = 0,
    now = 0,
    before = 0;
  for (const pair of Object.values(kinds)) {
    if (pair.some((l) => l.length < 10)) continue;
    const [a, b] = pair.map((l) => {
      l.sort((x, y) => x - y);
      return { n: l.length, med: quantile(l, 0.5), spread: (quantile(l, 0.75) - quantile(l, 0.25)) / 1.349 };
    });
    const w = a.n + b.n;
    // Erreur type d'une médiane : 1,2533 fois celle d'une moyenne.
    weight += w;
    sum += w * (a.med - b.med);
    error += w * w * 1.5708 * (a.spread ** 2 / a.n + b.spread ** 2 / b.n);
    now += a.n;
    before += b.n;
  }
  const change = sum / weight,
    se = Math.sqrt(error) / weight;
  return weight && se <= MAX_ERROR ? { change: Math.exp(change) - 1, net: Math.abs(change) > 1.96 * se, now, before } : null;
}
/** Fin du dernier mois de ventes, pour comparer des périodes entières (« 31 » suffit en ordre alphabétique). */
export const lastMonth = (sales) => {
  const d = sales.reduce((m, s) => (s.date > m ? s.date : m), '');
  return d && `${d.slice(0, 7)}-31`;
};

function weightedQuantile(list, q) {
  const v = [...list].sort((a, b) => a.v - b.v),
    total = v.reduce((a, b) => a + b.w, 0);
  let acc = 0;
  for (const x of v) {
    acc += x.w;
    if (acc >= total * q) return x.v;
  }
  return v.at(-1).v;
}

/** Estimation par ventes comparables : proches, de surface voisine, récentes. */
export function estimate(sales, t) {
  const last = sales.reduce((m, s) => (s.date > m ? s.date : m), '');
  const pool = [];
  for (const s of sales) {
    if (s.kind !== t.kind || !usable(s) || s.lon === null) continue;
    const ratio = s.area / t.area;
    if (ratio < 0.65 || ratio > 1.5) continue;
    if (t.rooms && s.rooms && Math.abs(s.rooms - t.rooms) > 2) continue;
    pool.push({ s, d: distance(t.lon, t.lat, s.lon, s.lat), age: (new Date(last) - new Date(s.date)) / 31557600000, ratio });
  }
  let near = [],
    radius = 0;
  for (radius of [250, 500, 1000, 2000, 4000]) {
    near = pool.filter((p) => p.d <= radius);
    if (near.length >= 15) break;
  }
  if (near.length < 5) return { ok: false, count: near.length, radius };
  for (const p of near) {
    let w = Math.exp(-p.d / (radius / 2)) * Math.exp(-p.age / 2) * Math.exp(-Math.abs(Math.log(p.ratio)) / 0.25);
    if (t.kind === 'maison' && t.land && p.s.land) w *= Math.exp(-Math.abs(Math.log(p.s.land / t.land)) / 0.8);
    p.w = w;
  }
  near.sort((a, b) => b.w - a.w);
  const top = near.slice(0, 40),
    list = top.map((p) => ({ v: p.s.ppm2, w: p.w }));
  const [low, mid, high] = [0.12, 0.5, 0.88].map((q) => weightedQuantile(list, q));
  const spread = (high - low) / mid;
  const confidence = top.length >= 20 && radius <= 1000 && spread < 0.5 ? 'bonne' : top.length >= 10 && spread < 0.8 ? 'moyenne' : 'faible';
  return {
    ok: true,
    ppm2: mid,
    low: low * t.area,
    mid: mid * t.area,
    high: high * t.area,
    radius,
    confidence,
    comps: top.map((p) => ({ sale: p.s, d: p.d })),
  };
}

export function toCsv(sales) {
  const cols = [
    ['date', 'date'],
    ['nature', 'nature'],
    ['type', 'kind'],
    ['prix_eur', 'price'],
    ['surface_m2', 'area'],
    ['pieces', 'rooms'],
    ['terrain_m2', 'land'],
    ['prix_m2', 'ppm2'],
    ['remarque', 'note'],
    ['adresse', 'addr'],
    ['code_postal', 'zip'],
    ['commune', 'city'],
    ['code_insee', 'com'],
    ['parcelle', 'parcel'],
    ['longitude', 'lon'],
    ['latitude', 'lat'],
  ];
  const q = (v, c) => {
    v = v ?? '';
    if (typeof v === 'number') v = String(+v.toFixed(c === 'lon' || c === 'lat' ? 6 : 2)).replace('.', ',');
    v = String(v);
    return /[";\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  };
  return '\uFEFF' + [cols.map((c) => c[0]).join(';'), ...sales.map((s) => cols.map((c) => q(s[c[1]], c[1])).join(';'))].join('\n');
}
