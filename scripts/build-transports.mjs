// Écrit data/transports/<région>.json : les horaires du matin d'un jour ordinaire, pour « Vivre près du travail ».
// Usage : node scripts/build-transports.mjs [région]   (demande la commande « unzip »)
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { splitCsv } from './csv.mjs';
import { download, LIMIT, within } from './editions.mjs';

/** La licence demande que la source et son texte accompagnent le fichier. */
const LICENCE = 'https://data.grandlyon.com/portail/fr/assets/licences/Licence_mobilit%C3%A9s_V_02_2021.pdf';
const ODBL = 'https://opendatacommons.org/licenses/odbl/1-0/',
  OUVERTE = 'https://www.etalab.gouv.fr/licence-ouverte-open-licence/',
  DATA = 'https://www.data.gouv.fr/api/1/datasets/r/',
  /** TER de toute la France, pour les régions dont le fichier n'a que les bus et les cars. */
  TER = `${DATA}9ae758ec-cd7a-40cd-a890-bb3963224942`;
/**
 * Régions couvertes, avec leurs départements et leurs fichiers d'horaires (GTFS).
 * « min » : trajets du matin sous lesquels la récolte est refusée.
 */
export const REGIONS = {
  idf: {
    name: 'Île-de-France',
    deps: '75 77 78 91 92 93 94 95',
    files: ['https://eu.ftp.opendatasoft.com/stif/GTFS/IDFM-gtfs.zip'],
    min: 15000,
    source: 'https://transport.data.gouv.fr/datasets/reseau-urbain-et-interurbain-dile-de-france-mobilites',
    licence: LICENCE,
  },
  ara: {
    name: 'Auvergne-Rhône-Alpes',
    deps: '01 03 07 15 26 38 42 43 63 73 74',
    files: [
      `${DATA}231acea2-40cf-4c06-b2eb-646274e0b853`, // Grenoble, Saint-Étienne, Clermont-Ferrand, Valence et Annecy, absents du fichier régional.
      `${DATA}b6ec7ba4-09bc-46df-b9a1-79a2c2668cf2`,
      `${DATA}fc66b270-658c-4678-9794-229a1a8a4938`,
      `${DATA}4e237a58-cd14-4746-b729-1337a40a8a7b`,
      `${DATA}46bf6b5c-68c1-4198-a982-caeee88540a3`,
      `${DATA}8b12f6db-9aa7-43dc-a179-013998a1c4c0`,
      TER,
    ],
    min: 4500,
    source: 'https://transport.data.gouv.fr/datasets/agregat-oura',
    licence: ODBL,
    // Le Grand Lyon ne donne les horaires de ses métros, trams et bus qu'aux titulaires d'un compte.
    sans: 'le Rhône',
  },
  bre: {
    name: 'Bretagne',
    deps: '22 29 35 56',
    files: [`${DATA}8c7b32d0-6481-4bb8-b903-c50a04c72fec`],
    min: 2500,
    source: 'https://transport.data.gouv.fr/datasets/base-de-donnees-multimodale-transports-publics-en-bretagne-korrigo-gtfs',
    licence: ODBL,
  },
  cvl: {
    name: 'Centre-Val de Loire',
    deps: '18 28 36 37 41 45',
    files: [`${DATA}a193c142-366b-4a7b-8afb-c0bdf23ca7ea`, TER],
    min: 1500,
    source:
      'https://transport.data.gouv.fr/datasets/arrets-itineraires-et-horaires-theoriques-des-reseaux-de-transport-des-membres-de-jvmalin',
    licence: ODBL,
  },
  ges: {
    name: 'Grand Est',
    deps: '08 10 51 52 54 55 57 67 68 88',
    files: [`${DATA}2ed920bd-1d43-4ede-a17e-1eee775444f4`],
    min: 5000,
    // Les prix de vente n'y sont pas publiés : aucune commune à proposer.
    sans: 'l’Alsace et la Moselle',
    source: 'https://transport.data.gouv.fr/datasets/agregat-des-reseaux-urbains-et-interurbains-en-region-grand-est',
    licence: OUVERTE,
  },
  nor: {
    name: 'Normandie',
    deps: '14 27 50 61 76',
    files: [`${DATA}3873ccc7-44d9-40f3-a133-920944af0c29`],
    min: 1800,
    source: 'https://transport.data.gouv.fr/datasets/base-de-donnees-multimodale-des-reseaux-de-transport-public-normands',
    licence: OUVERTE,
  },
  naq: {
    name: 'Nouvelle-Aquitaine',
    deps: '16 17 19 23 24 33 40 47 64 79 86 87',
    files: [`${DATA}e09ee736-ae5e-48c8-ac13-3839e3f2f74a`, TER],
    min: 4000,
    source: 'https://transport.data.gouv.fr/datasets/arrets-horaires-et-parcours-theoriques-des-reseaux-nva-mobilite-agreges-1',
    licence: ODBL,
  },
  pdl: {
    name: 'Pays de la Loire',
    deps: '44 49 53 72 85',
    files: [`${DATA}c0bd9ff1-97f9-43f8-aca4-8e80d7728324`],
    min: 2200,
    source:
      'https://transport.data.gouv.fr/datasets/arrets-horaires-et-circuits-des-lignes-de-transports-en-commun-en-pays-de-la-loire-gtfs-destineo-reseaux-aom-aleop-1',
    licence: ODBL,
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
/** Trajet d'une ligne de train : « PARIS <> ARGENTAN <> GRANVILLE (TER) » → « Paris - Argentan - Granville ». */
const places = (long) => {
  const l = long.replace(/\([^)]*\)|\bvia .*|\bTGV\b|^\d+\+?\. */gi, '').split(/\s*<>\s*|\s+[-–]\s+/).map((x) => x.trim()).filter(Boolean), // prettier-ignore
    all = l.join(' - '),
    name = all.length > 40 && l.length > 2 ? `${l[0]} - ${l.at(-1)}` : all;
  return name === name.toUpperCase() ? name.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (x) => x.toUpperCase()) : name;
};
/** Nom d'une ligne tel qu'on le dit : « Métro 4 », « RER B », « Bus 118 », « Train Reims - Dijon ». */
export function lineName({ route_short_name: short = '', route_long_name: long = '', route_type: type }) {
  const name = (short || long).trim().slice(0, 40),
    kind =
      KIND[type] ?? (type >= 700 && type < 800 ? 'Bus' : type >= 100 && type < 200 ? 'Train' : type >= 200 && type < 300 ? 'Car' : 'Ligne');
  if (type === '2' && /^[A-E]$/.test(name)) return `RER ${name}`;
  // Un code comme « C30 » ou « TER » ne dit rien : la ligne prend le nom de ses gares.
  if (type === '2' && !/^[A-Z]$/.test(name) && places(long)) return `Train ${places(long)}`.replace('Train TER', 'TER');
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
/** Lignes laissées de côté : cars réservés aux élèves, covoiturage, avions, taxis, TGV et trains de nuit à réservation. */
export const skipped = ({ route_short_name: short = '', route_long_name: long = '', route_type: type }) =>
  type === '712' ||
  type >= 1100 ||
  /scolaire|\bRPI\b|covoit|\bTGV\b/i.test(`${short} ${long}`) ||
  (type === '2' && /^\d{3}[A-Z]$/.test(short));
/**
 * Trajets du matin d'une archive : { day, trips, places }.
 * Avec « box » [ouest, sud, est, nord], les arrêts au-delà sont laissés de côté.
 */
export async function morning(zip, now, prefix = '', box = null) {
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
      lines.set(r.route_id, skipped(r) ? null : lineName(r)),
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
    kept = new Map(
      raw
        .filter((t) => on.has(t.service_id) && lines.get(t.route_id))
        .map((t) => [t.trip_id, { line: lines.get(t.route_id), at: [], more: [] }]),
    );
  await all(rows(zip, 'frequencies.txt', ['trip_id', 'start_time', 'end_time', 'headway_secs']), (r) => kept.get(r.trip_id)?.more.push(r));
  await all(rows(zip, 'stop_times.txt', ['trip_id', 'arrival_time', 'departure_time', 'stop_id', 'stop_sequence', 'pickup_type']), (r) => {
    const t = kept.get(r.trip_id),
      m = t && clock(r.departure_time || r.arrival_time);
    // Un passage à réserver par téléphone n'est pas un trajet de tous les jours.
    if (t && r.pickup_type === '2') return void kept.delete(r.trip_id);
    if (!t || m === null || (!t.more.length && (m < FROM || m > TO))) return;
    const s = parent.get(r.stop_id) ?? r.stop_id;
    const p = places.get(prefix + s);
    if (p && (!box || (p[1] >= box[0] && p[1] <= box[2] && p[0] >= box[1] && p[0] <= box[3]))) t.at.push([+r.stop_sequence, m, prefix + s]);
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

/** Cadre [ouest, sud, est, nord] des arrêts desservis. */
const frame = (trips, places) => {
  const at = [...new Set(trips.flatMap((t) => t.stops))].map((k) => places.get(k)),
    side = (j, f) => +at.reduce((a, p) => f(a, p[j]), at[0][j]).toFixed(3);
  return [side(1, Math.min), side(0, Math.min), side(1, Math.max), side(0, Math.max)];
};
async function region(id) {
  const { name, deps, files, min, source, licence, sans } = REGIONS[id],
    dir = await mkdtemp(join(tmpdir(), 'gtfs-'));
  try {
    const trips = [],
      places = new Map(),
      now = new Date();
    let day = '';
    for (const [i, url] of files.entries()) {
      const zip = join(dir, `${i}.zip`);
      await download(url, zip);
      const m = await morning(zip, now, files.length > 1 ? `${i}:` : '', url === TER ? frame(trips, places) : null);
      day ||= m.day;
      for (const t of m.trips) trips.push(t);
      for (const [k, v] of m.places) places.set(k, v);
    }
    if (trips.length < min) throw new Error(`${name} : seulement ${trips.length} trajets le matin`);
    const body = compact(trips, places),
      file = { source, licence, nom: name, jour: `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}`, ...body },
      out = fileURLToPath(new URL(`../data/transports/${id}.json`, import.meta.url));
    await writeFile(out, JSON.stringify(file));
    console.log(`Transports, ${name} : ${trips.length} trajets le matin du ${file.jour}, ${body.stops.length / 2} arrêts, ${((await stat(out)).size / 1e6).toFixed(1)} Mo`); // prettier-ignore
    return { id, nom: name, ...(sans && { sans }), jour: file.jour, deps: deps.split(' '), cadre: frame(trips, places) };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
/** Une région en panne garde ses horaires d'avant ; la commande échoue quand même, pour que la récolte soit retentée. */
async function main(only) {
  const out = fileURLToPath(new URL('../data/transports/', import.meta.url)),
    list = `${out}regions.json`,
    before = await readFile(list, 'utf8').then(JSON.parse, () => []),
    done = new Map(before.filter((r) => REGIONS[r.id]).map((r) => [r.id, r])),
    queue = only ? [only] : Object.keys(REGIONS);
  await mkdir(out, { recursive: true });
  const work = async () => {
    for (let id; (id = queue.shift());)
      await within(LIMIT, () => region(id)).then(
        (r) => done.set(id, r),
        (e) => {
          console.error(`Transports, ${REGIONS[id].name} : ${e.message}${done.has(id) ? ', horaires précédents gardés' : ''}`);
          process.exitCode = 1;
        },
      );
  };
  await Promise.all([work(), work(), work()]);
  await writeFile(list, JSON.stringify(Object.keys(REGIONS).flatMap((id) => done.get(id) ?? [])));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv[2]);
