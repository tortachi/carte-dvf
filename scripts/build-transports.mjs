// Écrit data/transports/<région>.json : les horaires du matin d'un jour ordinaire, pour « Vivre près du travail ».
// Usage : node scripts/build-transports.mjs [région]   (demande la commande « unzip »)
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { splitCsv } from './csv.mjs';
import { kept, LIMIT, within } from './editions.mjs';

/** La licence demande que la source et son texte accompagnent le fichier. */
const LICENCE = 'https://data.grandlyon.com/portail/fr/assets/licences/Licence_mobilit%C3%A9s_V_02_2021.pdf';
/** Régions couvertes : leurs fichiers d'horaires (GTFS). « min » : trajets du matin sous lesquels le fichier est refusé. */
export const REGIONS = {
  idf: {
    name: 'Île-de-France',
    files: ['https://eu.ftp.opendatasoft.com/stif/GTFS/IDFM-gtfs.zip'],
    min: 15000,
    source: 'https://transport.data.gouv.fr/datasets/reseau-urbain-et-interurbain-dile-de-france-mobilites',
    licence: LICENCE,
  },
};
const FROM = 415, // 6 h 55 : 1 h 30 avant la première arrivée voulue, et un peu de marge
  TO = 540; // 9 h

/** Minute de la journée ; une heure absente ou illisible rend null. */
export const clock = (s) => {
  const m = /^\s*(\d{1,2}):(\d\d)/.exec(s ?? '');
  return m ? +m[1] * 60 + +m[2] : null;
};
const ymd = (d) => d.toISOString().slice(0, 10).replaceAll('-', '');
/** Services actifs un jour « AAAAMMJJ ». */
export function active(day, calendar, dates) {
  const on = new Set(),
    names = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'],
    w = names[new Date(`${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}T12:00:00Z`).getUTCDay()];
  for (const c of calendar) if (c[w] === '1' && c.start_date <= day && c.end_date >= day) on.add(c.service_id);
  for (const d of dates) if (d.date === day) d.exception_type === '1' ? on.add(d.service_id) : on.delete(d.service_id);
  return on;
}
/** Jour ordinaire : le mardi ou jeudi des quatre semaines à venir où circulent le plus de trajets. Vacances et fêtes s'écartent d'elles-mêmes. */
export function ordinary(now, calendar, dates, perService) {
  let best = null;
  for (let i = 1; i <= 28; i++) {
    const d = new Date(now.getTime() + i * 86400000);
    if (![2, 4].includes(d.getUTCDay())) continue;
    const day = ymd(d),
      n = [...active(day, calendar, dates)].reduce((t, s) => t + (perService.get(s) ?? 0), 0);
    if (n > (best?.n ?? 0)) best = { day, n };
  }
  return best;
}
const KIND = { 0: 'Tram', 1: 'Métro', 2: 'Train', 3: 'Bus', 4: 'Bateau', 6: 'Téléphérique', 7: 'Funiculaire', 11: 'Trolleybus' };
/** Nom d'une ligne tel qu'on le dit : « Métro 4 », « RER B », « Bus 118 ». */
export function lineName({ route_short_name: short = '', route_long_name: long = '', route_type: type }) {
  const name = (short || long).trim().slice(0, 40),
    kind = KIND[type] ?? (type >= 700 && type < 800 ? 'Bus' : type >= 100 && type < 200 ? 'Train' : 'Ligne');
  if (type === '2' && /^[A-E]$/.test(name)) return `RER ${name}`;
  if (type === '0' && /^T\d/.test(name)) return `Tram ${name}`;
  return new RegExp(`^(${kind}|TER|TGV|RER|Navette)`, 'i').test(name) ? name : `${kind} ${name}`.trim();
}
/** Écarts entre valeurs successives : des nombres plus courts à écrire. */
export const gaps = (l) => l.map((x, i) => (i ? x - l[i - 1] : x));

