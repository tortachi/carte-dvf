// Propriétaires publics, sociétés et associations, par commune (DGFiP, « Fichier des parcelles des personnes morales »).
//   data/proprios/{dép}/{commune}.json.gz   [année, [[groupe, nom, forme], …], { "000AB": [[rang du propriétaire, numéro, écart, écart, …], …] }]
// Usage : node scripts/build-proprietaires.mjs [fichier.zip …]   (demande la commande « unzip »)
import { execFileSync, spawn } from 'node:child_process';
import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { download, LIMIT, resources, within } from './editions.mjs';

const DATASET = 'fichiers-des-locaux-et-des-parcelles-des-personnes-morales';
const OUT = fileURLToPath(new URL('../data/proprios/', import.meta.url));
/** Colonnes lues, par leur place : le fichier a deux colonnes « Contenance ». */
const COLUMNS = { 0: 'Département', 1: 'Code Direction', 2: 'Code Commune', 4: 'Préfixe', 5: 'Section', 6: 'N° plan', 17: 'Code droit - par', 19: 'N° SIREN - par', 20: 'Groupe personne - par', 21: 'Forme juridique - par', 22: 'Forme juridique abrégée - par', 23: 'Dénomination - par' }; // prettier-ignore
/** Droits d'un propriétaire : plein, nu, ou celui qui loue son terrain à très long terme. Ni locataire, ni gérant, ni syndic. */
const OWNS = /^[PNFBV]/;
/** Ce qui désigne des personnes, même au milieu d'un autre nom. */
const PEOPLE =
  /\b(INDIV\w*|SUCC|SUCCESSIONS?|HERITIERS?|HOIRIE|HOIRS|CONSORTS?|EPOUX|EPOUSE|VEUVE|VVE|MR|MM|MME|MLLE|MONSIEUR|MADAME|M|USUFRUIT\w*|GERANT\w*)\b/;
/** Sans numéro d'entreprise, on ne reprend qu'un nom qui commence par celui d'un groupement. */
const GROUP = /^(ASS|ASSO|ASSOC|ASSOCIATIONS?|ASL|AFR|AFU|AFUL|SYND|SYNDICATS?|SIVOM|SIVU|SIAEP|COMMUNES?|COMMUNAUTE|COMMISSION|COMITE|SECTION|SERVICE|DEPARTEMENT|REGION|ETAT|HABITANTS|PAROISSE|DIOCESE|CONGREGATION|FABRIQUE|FEDERATION|FONDATION|UNION|CONSEIL|CHAMBRE|CAISSE|HOPITAL|CENTRE|COOPERATIVE)\b/; // prettier-ignore

/** Chemin, cour ou parcelle que se partagent des voisins. */
const SHARED = /\b(PROPRIETAIRES?|CO ?PROPRIETAIRES?|COINDIVISAIRES?|UTILISATEURS|RIVERAINS|PASSAGE COMMUN|COUR COMMUNE|CHEMIN COMMUN)\b/;

/**
 * [groupe, nom, forme] d'un propriétaire. Le nom d'une société civile (SCI, groupement agricole) est souvent celui d'une famille :
 * seule sa forme est gardée. Même chose pour une copropriété, une succession ou un groupement sans numéro d'entreprise au nom douteux.
 */
