// Indicateurs par commune sur le cadre de vie : sécurité, air, mer, montagne et écoles. Appelés par scripts/build-communes.mjs.
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';
import { distance } from '../js/base.js';
import { page, resources } from './editions.mjs';

const fields = (line) =>
  line
    .replace(/\r$/, '')
    .split(';')
    .map((c) => c.replace(/^"|"$/g, ''));
const lines = (stream) => createInterface({ input: stream, crlfDelay: Infinity });
/** Faits enregistrés, par nom officiel. Taux pour 1 000 logements (cambriolages) ou 1 000 habitants. */
const FACTS = {
  'Cambriolages de logement': 'camb',
  'Vols sans violence contre des personnes': 'vols',
  'Violences physiques hors cadre familial': 'viol',
  'Destructions et dégradations volontaires': 'degr',
  'Vols dans les véhicules': 'vehi',
};
/** Dernière année de chaque fait. « ndiff » : effectif trop faible pour être diffusé, on ne publie donc rien. */
export async function crimes(rows) {
  let head = null,
    year = 0,
    out;
  const reset = () => (out = Object.fromEntries(Object.values(FACTS).map((k) => [k, {}])));
  reset();
  for await (const line of rows) {
    const c = fields(line);
    if (!head) {
      if (!c[0].startsWith('CODGEO')) throw new Error('format inattendu');
      head = Object.fromEntries(c.map((k, i) => [k, i]));
      continue;
    }
    const key = FACTS[c[head.indicateur]],
      y = +c[head.annee];
    if (!key || y < year) continue;
    if (y > year) {
      year = y;
      reset();
    }
    const v = parseFloat(c[head.taux_pour_mille].replace(',', '.'));
    if (c[head.est_diffuse] === 'diff' && Number.isFinite(v)) out[key][c[0]] = +v.toFixed(1);
  }
  return { year, ...out };
}
/** Particules fines (PM2.5), moyenne de la dernière année, en µg/m³. */
export async function particles(rows) {
  let year = 0,
    pm25 = {},
    first = true;
  for await (const line of rows) {
    if (first) {
      if (!line.startsWith('date_mesure,geocode_commune,libelle_commune,polluant,valeur')) throw new Error('format inattendu');
      first = false;
      continue;
    }
    const m = line.match(/^(\d{4})-[^,]*,(\w{5}),.*,PM2\.5,([\d.]+)$/);
    if (!m || +m[1] < year) continue;
    if (+m[1] > year) {
      year = +m[1];
      pm25 = {};
    }
    pm25[m[2]] = +(+m[3]).toFixed(1);
  }
  return { year, pm25 };
}
/** Une colonne d'un fichier dBase. */
export function dbf(b, name) {
  const count = b.readUInt32LE(4),
    head = b.readUInt16LE(8),
    size = b.readUInt16LE(10);
  for (let i = 32, at = 1; b[i] !== 13; at += b[i + 16], i += 32)
    if (b.toString('latin1', i, i + 11).split('\0')[0] === name)
      return Array.from({ length: count }, (_, k) => b.toString('latin1', head + k * size + at, head + k * size + at + b[i + 16]).trim());
  throw new Error(`colonne ${name} absente`);
}
/** Distance de chaque commune à la plus proche commune du littoral, de centre à centre, en km ; 0 au bord de la mer. */
export function toSea(towns, coast) {
  const shore = towns.filter((t) => coast.has(t.code));
  return Object.fromEntries(
    towns.map((t) => [
      t.code,
      coast.has(t.code) ? 0 : Math.max(1, Math.round(Math.min(...shore.map((s) => distance(t.lon, t.lat, s.lon, s.lat))) / 1000)),
    ]),
  );
}
const geo = async (q) => (await page(`https://geo.api.gouv.fr/${q}`)).json();
const csvOf = async (id, re) => {
  const f = (await resources(id))
    .filter((r) => re.test(r.title) && /csv/i.test(r.format))
    .sort((a, b) => (a.last_modified < b.last_modified ? 1 : -1))[0];
  if (!f) throw new Error('fichier introuvable');
  return page(f.url);
};