/**
 * Trajets lus → fichier. « trips » : [{ line, stops: [clé…], times: [minute…] }] ; « places » : clé → [lat, lon].
 * Les trajets qui suivent les mêmes arrêts au même rythme ne sont écrits qu'une fois, avec leurs heures de départ.
 */
export function compact(trips, places) {
  const groups = new Map(),
    used = new Set();
  for (const t of trips) {
    t.stops.forEach((s) => used.add(s));
    const k = `${t.line}|${t.stops.join()}|${t.times.map((x) => x - t.times[0]).join()}`;
    if (!groups.has(k)) groups.set(k, { ...t, starts: new Set() });
    groups.get(k).starts.add(t.times[0]);
  }
  // Arrêts rangés du sud au nord par bandes, pour de petits écarts.
  const stops = [...used].map((k) => [k, ...places.get(k).map((x) => Math.round(x * 1e4))]).sort((a, b) => a[1] - b[1] || a[2] - b[2]),
    rank = new Map(stops.map(([k], i) => [k, i])),
    names = [...new Set([...groups.values()].map((g) => g.line))].sort(),
    line = new Map(names.map((n, i) => [n, i])),
    flat = [];
  stops.forEach(([, a, b], i) => flat.push(a - (i ? stops[i - 1][1] : 0), b - (i ? stops[i - 1][2] : 0)));
  return {
    lines: names,
    stops: flat,
    trips: [...groups.values()].map((g) => [
      line.get(g.line),
      gaps(g.stops.map((s) => rank.get(s))),
      gaps(g.times.map((x) => x - g.times[0])),
      gaps([...g.starts].sort((a, b) => a - b)),
    ]),
  };
}

/** Lignes d'un fichier de l'archive, en objets limités aux colonnes voulues ; un fichier facultatif absent ne rend rien. */
export async function* rows(zip, name, cols) {
  const child = spawn('unzip', ['-p', zip, name], { stdio: ['ignore', 'pipe', 'ignore'] }),
    end = new Promise((ok) => child.on('close', ok));
  let at = null;
  for await (const line of createInterface({ input: child.stdout, crlfDelay: Infinity })) {
    const l = splitCsv(at ? line : line.replace(/^\uFEFF/, ''));
    if (!at) {
      const head = l.map((x) => x.trim());
      at = cols.map((c) => head.indexOf(c));
    } else if (l.length > 1) yield Object.fromEntries(cols.map((c, i) => [c, at[i] < 0 ? '' : l[at[i]]]));
  }
  const code = await end;
  if (code && at) throw new Error(`unzip ${name} : ${code}`);
}
const all = async (it, each) => {
  for await (const r of it) each(r);
};
const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
/** Trajets du matin d'une archive : { day, trips, places }. */
export async function morning(zip, now, prefix = '') {
  const calendar = [],
    dates = [],
    perService = new Map(),
    raw = [],
    lines = new Map(),
    places = new Map(),
    parent = new Map();
  await Promise.all([
    all(rows(zip, 'calendar.txt', ['service_id', 'start_date', 'end_date', ...DAYS]), (r) => calendar.push(r)),
    all(rows(zip, 'calendar_dates.txt', ['service_id', 'date', 'exception_type']), (r) => dates.push(r)),
    all(rows(zip, 'routes.txt', ['route_id', 'route_short_name', 'route_long_name', 'route_type']), (r) =>
      lines.set(r.route_id, lineName(r)),
    ),
    all(rows(zip, 'stops.txt', ['stop_id', 'stop_lat', 'stop_lon', 'parent_station']), (r) => {
      places.set(prefix + r.stop_id, [+r.stop_lat, +r.stop_lon]);
      if (r.parent_station) parent.set(r.stop_id, r.parent_station);
    }),
    all(rows(zip, 'trips.txt', ['trip_id', 'route_id', 'service_id']), (r) => {
      raw.push(r);
      perService.set(r.service_id, (perService.get(r.service_id) ?? 0) + 1);
    }),
  ]);
  const best = ordinary(now, calendar, dates, perService);
  if (!best) throw new Error('aucun jour ordinaire dans les quatre semaines à venir');
  const on = active(best.day, calendar, dates),
    kept = new Map(raw.filter((t) => on.has(t.service_id)).map((t) => [t.trip_id, { line: lines.get(t.route_id), at: [], more: [] }]));
  await all(rows(zip, 'frequencies.txt', ['trip_id', 'start_time', 'end_time', 'headway_secs']), (r) => kept.get(r.trip_id)?.more.push(r));
  await all(rows(zip, 'stop_times.txt', ['trip_id', 'arrival_time', 'departure_time', 'stop_id', 'stop_sequence']), (r) => {
    const t = kept.get(r.trip_id),
      m = t && clock(r.departure_time || r.arrival_time);
    if (!t || m === null || (!t.more.length && (m < FROM || m > TO))) return;
    const s = parent.get(r.stop_id) ?? r.stop_id;
    if (places.has(prefix + s)) t.at.push([+r.stop_sequence, m, prefix + s]);
  });
  const trips = [];
  for (const { line, at, more } of kept.values()) {
    at.sort((a, b) => a[0] - b[0]);
    const l = at.filter(([, , s], i) => !i || s !== at[i - 1][2]);
    const add = (shift) => {
      const w = l.filter(([, m]) => m + shift >= FROM && m + shift <= TO);
      if (w.length > 1) trips.push({ line, stops: w.map((x) => x[2]), times: w.map((x) => x[1] + shift) });
    };
    if (!l.length) continue;
    if (!more.length) add(0);
    for (const f of more)
      for (let s = clock(f.start_time); s < clock(f.end_time) && s <= TO; s += Math.max(1, Math.round(+f.headway_secs / 60))) add(s - l[0][1]); // prettier-ignore
  }
  return { day: best.day, trips, places };
}

