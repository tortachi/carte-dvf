// Base des diagnostics énergétiques de l'ADEME, pour une copie privée. La première lecture (16 millions de lignes) dure plus
// d'une heure et reprend où elle s'est arrêtée ; les suivantes ne demandent que les diagnostics nouveaux ou corrigés.
// Usage : node scripts/build-dpe.mjs <base à créer ou à compléter> [filtre]
import { access, rename, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { cellOf, info, note, openBase, replaceBase } from './bases.mjs';
import { splitCsv } from './csv.mjs';
import { request, retry, within } from './editions.mjs';

const URL_DPE = 'https://data.ademe.fr/data-fair/api/v1/datasets/dpe03existant/lines';
const FIELDS = [
  'numero_dpe',
  'etiquette_dpe',
  'etiquette_ges',
  'surface_habitable_logement',
  'type_batiment',
  'periode_construction',
  'date_etablissement_dpe',
  'adresse_ban',
  'cout_total_5_usages',
  '_geopoint',
];
const YEAR = 365 * 86400000;
const has = (f) =>
  access(f).then(
    () => true,
    () => false,
  );
const dayOf = (t) => new Date(t).toISOString().slice(0, 10);

/** Enregistre une page de résultats ; un diagnostic corrigé remplace l'ancien, même s'il a changé de place. */
export function store(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS dpe (cell INTEGER, no TEXT, lon REAL, lat REAL, dpe TEXT, ges TEXT, m2 REAL, type TEXT, built TEXT,
    day TEXT, address TEXT, cost REAL, PRIMARY KEY (cell, no)) WITHOUT ROWID; CREATE INDEX IF NOT EXISTS dpe_no ON dpe (no)`);
  const drop = db.prepare('DELETE FROM dpe WHERE no = ?'),
    add = db.prepare('INSERT OR REPLACE INTO dpe VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  return (text) => {
    const [head, ...lines] = text.replace(/^\uFEFF/, '').trimEnd().split(/\r?\n(?=")/); // prettier-ignore
    if (splitCsv(head).join() !== FIELDS.join()) throw new Error('colonnes inattendues');
    let n = 0;
    db.exec('BEGIN');
    try {
      for (const l of lines) {
        const [no, dpe, ges, area, type, built, day, address, cost, place] = splitCsv(l),
          [lat, lon] = (place || '').split(',').map(Number);
        n++;
        if (!no) continue;
        drop.run(no);
        // Sans adresse trouvée, l'ADEME place le logement à l'origine du repère Lambert, au large de l'Afrique.
        if (!place || !Number.isFinite(lat + lon) || (lat < 0 && lon < 0)) continue;
        add.run(cellOf(lon, lat), no, lon, lat, dpe || null, ges || null, +area || null, type || null, built || null, day || null, address || null, +cost || null); // prettier-ignore
      }
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    return n;
  };
}
/** Une seule demande à la fois : le service de l'ADEME est public et partagé. */
async function read(db, filter) {
  const save = store(db);
  let after = info(db, 'suite'),
    n = +(info(db, 'lus') || 0),
    pages = 0;
  for (;;) {
    const q = new URLSearchParams({
      size: 10000,
      format: 'csv',
      select: FIELDS.join(),
      ...(filter && { qs: filter }),
      ...(after && { after }),
    });
    const [text, link] = await retry(
      () =>
        within(180000, async () => {
          const r = await request(`${URL_DPE}?${q}`);
          if (!r.ok) throw new Error(`ADEME : HTTP ${r.status}`);
          return [await r.text(), r.headers.get('link') || ''];
        }),
      6,
      10000,
    );
    n += save(text);
    after = link.match(/[?&]after=([^&>]+)/)?.[1];
    if (after) after = decodeURIComponent(after);
    note(db, 'suite', after || '');
    note(db, 'lus', n);
    if (++pages % 100 === 0) console.log(`diagnostics : ${n} lignes lues`);
    if (!after) return n;
  }
}
/** Dernier jour présent chez l'ADEME, qui publie avec quelques semaines de retard. Partir d'aujourd'hui ferait perdre ces semaines. */
async function newest() {
  const q = new URLSearchParams({ size: 1, sort: '-date_derniere_modification_dpe', select: 'date_derniere_modification_dpe' });
  const r = await retry(() => within(60000, async () => (await request(`${URL_DPE}?${q}`)).json())),
    day = r.results?.[0]?.date_derniere_modification_dpe;
  if (!/^\d{4}-\d\d-\d\d$/.test(day)) throw new Error('ADEME : date de la dernière édition absente');
  return day;
}
/** Met la base à jour, ou la crée. Rend le nombre de lignes lues. */
export async function buildDpe(file, filter = '') {
  const today = dayOf(Date.now()),
    last = await newest(),
    first = `${file}.premiere`;
  let n = 0;
  if (await has(file)) {
    const old = openBase(file, true),
      since = info(old, 'date'),
      full = Date.parse(info(old, 'complete'));
    old.close();
    // Une fois par an, tout est relu : les diagnostics retirés par l'ADEME disparaissent ainsi de la copie.
    if (Date.now() - full < YEAR) {
      const recent = `date_derniere_modification_dpe:[${dayOf(Date.parse(since) - 30 * 86400000)} TO *]`;
      await replaceBase(file, file, async (db) => {
        note(db, 'suite', '');
        note(db, 'lus', 0);
        n = await read(db, filter ? `(${filter}) AND ${recent}` : recent);
        note(db, 'date', last);
      });
      return n;
    }
  }
  if (await has(first)) {
    const db = openBase(first),
      begun = Date.parse(info(db, 'debut'));
    db.close();
    if (!(Date.now() - begun < 20 * 86400000)) await rm(first); // reprise trop ancienne
  }
  const db = openBase(first);
  try {
    if (!info(db, 'debut')) {
      note(db, 'debut', today);
      note(db, 'date', last); // la mise à jour suivante repart de là
    }
    n = await read(db, filter);
    if (!filter && n < 10000000) {
      note(db, 'debut', '1970-01-01'); // à refaire depuis le début
      throw new Error(`diagnostics : ${n} lignes, lecture sans doute tronquée`);
    }
    note(db, 'complete', today);
  } finally {
    db.close();
  }
  await rename(first, file);
  return n;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) throw new Error('Usage : build-dpe.mjs <base> [filtre]');
  console.log(`diagnostics : ${await buildDpe(process.argv[2], process.argv[3])} lignes`);
}
