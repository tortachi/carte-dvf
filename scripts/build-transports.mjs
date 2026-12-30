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
import { DATA, REGIONS, TER } from './regions-transports.mjs';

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
/**
 * Jour ordinaire : le mardi ou jeudi des quatre semaines à venir où circulent le plus de trajets.
 * Si les huit dernières semaines en comptent nettement plus, leur meilleur jour sert : c'est que le fichier
 * s'arrête bientôt ou que des vacances scolaires commencent, souvent en décembre et janvier outre-mer.
 */
export function ordinary(now, calendar, dates, perService) {
  const best = (from, to) => {
    let top = null;
    for (let i = from; i <= to; i++) {
      const d = new Date(now.getTime() + i * 86400000);
      if (![2, 4].includes(d.getUTCDay())) continue;
      const day = ymd(d),
        n = [...active(day, calendar, dates)].reduce((t, s) => t + (perService.get(s) ?? 0), 0);
      if (n && n >= (top?.n ?? 0) + (from > 0 && top ? 1 : 0)) top = { day, n };
    }
    return top;
  };
  const next = best(1, 28),
    last = best(-56, 0); // à égalité, le jour le plus récent
  return last && last.n > 1.25 * (next?.n ?? 0) ? last : next;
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
  const name = (short || long)
      .replaceAll('_', ' ')
      .trim()
      .replace(/^ligne (?=\w+$)/i, '')
      .slice(0, 40),
    rail = type === '2' || (type >= 100 && type < 200),
    kind = KIND[type] ?? (type >= 700 && type < 800 ? 'Bus' : rail ? 'Train' : type >= 200 && type < 300 ? 'Car' : 'Ligne');
  if (rail && /^[A-E]$/.test(name)) return `RER ${name}`;
  // Un code comme « C30 » ou « TER » ne dit rien : la ligne prend le nom de ses gares.
  if (rail && !/^[A-Z]$/.test(name) && places(long)) return `Train ${places(long)}`.replace('Train TER', 'TER');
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
/** Lignes laissées de côté : cars réservés aux élèves, covoiturage, transport à la demande (TAD), avions, taxis, TGV et trains de nuit à réservation. */
export const skipped = ({ route_short_name: short = '', route_long_name: long = '', route_type: type }) =>
  type === '712' ||
  type >= 1100 ||
  /scolaire|\bRPI\b|covoit|\bTGV\b|(^|[\s_])TAD(_|\b)/i.test(`${short} ${long}`) ||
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
  if (!best) throw new Error('aucun jour ordinaire, fichier périmé');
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
/** Mairies des communes de plus de 500 habitants : { département: { code: [lon, lat] } }. Elles sont près des arrêts, plus que le milieu des ventes dans les communes étendues. */
let halls;
const townHalls = () =>
  (halls ??= (async () => {
    const r = await fetch('https://geo.api.gouv.fr/communes?fields=code,population,mairie&type=arrondissement-municipal,commune-actuelle', {
      signal: AbortSignal.timeout(60000),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const by = {};
    for (const { code, population, mairie } of await r.json())
      if (mairie && population > 500)
        (by[code.slice(0, code.startsWith('97') ? 3 : 2)] ??= {})[code] = mairie.coordinates.map((x) => +x.toFixed(3));
    return by;
  })().catch((e) => {
    console.error(`Transports : sans les mairies (${e.message})`);
    return {};
  }));
async function region(id) {
  const { name, deps, files, more = {}, min, source, licence } = REGIONS[id],
    dir = await mkdtemp(join(tmpdir(), 'gtfs-'));
  try {
    const trips = [],
      places = new Map(),
      now = new Date();
    let day = '';
    for (const [i, [label, file]] of Object.entries({ ...files, ...more }).entries()) {
      const zip = join(dir, `${i}.zip`);
      try {
        await download(file.startsWith('https:') ? file : DATA + file, zip, files[label] ? 4 : 2);
        const m = await morning(zip, now, `${i}:`, file === TER ? frame(trips, places) : null);
        day ||= m.day;
        for (const t of m.trips) trips.push(t);
        for (const [k, v] of m.places) places.set(k, v);
      } catch (e) {
        if (files[label]) throw new Error(`${label}, ${e.message}`, { cause: e });
        console.error(`Transports, ${name} : sans ${label} (${e.message})`);
      }
      await rm(zip, { force: true });
    }
    if (trips.length < min) throw new Error(`${name} : seulement ${trips.length} trajets le matin`);
    const body = compact(trips, places),
      halls = await townHalls(),
      mairies = Object.assign({}, ...deps.split(' ').map((d) => halls[d])),
      file = { source, licence, nom: name, jour: `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}`, mairies, ...body },
      out = fileURLToPath(new URL(`../data/transports/${id}.json`, import.meta.url));
    await writeFile(out, JSON.stringify(file));
    console.log(`Transports, ${name} : ${trips.length} trajets le matin du ${file.jour}, ${body.stops.length / 2} arrêts, ${((await stat(out)).size / 1e6).toFixed(1)} Mo`); // prettier-ignore
    return { id, nom: name, jour: file.jour, deps: deps.split(' '), cadre: frame(trips, places) };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
const ONLINE = `${process.env.PREVIOUS_DATA || 'https://tortachi.github.io/carte-dvf/data/'}transports/`,
  KEPT = 45; // jours : au-delà, des horaires repris de la fois d'avant sont signalés
/** Horaires d'avant encore bons à servir sans alerte : une panne d'un mois se répare le plus souvent seule. */
export const fresh = (region, now = Date.now()) => now - Date.parse(region?.jour) < KEPT * 86400000;
/** Lit un fichier d'horaires du site en ligne, quand la copie locale a disparu. */
const online = async (file) => {
  const r = await fetch(ONLINE + file, { signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
};
/** Une région en panne garde ses horaires d'avant. La commande n'échoue, et n'alerte, que s'ils manquent ou vieillissent. */
async function main(only) {
  const out = fileURLToPath(new URL('../data/transports/', import.meta.url)),
    list = `${out}regions.json`,
    before = await readFile(list, 'utf8')
      .then(JSON.parse)
      .catch(() => online('regions.json'))
      .catch(() => []),
    done = new Map(before.filter((r) => REGIONS[r.id]).map((r) => [r.id, r])),
    queue = only ? [only] : Object.keys(REGIONS);
  await mkdir(out, { recursive: true });
  const work = async () => {
    for (let id; (id = queue.shift());)
      await within(LIMIT, () => region(id)).then(
        (r) => done.set(id, r),
        async (e) => {
          const file = `${out}${id}.json`,
            old = done.get(id);
          // La liste peut venir du site en ligne sans que le fichier de la région soit ici.
          const held =
            old &&
            (await stat(file)
              .catch(async () => writeFile(file, JSON.stringify(await online(`${id}.json`))))
              .then(() => true)
              .catch(() => false));
          if (!held) done.delete(id);
          console.error(`Transports, ${REGIONS[id].name} : ${e.message}${held ? `, horaires du ${old.jour} gardés` : ''}`);
          if (!held || !fresh(old)) process.exitCode = 1;
        },
      );
  };
  await Promise.all([work(), work(), work()]);
  await writeFile(list, JSON.stringify(Object.keys(REGIONS).flatMap((id) => done.get(id) ?? [])));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv[2]);