async function region(id) {
  const { name, files, min, source, licence } = REGIONS[id],
    dir = await mkdtemp(join(tmpdir(), 'gtfs-'));
  try {
    const trips = [],
      places = new Map(),
      now = new Date();
    let day = '';
    for (const [i, url] of files.entries()) {
      const m = await morning(await kept(url, join(dir, `${i}.zip`)), now, files.length > 1 ? `${i}:` : '');
      day ||= m.day;
      for (const t of m.trips) trips.push(t);
      for (const [k, v] of m.places) places.set(k, v);
    }
    if (trips.length < min) throw new Error(`${name} : seulement ${trips.length} trajets le matin`);
    const body = compact(trips, places),
      file = { source, licence, nom: name, jour: `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}`, ...body },
      out = fileURLToPath(new URL(`../data/transports/${id}.json`, import.meta.url));
    await writeFile(out, JSON.stringify(file));
    const at = [...new Set(trips.flatMap((t) => t.stops))].map((k) => places.get(k)),
      side = (j, f) => +f(...[at.reduce((a, p) => f(a, p[j]), at[0][j])]).toFixed(3);
    console.log(`Transports, ${name} : ${trips.length} trajets le matin du ${file.jour}, ${body.stops.length / 2} arrêts, ${((await stat(out)).size / 1e6).toFixed(1)} Mo`); // prettier-ignore
    return { id, nom: name, jour: file.jour, cadre: [side(1, Math.min), side(0, Math.min), side(1, Math.max), side(0, Math.max)] };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
async function main(only) {
  await mkdir(fileURLToPath(new URL('../data/transports/', import.meta.url)), { recursive: true });
  const done = [];
  for (const id of only ? [only] : Object.keys(REGIONS)) done.push(await within(LIMIT, () => region(id)));
  await writeFile(fileURLToPath(new URL('../data/transports/regions.json', import.meta.url)), JSON.stringify(done));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv[2]);