export const LIFE = {
  async securite() {
    const src = Readable.fromWeb((await page('https://www.data.gouv.fr/api/1/datasets/r/44ef4323-1097-48d5-8719-3c544b55d294')).body),
      gz = createGunzip();
    src.on('error', (e) => gz.destroy(e));
    src.pipe(gz);
    return crimes(lines(gz));
  },
  async air() {
    return particles(lines(Readable.fromWeb((await csvOf('concentration-de-polluants-dans-lair', /commune/)).body)));
  },
  /** Communes que le décret range parmi celles qui doivent s'adapter au recul de la côte. */
  async cote() {
    const text = await (await csvOf('66f2b36b0ef156e735cbe74a', /trait_de_cote/)).text(),
      codes = [...text.matchAll(/^(\w{5}),.*?,(True|False),/gm)].filter((m) => m[2] === 'True').map((m) => m[1]);
    return {
      year: +text.match(/'start_date': '(\d{4})[^}]*'is_active': True/)?.[1] || null,
      cote: Object.fromEntries(codes.map((c) => [c, 1])),
    };
  },
  /** Loi Littoral : la mer, sans les estuaires en amont. La liste ne couvre pas l'outre-mer. */
  async mer() {
    const dir = await mkdtemp(join(tmpdir(), 'mer-')),
      zip = join(dir, 'm.zip');
    try {
      const url = 'https://static.data.gouv.fr/resources/communes-littorales-mer-ou-estuaire/20180505-140411/communes_littorales.zip';
      await writeFile(zip, Buffer.from(await (await page(url)).arrayBuffer()));
      const listed = dbf(execFileSync('unzip', ['-p', zip, 'communes_littorales.dbf'], { maxBuffer: 1e8 }), 'INSEE_COM'),
        merged = new Map((await geo('communes_associees_deleguees?fields=code,chefLieu')).map((c) => [c.code, c.chefLieu])),
        all = await geo('communes?fields=code,centre&type=arrondissement-municipal,commune-actuelle'),
        towns = all
          .filter((c) => c.centre && !c.code.startsWith('97'))
          .map((c) => ({ code: c.code, lon: c.centre.coordinates[0], lat: c.centre.coordinates[1] })),
        now = new Set(towns.map((t) => t.code));
      return { year: null, mer: toSea(towns, new Set(listed.map((c) => (now.has(c) ? c : merged.get(c))))) };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
  async montagne() {
    const base = 'https://data.ofgl.fr/api/explore/v2.1/catalog/datasets/ofgl-base-communes-consolidee',
      { results } = await (await page(`${base}/records?select=max(exer)%20as%20y&limit=1`)).json(),
      year = String(results[0].y).slice(0, 4),
      where = encodeURIComponent(`montagne="Oui" and exer=date'${year}'`),
      text = await (await page(`${base}/exports/csv?delimiter=%3B&select=insee&group_by=insee&where=${where}`)).text();
    return { year: null, mont: Object.fromEntries([...text.matchAll(/^"?(\w{5})"?\r?$/gm)].map((m) => [m[1], 1])) };
  },
  /** Écoles maternelles et élémentaires ouvertes ; zéro là où l'annuaire n'en a pas. */
  async ecoles() {
    const where = encodeURIComponent('type_etablissement="Ecole" and etat="OUVERT"'),
      url = `https://data.education.gouv.fr/api/explore/v2.1/catalog/datasets/fr-en-annuaire-education/exports/csv?delimiter=%3B&select=code_commune,count(*)%20as%20n&group_by=code_commune&where=${where}`,
      text = await (await page(url)).text(),
      found = [...text.matchAll(/^"?(\w{5})"?;(\d+)/gm)];
    if (found.length < 15000) throw new Error('presque vide');
    const ecole = Object.fromEntries(
      (await geo('communes?fields=code&type=arrondissement-municipal,commune-actuelle')).map((c) => [c.code, 0]),
    );
    for (const [, c, n] of found) ecole[c] = +n;
    return { year: null, ecole };
  },
};
