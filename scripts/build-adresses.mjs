// Base des adresses de France, pour une copie privée : 26 millions de numéros, d'après la Base Adresse Nationale.
// Usage : node scripts/build-adresses.mjs <base> [départements séparés par des virgules]
import { createReadStream } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { createGunzip } from 'node:zlib';
import { cellOf, note, replaceBase } from './bases.mjs';
import { splitCsv } from './csv.mjs';
import { download, within } from './editions.mjs';
import { indexed } from './lire-adresses.mjs';

const BAN = 'https://adresse.data.gouv.fr/data/ban/adresses/latest/csv/adresses-';
const NEED = ['id_fantoir', 'numero', 'rep', 'nom_voie', 'code_postal', 'code_insee', 'nom_commune', 'nom_ancienne_commune', 'lon', 'lat'];
const CITIES = [['75056', 'Paris', /^751/], ['69123', 'Lyon', /^6938/], ['13055', 'Marseille', /^132/]]; // prettier-ignore
const round = (x) => +(+x).toFixed(6);
const middle = (l) => l.sort((a, b) => a - b)[l.length >> 1];

/** Rassemble les lignes d'un département par commune et par rue. */
export async function gather(lines) {
  const communes = new Map();
  let at = null;
  for await (const line of lines) {
    const c = splitCsv(line.replace(/^\uFEFF/, ''), ';');
    if (!at) {
      at = Object.fromEntries(NEED.map((k) => [k, c.indexOf(k)]));
      for (const k of NEED) if (at[k] < 0) throw new Error(`colonne ${k} absente`);
      continue;
    }
    const v = (k) => c[at[k]],
      code = v('code_insee'),
      name = v('nom_voie'),
      lon = round(v('lon')),
      lat = round(v('lat'));
    if (!code || !name || !v('lon') || !Number.isFinite(lon + lat)) continue;
    if (!communes.has(code)) communes.set(code, { code, name: v('nom_commune'), cps: new Map(), streets: new Map(), n: 0 });
    const m = communes.get(code),
      key = `${name}|${v('code_postal')}`;
    if (!m.streets.has(key)) m.streets.set(key, { name, cp: v('code_postal'), old: v('nom_ancienne_commune'), nums: new Map() });
    const no = +v('numero'),
      rep = (v('rep') || '').toLowerCase(),
      s = m.streets.get(key);
    if (s.nums.has(`${no}${rep}`)) continue; // une même adresse a parfois deux positions : la première est la meilleure
    s.nums.set(`${no}${rep}`, [no, rep, lon, lat]);
    m.n++;
    m.cps.set(s.cp, (m.cps.get(s.cp) || 0) + 1);
  }
  return communes;
}
export function prepare(db) {
  db.exec(`CREATE TABLE commune (code TEXT PRIMARY KEY, name TEXT, city TEXT, cp TEXT, context TEXT, lon REAL, lat REAL, n INTEGER);
    CREATE TABLE street (id INTEGER PRIMARY KEY, code TEXT, cp TEXT, name TEXT, lon REAL, lat REAL, nums TEXT);
    CREATE TABLE near (cell INTEGER, street INTEGER, PRIMARY KEY (cell, street)) WITHOUT ROWID;
    CREATE VIRTUAL TABLE words USING fts5(t, content='', detail=none, columnsize=0, prefix='1 2 3')`);
  const town = db.prepare('INSERT INTO commune VALUES (?, ?, ?, ?, ?, ?, ?, ?)'),
    street = db.prepare('INSERT INTO street VALUES (?, ?, ?, ?, ?, ?, ?)'),
    near = db.prepare('INSERT OR IGNORE INTO near VALUES (?, ?)'),
    text = db.prepare('INSERT INTO words (rowid, t) VALUES (?, ?)'),
    cities = new Map();
  let serial = 0;
  /** Enregistre un département. « context » : « 33, Gironde ». */
  const save = (communes, context) => {
    const rows = [];
    for (const m of communes.values()) {
      const big = CITIES.find(([, , re]) => re.test(m.code)),
        cp = [...m.cps].sort((a, b) => b[1] - a[1])[0][0],
        xs = [],
        ys = [];
      const total = big ? 1e6 : m.n; // un arrondissement compte comme la ville entière
      for (const s of m.streets.values()) {
        const nums = [...s.nums.values()].sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : 1)),
          mid = nums[nums.length >> 1];
        for (const x of nums) {
          xs.push(x[2]);
          ys.push(x[3]);
        }
        // Les rues des grandes communes reçoivent les plus petits numéros : la recherche les lit d'abord.
        const id = Math.round((7 - Math.log10(1 + total)) * 10) * 1e8 + ++serial;
        rows.push({ id, m, s, nums, mid, city: big?.[1] ?? m.name });
      }
      const lon = middle(xs),
        lat = middle(ys);
      town.run(m.code, m.name, big?.[1] ?? m.name, cp, context, lon, lat, m.n);
      if (big) {
        const c = cities.get(big[0]) ?? { name: big[1], cp: `${m.code.slice(0, 2)}000`, context, xs: [], ys: [], n: 0 };
        c.xs.push(lon);
        c.ys.push(lat);
        c.n += m.n;
        cities.set(big[0], c);
      }
    }
    rows.sort((a, b) => a.id - b.id);
    for (const { id, m, s, nums, mid, city } of rows) {
      street.run(id, m.code, s.cp, s.name, mid[2], mid[3], JSON.stringify(nums));
      text.run(id, indexed(`${s.name} ${s.cp} ${m.name} ${city === m.name ? '' : city} ${s.old || ''}`).join(' '));
      for (const c of new Set(nums.map((x) => cellOf(x[2], x[3])))) near.run(c, id);
    }
    return rows.reduce((a, r) => a + r.nums.length, 0);
  };
  const finish = () => {
    for (const [code, c] of cities) town.run(code, c.name, c.name, c.cp, c.context, middle(c.xs), middle(c.ys), c.n);
    db.exec("CREATE INDEX street_code ON street (code); INSERT INTO words(words) VALUES ('optimize')");
  };
  return { save, finish };
}
export async function buildAddresses(file, only) {
  const { features } = JSON.parse(await readFile(new URL('../data/departements.json', import.meta.url), 'utf8')),
    names = new Map(features.map((f) => [f.properties.code_insee, f.properties.nom_officiel]).sort()),
    dir = await mkdtemp(join(tmpdir(), 'adresses-'));
  const deps = only || [...names.keys()];
  let n = 0;
  try {
    await replaceBase(file, null, async (db) => {
      const { save, finish } = prepare(db);
      for (const d of deps) {
        const gz = join(dir, 'adresses.csv.gz');
        await within(600000, () => download(`${BAN}${d}.csv.gz`, gz));
        const input = createReadStream(gz).pipe(createGunzip());
        const communes = await gather(createInterface({ input, crlfDelay: Infinity }));
        db.exec('BEGIN');
        n += save(communes, `${d}, ${names.get(d)}`);
        db.exec('COMMIT');
      }
      if (!only && n < 20000000) throw new Error(`adresses : ${n} seulement, lecture sans doute tronquée`);
      finish();
      note(db, 'date', new Date().toISOString().slice(0, 10));
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  return n;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) throw new Error('Usage : build-adresses.mjs <base> [départements]');
  console.log(`adresses : ${await buildAddresses(process.argv[2], process.argv[3]?.split(','))} numéros`);
}