export function owner(siren, group, form, short, name) {
  const g = +group[0] || 0,
    label = name.replace(/\s+/g, ' ').trim().slice(0, 80);
  if (SHARED.test(label) && !GROUP.test(label)) return [0, '', 'BND'];
  // Rangé par erreur chez une commune ou un établissement public, un nom douteux le reste.
  const civil = /^(65|1)/.test(form),
    vague = (g === 0 || g === 9) && !GROUP.test(label) && (/^99/.test(form) || (g === 0 && !/^\d{9}$/.test(siren))),
    shared = g === 7 || g === 8;
  if (!shared && (civil || vague)) return [0, '', short.trim()];
  return [g, shared || PEOPLE.test(label) ? '' : label, short.trim()];
}
/** Réunit les lignes du fichier : une parcelle y figure autant de fois qu'elle a de cultures et de propriétaires. */
export class Towns {
  towns = new Map();
  add(line) {
    const c = line.split(';');
    if (c.length < 24 || !OWNS.test(c[17])) return;
    const code = (c[0].length === 3 ? c[0].slice(0, 2) : c[0]) + c[2],
      plot = parseInt(c[6], 10),
      section = c[4].trim().padStart(3, '0') + c[5].trim().padStart(2, '0');
    if (!/^(\d\d|2[AB])\d{3}$/.test(code) || !plot || !/^\w{5}$/.test(section)) return;
    let t = this.towns.get(code);
    if (!t) this.towns.set(code, (t = { ranks: new Map(), owners: [], sections: new Map() }));
    const o = owner(c[19], c[20], c[21], c[22], c.slice(23).join(' ')),
      key = o.join('|');
    let rank = t.ranks.get(key);
    if (rank === undefined) {
      t.ranks.set(key, (rank = t.owners.length));
      t.owners.push(o);
    }
    const k = `${section}|${rank}`,
      plots = t.sections.get(k);
    if (plots) plots.add(plot);
    else t.sections.set(k, new Set([plot]));
  }
  /** Contenu du fichier d'une commune. */
  pack(code, year) {
    const { owners, sections } = this.towns.get(code),
      out = {};
    for (const [k, set] of [...sections].sort(([a], [b]) => (a < b ? -1 : 1))) {
      const [section, rank] = k.split('|'),
        plots = [...set].sort((a, b) => a - b);
      (out[section] ??= []).push([+rank, ...plots.map((n, i) => n - (plots[i - 1] ?? 0))]);
    }
    return [year, owners, out];
  }
}
/** Fichiers de la dernière année : ils changent de nom et de découpage d'une édition à l'autre. */
export function latest(list) {
  const zips = list.map((r) => [+(r.title.match(/parcelles.*situation\s*(\d{4}).*\.zip$/i)?.[1] ?? 0), r.url]).filter(([y]) => y);
  const year = Math.max(...zips.map(([y]) => y));
  if (!zips.length) throw new Error('fichiers introuvables');
  return { year, urls: zips.filter(([y]) => y === year).map(([, u]) => u) };
}
export function checkHeader(line) {
  const h = line.replace(/^\uFEFF/, '').split(';');
  for (const [i, name] of Object.entries(COLUMNS)) if (h[i] !== name) throw new Error(`colonne « ${name} » absente`);
}

async function main(files) {
  const dir = await mkdtemp(join(tmpdir(), 'pm-')),
    draft = `${OUT.slice(0, -1)}.partiel/`;
  try {
    const { year, urls } = latest(await resources(DATASET));
    if (!files.length) {
      files = urls.map((_, i) => join(dir, `${i}.zip`));
      await Promise.all(urls.map((u, i) => download(u, files[i])));
    }
    await rm(draft, { recursive: true, force: true });
    let towns = 0;
    for (const zip of files) {
      const names =
        execFileSync('unzip', ['-Z1', zip])
          .toString()
          .match(/PM_\w+\.csv/g) ?? [];
      for (const name of names) {
        const all = new Towns(),
          child = spawn('unzip', ['-p', zip, `*${name}`], { stdio: ['ignore', 'pipe', 'inherit'] });
        let first = true;
        for await (const line of createInterface({ input: child.stdout, crlfDelay: Infinity })) {
          if (first) checkHeader(line);
          else all.add(line);
          first = false;
        }
        for (const code of all.towns.keys()) {
          const place = `${draft}${code.slice(0, code.startsWith('97') ? 3 : 2)}/`;
          await mkdir(place, { recursive: true });
          await writeFile(`${place}${code}.json.gz`, gzipSync(JSON.stringify(all.pack(code, year)), { level: 9 }));
          towns++;
        }
      }
    }
    if (towns < 33000) throw new Error(`${towns} communes seulement`);
    // Remplacé d'un coup : une fabrication interrompue laisse les fichiers précédents.
    await rm(OUT, { recursive: true, force: true });
    await rename(draft, OUT);
    console.log(`proprios : ${towns} communes, situation ${year}`);
  } finally {
    await rm(dir, { recursive: true, force: true });
    await rm(draft, { recursive: true, force: true });
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await within(LIMIT, () => main(process.argv.slice(2)));
