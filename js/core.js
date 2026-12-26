// Logique pure (sans DOM) : partagée par le navigateur, le worker, les tests et scripts/build-data.mjs

export const KINDS = {
  logement: { label: 'Logements', kinds: ['maison', 'appartement'], area: 'habitable' },
  maison: { label: 'Maisons', kinds: ['maison'], area: 'habitable' },
  appartement: { label: 'Appartements', kinds: ['appartement'], area: 'habitable' },
  terrain: { label: 'Terrains', kinds: ['terrain'], area: 'de terrain' },
  local: { label: 'Locaux pro', kinds: ['local'], area: 'bâtie' },
  autre: { label: 'Autres', kinds: ['dependance', 'mixte'], area: 'bâtie' },
};
export const KIND_LABEL = {
  maison: 'Maison', appartement: 'Appartement', terrain: 'Terrain',
  local: 'Local professionnel', dependance: 'Dépendance', mixte: 'Ensemble mixte',
};
// Bornes de plausibilité du prix au m² : au-delà, la vente reste visible mais sort des médianes.
const BOUNDS = { maison: [100, 50000], appartement: [100, 50000], local: [20, 50000], terrain: [0.1, 10000] };

/** Découpe une ligne CSV en respectant les guillemets. */
export function splitCsv(line) {
  if (!line.includes('"')) return line.split(',');
  const out = [];
  let cur = '', quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

const num = (s) => (s === '' || s === undefined ? null : Number(s));

/** Accumule des lignes geo-dvf, puis rend une vente par mutation (et non par ligne). */
export class SaleBuilder {
  constructor(header) {
    this.ix = Object.fromEntries(splitCsv(header.replace(/^\uFEFF/, '').trim()).map((k, i) => [k, i]));
    if (!('id_mutation' in this.ix) || !('valeur_fonciere' in this.ix)) throw new Error('Format DVF inattendu');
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
    const kind = types.size > 1 ? 'mixte' : types.size === 1 ? [...types][0] : items.length ? 'dependance' : 'terrain';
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

/** Réunit les communes chargées ; une vente présente dans deux communes n'est gardée qu'une fois. */
export function mergeSales(lists) {
  const byId = new Map();
  for (const list of lists) for (const s of list) if (!byId.has(s.id)) byId.set(s.id, s);
  return [...byId.values()];
}

const KIND_IDS = ['maison', 'appartement', 'dependance', 'local', 'terrain', 'mixte'];
/** Format compact des fichiers communaux : une liste de valeurs par vente, textes répétés en table. */
export function packSales(sales) {
  const table = [], seen = new Map();
  const t = (s) => { if (!seen.has(s)) { seen.set(s, table.length); table.push(s); } return seen.get(s); };
  const rows = sales.map((s) => [s.id, s.date, t(s.nature), s.price, KIND_IDS.indexOf(s.kind), s.area, s.land, s.rooms, s.note ? t(s.note) : -1,
    s.addr, t(s.com), t(s.city), t(s.zip), s.lon, s.lat, [s.parcel, ...s.parcels.filter((p) => p !== s.parcel)].join(' '),
    s.items.map((i) => [KIND_IDS.indexOf(i.type), i.area, i.rooms].join(':')).join(' ')]);
  return { v: 1, table, rows };
}
export function unpackSales({ v, table, rows }) {
  if (v !== 1) throw new Error('Version de données inconnue');
  return rows.map(([id, date, nature, price, k, area, land, rooms, note, addr, com, city, zip, lon, lat, p, it]) => {
    const kind = KIND_IDS[k], parcels = p.split(' ');
    return { id, date, nature: table[nature], price, kind, area, land, rooms, ppm2: BOUNDS[kind] && area > 0 ? price / area : null, note: note < 0 ? null : table[note],
      addr, com: table[com], city: table[city], zip: table[zip], lon, lat, parcel: parcels[0], parcels,
      items: it ? it.split(' ').map((x) => { const [a, b, c] = x.split(':').map(Number); return { type: KIND_IDS[a], area: b, rooms: c }; }) : [] };
  });
}

export const usable = (s) => s.ppm2 !== null && !s.note;

export function quantile(sorted, q) {
  if (!sorted.length) return null;
  const p = (sorted.length - 1) * q, i = Math.floor(p);
  return sorted[i] + ((sorted[i + 1] ?? sorted[i]) - sorted[i]) * (p - i);
}
export const median = (values) => quantile([...values].sort((a, b) => a - b), 0.5);

export function matches(s, f) {
  if (!KINDS[f.type].kinds.includes(s.kind)) return false;
  const year = +s.date.slice(0, 4);
  const inside = (v, lo, hi) => (lo == null || v >= lo) && (hi == null || v <= hi);
  return inside(year, f.from, f.to) && inside(s.price, f.priceMin, f.priceMax)
    && inside(s.area, f.areaMin, f.areaMax) && inside(s.land, f.landMin, f.landMax)
    && inside(s.rooms, f.roomsMin, f.roomsMax);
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
  let lo = quantile(v, 0.01), hi = quantile(v, 0.98);
  if (hi <= lo) return null;
  const raw = (hi - lo) / bins, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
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
  for (const s of sales) { const k = key(s.date); if (!map.has(k)) map.set(k, []); map.get(k).push(s.ppm2); }
  const ks = [...map.keys()], points = [];
  for (let k = Math.min(...ks); k <= Math.max(...ks); k++) {
    const v = map.get(k) || [];
    points.push({ year: Math.floor(k / per), part: (k % per) + 1, n: v.length, med: v.length >= 5 ? median(v) : null });
  }
  return { unit: semester ? 'semestre' : 'trimestre', points };
}

/** Douze derniers mois disponibles contre les douze précédents. */
export function yearOnYear(sales) {
  if (!sales.length) return null;
  const last = sales.reduce((m, s) => (s.date > m ? s.date : m), '');
  const back = (n) => `${+last.slice(0, 4) - n}${last.slice(4)}`;
  const a = sales.filter((s) => s.date > back(1)).map((s) => s.ppm2);
  const b = sales.filter((s) => s.date > back(2) && s.date <= back(1)).map((s) => s.ppm2);
  if (a.length < 10 || b.length < 10) return null;
  return { change: median(a) / median(b) - 1, now: a.length, before: b.length };
}

export function distance(lon1, lat1, lon2, lat2) {
  const r = Math.PI / 180, x = (lon2 - lon1) * r * Math.cos(((lat1 + lat2) / 2) * r), y = (lat2 - lat1) * r;
  return Math.hypot(x, y) * 6371008;
}

export function inPolygon(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function weightedQuantile(list, q) {
  const v = [...list].sort((a, b) => a.v - b.v), total = v.reduce((a, b) => a + b.w, 0);
  let acc = 0;
  for (const x of v) { acc += x.w; if (acc >= total * q) return x.v; }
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
  let near = [], radius = 0;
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
  const top = near.slice(0, 40), list = top.map((p) => ({ v: p.s.ppm2, w: p.w }));
  const [low, mid, high] = [0.12, 0.5, 0.88].map((q) => weightedQuantile(list, q));
  const spread = (high - low) / mid;
  const confidence = top.length >= 20 && radius <= 1000 && spread < 0.5 ? 'bonne' : top.length >= 10 && spread < 0.8 ? 'moyenne' : 'faible';
  return { ok: true, ppm2: mid, low: low * t.area, mid: mid * t.area, high: high * t.area, radius, confidence, comps: top.map((p) => ({ sale: p.s, d: p.d })) };
}

export function toCsv(sales) {
  const cols = [['date', 'date'], ['nature', 'nature'], ['type', 'kind'], ['prix_eur', 'price'], ['surface_m2', 'area'], ['pieces', 'rooms'], ['terrain_m2', 'land'], ['prix_m2', 'ppm2'], ['remarque', 'note'], ['adresse', 'addr'], ['code_postal', 'zip'], ['commune', 'city'], ['code_insee', 'com'], ['parcelle', 'parcel'], ['longitude', 'lon'], ['latitude', 'lat']];
  const q = (v) => { v = v ?? ''; if (typeof v === 'number') v = +v.toFixed(6); v = String(v); return /[";\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
  return '\uFEFF' + [cols.map((c) => c[0]).join(';'), ...sales.map((s) => cols.map((c) => q(s[c[1]])).join(';'))].join('\n');
}
