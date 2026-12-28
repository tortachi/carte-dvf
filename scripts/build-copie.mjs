// Copie locale de services que le site public interroge en direct. Réservée aux installations privées (scripts/serveur.sh) :
// elle est trop lourde pour GitHub Pages. Usage : node scripts/build-copie.mjs argile|ecoles|permis
import { createWriteStream } from 'node:fs';
import { mkdir, mkdtemp, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { finished } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { CLAY } from '../js/argile.js';
import { columns, communeOf, DIDO, editions, LISTS, sectionOf } from '../js/sitadel.js';
import { splitCsv } from './csv.mjs';
import { add, download, LIMIT, request, rows, within } from './editions.mjs';

const OUT = fileURLToPath(new URL('../data/copie/', import.meta.url));
const cells = (l) => splitCsv(l, ';');
const enough = (what, n, least) => {
  if (n < least) throw new Error(`${what} : ${n} lignes, fichier sans doute tronqué`);
};

/* ---------- Écoles ---------- */
const EDU = 'https://data.education.gouv.fr/api/explore/v2.1/catalog/datasets/';
const EXPORTS = {
  annuaire: [
    'fr-en-annuaire-education',
    'identifiant_de_l_etablissement as uai,nom_etablissement as nom,type_etablissement as type,statut_public_prive as statut,position',
    'etat="OUVERT" and type_etablissement in ("Ecole","Collège","Lycée")',
  ],
  secteurs: [
    'fr-en-carte-scolaire-colleges-publics',
    'code_insee,type_et_libelle,n_de_voie_debut,n_de_voie_fin,parite,code_rne,secteur_unique',
  ],
  ipsEcoles: ['fr-en-ips-ecoles-ap2022', 'uai,ips,rentree_scolaire'],
  ipsColleges: ['fr-en-ips-colleges-ap2023', 'uai,ips,rentree_scolaire'],
  brevet: [
    'fr-en-indicateurs-valeur-ajoutee-colleges',
    'uai,session as an,nb_candidats_g as n,taux_de_reussite_g as taux,va_du_taux_de_reussite_g as va',
  ],
  bac: ['fr-en-indicateurs-de-resultat-des-lycees-gt_v2', 'uai,annee as an,presents_total as n,taux_reu_total as taux,va_reu_total as va'],
};
const number = (s) => (s === '' || !Number.isFinite(+s) ? null : +s);
/** Ligne la plus récente de chaque établissement. */
export function latest(list, year) {
  const out = new Map();
  for (const r of list) if (!out.has(r.uai) || r[year] > out.get(r.uai)[year]) out.set(r.uai, r);
  return out;
}
/** Range les écoles par carreaux de 0,2° et les secteurs par département. */
export function schools({ annuaire, secteurs, ipsEcoles, ipsColleges, brevet, bac }) {
  const ips = latest(
      [...ipsEcoles, ...ipsColleges].filter((r) => +r.ips > 0),
      'rentree_scolaire',
    ),
    valid = (l) => latest(l.filter((r) => r.taux !== '' && +r.n >= 10), 'an'), // prettier-ignore
    marks = { Collège: ['brevet', valid(brevet)], Lycée: ['bac', valid(bac)] };
  const tiles = new Map(),
    colleges = new Map(),
    zones = {};
  for (const r of annuaire) {
    const [lat, lon] = r.position.split(',').map(Number);
    if (!r.position || !Number.isFinite(lat + lon)) continue;
    const [exam, results] = marks[r.type] || [],
      x = results?.get(r.uai);
    const row = [
      r.uai,
      r.nom,
      r.type,
      r.statut,
      +lon.toFixed(5),
      +lat.toFixed(5),
      ips.has(r.uai) ? Math.round(+ips.get(r.uai).ips) : null,
      x ? [exam, x.an.slice(0, 4), +x.taux, number(x.va)] : null,
    ];
    add(tiles, `${Math.floor(lon * 5)}_${Math.floor(lat * 5)}`, row);
    if (r.type === 'Collège') colleges.set(r.uai, row);
  }
  for (const r of secteurs) {
    if (!r.code_insee || !r.code_rne) continue;
    const f = (zones[r.code_insee.slice(0, r.code_insee.startsWith('97') ? 3 : 2)] ??= { colleges: {}, communes: {} });
    if (colleges.has(r.code_rne)) f.colleges[r.code_rne] = colleges.get(r.code_rne);
    (f.communes[r.code_insee] ??= []).push([
      r.type_et_libelle,
      number(r.n_de_voie_debut),
      number(r.n_de_voie_fin),
      r.parite,
      r.code_rne,
      r.secteur_unique,
    ]);
  }
  return { tiles, zones };
}
async function ecoles(dir, out) {
  const data = {};
  await Promise.all(
    Object.entries(EXPORTS).map(async ([k, [set, select, where]]) => {
      const file = join(dir, `${k}.csv`);
      await download(`${EDU}${set}/exports/csv?${new URLSearchParams({ select, delimiter: ';', ...(where && { where }) })}`, file);
      const names = select.split(',').map((s) => s.split(' as ').pop());
      await rows(file, cells, names, (r) => (data[k] ??= []).push(r));
    }),
  );
  enough('annuaire', data.annuaire?.length ?? 0, 50000);
  enough('secteurs', data.secteurs?.length ?? 0, 300000);
  for (const k of ['ipsEcoles', 'ipsColleges', 'brevet', 'bac']) enough(k, data[k]?.length ?? 0, 5000);
  const { tiles, zones } = schools(data);
  for (const [k, l] of tiles) await writeFile(join(out, `${k}.json`), JSON.stringify(l));
  for (const [k, f] of Object.entries(zones)) await writeFile(join(out, `secteur-${k}.json`), JSON.stringify(f));
  return new Date().toISOString().slice(0, 10);
}

/* ---------- Permis de construire ---------- */
/** Une ligne du registre : [commune, section, valeurs dans l'ordre des colonnes demandées]. */
export function permit(r, kind) {
  const cols = columns(LISTS[kind]),
    numbers = new Set([`ETAT_${LISTS[kind].key}`, ...LISTS[kind].more]);
  return [
    communeOf(r.COMM, r[`NUM_${LISTS[kind].key}`], r.ADR_CODPOST_TER),
    sectionOf(r.SEC_CADASTRE1),
    [kind, ...cols.map((c) => (r[c] === '' ? null : numbers.has(c) ? +r[c] : r[c]))],
  ];
}
async function permis(dir, out) {
  let edition = null;
  for (const e of editions()) {
    const r = await request(
      `${DIDO}/${LISTS.terrain.rid}/json?${new URLSearchParams({ millesime: e, columns: 'NUM_PA', COMM: 'eq:33063' })}`,
    );
    await r.body?.cancel();
    if (r.ok) { edition = e; break; } // prettier-ignore
  }
  if (!edition) throw new Error('aucune édition parue');
  const LEAST = { logement: 1500000, local: 600000, terrain: 80000, demolition: 150000 };
  // Trois millions de lignes : elles passent par un fichier par département, sans jamais tenir toutes en mémoire.
  const parts = new Map();
  for (const [kind, list] of Object.entries(LISTS)) {
    const file = join(dir, `${kind}.csv`),
      cols = ['COMM', 'ADR_CODPOST_TER', ...columns(list)];
    const q = { millesime: edition, columns: cols, withColumnName: true, withColumnDescription: false, withColumnUnit: false };
    await download(`${DIDO}/${list.rid}/csv?${new URLSearchParams(q)}`, file);
    let n = 0;
    await rows(file, cells, cols, (r) => {
      n++;
      const [com, section, v] = permit(r, kind);
      if (!/^\w{5}$/.test(com) || !section) return;
      const d = com.slice(0, 2);
      if (!parts.has(d)) parts.set(d, { file: createWriteStream(join(dir, `${d}.txt`)), text: [] });
      const p = parts.get(d);
      p.text.push(JSON.stringify([com, section, v]));
      if (p.text.length === 2000) { p.file.write(`${p.text.join('\n')}\n`); p.text = []; } // prettier-ignore
    });
    enough(kind, n, LEAST[kind]);
    console.log(`permis, ${kind} : ${n} lignes`);
    await rm(file);
  }
  for (const [d, p] of parts) {
    p.file.end(`${p.text.join('\n')}\n`);
    await finished(p.file);
    const communes = new Map();
    for (const l of (await readFile(join(dir, `${d}.txt`), 'utf8')).split('\n')) {
      if (!l) continue;
      const [com, section, v] = JSON.parse(l);
      if (!communes.has(com)) communes.set(com, {});
      (communes.get(com)[section] ??= []).push(v);
    }
    for (const [com, f] of communes) await writeFile(join(out, `${com}.json`), JSON.stringify(f));
  }
  return edition;
}

/* ---------- Sols argileux ---------- */
async function argile(dir, out) {
  const file = join(out, 'carte.pmtiles');
  await download(CLAY, file);
  const f = await open(file),
    { buffer } = await f.read(Buffer.alloc(8), 0, 8, 0);
  await f.close();
  if (buffer.toString('latin1', 0, 7) !== 'PMTiles' || buffer[7] !== 3 || (await stat(file)).size < 5e7)
    throw new Error('fichier illisible');
  return CLAY.match(/\/(\d{4})(\d\d)(\d\d)-/)
    .slice(1)
    .join('-');
}

const SOURCES = { argile, ecoles, permis };
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const k = process.argv[2];
  if (!SOURCES[k]) throw new Error(`Usage : build-copie.mjs ${Object.keys(SOURCES).join('|')}`);
  await mkdir(OUT, { recursive: true });
  const dir = await mkdtemp(join(tmpdir(), 'copie-')),
    fresh = `${OUT}${k}.partiel`;
  try {
    await rm(fresh, { recursive: true, force: true });
    await mkdir(fresh);
    const date = await within(LIMIT, () => SOURCES[k](dir, fresh));
    // La copie précédente ne cède sa place qu'à une copie complète.
    await rm(`${OUT}${k}.txt`, { force: true });
    await rm(`${OUT}${k}`, { recursive: true, force: true });
    await rename(fresh, `${OUT}${k}`);
    await writeFile(`${OUT}${k}.txt`, date);
    console.log(`copie de « ${k} » prête : ${date}`);
  } finally {
    await rm(dir, { recursive: true, force: true });
    await rm(fresh, { recursive: true, force: true });
  }
}
