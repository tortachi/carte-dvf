// Réunit les indicateurs publics par commune : data/communes.json
// Usage : node scripts/build-communes.mjs   (demande la commande « unzip »)
// Une source en panne ne bloque pas la publication : on reprend alors la dernière version en ligne.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { execFileSync, spawn } from 'node:child_process';
import { gunzipSync } from 'node:zlib';
import { createInterface } from 'node:readline';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { published, replaceable } from './avant.mjs';
import { exposure } from './exposition.mjs';
import {
  dossierComplet,
  download,
  filosofi,
  incomes,
  irve,
  kept,
  lighten,
  loyers,
  LIMIT,
  request,
  resources,
  retry,
  shrunk,
  within,
  yearOf,
} from './editions.mjs';
import { tilesIn } from '../js/base.js';
import { splitCsv } from './csv.mjs';
import { climates } from './climat.mjs';
import { LIFE } from './milieu.mjs';

const DG = 'https://www.data.gouv.fr/api/1/datasets/r/';
const PREVIOUS = process.env.PREVIOUS_COMMUNES || 'https://tortachi.github.io/carte-dvf/data/communes.json';
const PARENTS = { 75056: /^751\d\d$/, 69123: /^6938\d$/, 13055: /^132\d\d$/ };

async function get(url) {
  return retry(
    async () => {
      const r = await request(url);
      if (!r.ok) throw new Error(`${url} : HTTP ${r.status}`);
      return r;
    },
    3,
    2000,
  );
}
const cells = (line) =>
  line
    .replace(/\r$/, '')
    .split(';')
    .map((c) => c.replace(/^"|"$/g, ''));
const num = (v) => {
  const n = parseFloat(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
function table(text) {
  const [head, ...lines] = text
    .replace(/^\uFEFF/, '')
    .split('\n')
    .filter(Boolean);
  const h = cells(head);
  return {
    h,
    rows: lines.map((l) => {
      const c = cells(l);
      return Object.fromEntries(h.map((k, i) => [k, c[i]]));
    }),
  };
}
const csv = async (url) => table(await (await get(url)).text());

/** Accès aux soins (DREES) : un classeur par métier, un onglet par année ; le plus récent est retenu. */
async function care(job, digits = 0) {
  const dir = await mkdtemp(join(tmpdir(), 'apl-')),
    file = join(dir, 'a.xlsx');
  try {
    await writeFile(
      file,
      Buffer.from(
        await (
          await get(
            `https://data.drees.solidarites-sante.gouv.fr/api/v2/catalog/datasets/530_l-accessibilite-potentielle-localisee-apl/attachments/indicateur_d_apl_aux_${job}_xlsx`,
          )
        ).arrayBuffer(),
      ),
    );
    const part = (p) => execFileSync('unzip', ['-p', file, p], { maxBuffer: 2e8 }).toString();
    // Le nom du fichier d'un onglet n'est donné que par la table des liens du classeur.
    const links = Object.fromEntries(
      [...part('xl/_rels/workbook.xml.rels').matchAll(/<Relationship [^>]*>/g)].map(([x]) => [
        x.match(/ Id="([^"]+)"/)[1],
        x.match(/ Target="([^"]+)"/)[1].replace(/^\/?(xl\/)?/, 'xl/'),
      ]),
    );
    const [last] = [...part('xl/workbook.xml').matchAll(/<sheet [^>]*name="APL (\d{4})"[^>]*r:id="([^"]+)"/g)]
      .map((m) => [+m[1], links[m[2]]])
      .sort((a, b) => b[0] - a[0]);
    const strings = [...part('xl/sharedStrings.xml').matchAll(/<si>(.*?)<\/si>/gs)].map((m) => m[1].replace(/<[^>]+>/g, '')),
      values = {};
    for (const [, row] of part(last[1]).matchAll(/<row [^>]*>(.*?)<\/row>/gs)) {
      const c = Object.fromEntries(
        [...row.matchAll(/<c r="([A-Z]+)\d+"([^>]*)>(?:<f>.*?<\/f>)?<v>([^<]*)/g)].map(([, k, a, v]) => [
          k,
          a.includes('t="s"') ? strings[+v] : v,
        ]),
      );
      if (/^\w{5}$/.test(c.A) && num(c.C) !== null) values[c.A] = +num(c.C).toFixed(digits);
    }
    return { year: last[0], values };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// Chaque source rend { champ: { commune: valeur } } et l'année des données.
const DIDO = 'https://data.statistiques.developpement-durable.gouv.fr/dido/api/v1/';
/** Fichiers d'un jeu du ministère de la Transition écologique, avec leur dernière édition parue. */
async function dido(dataset) {
  const { datafiles } = await (await get(`${DIDO}datasets/${dataset}`)).json(),
    today = new Date().toISOString();
  return datafiles.map(({ rid, title, millesimes }) => ({
    rid,
    title,
    last: millesimes
      .filter((m) => m.date_diffusion < today)
      .map((m) => m.millesime)
      .sort()
      .at(-1),
  }));
}
const didoRows = async ({ rid, last }, filters = {}) =>
  (
    await csv(
      `${DIDO}datafiles/${rid}/csv?${new URLSearchParams({ millesime: last, withColumnName: true, withColumnDescription: false, withColumnUnit: false, ...filters })}`,
    )
  ).rows;

const SOURCES = {
  async population() {
    const list = await (
      await get('https://geo.api.gouv.fr/communes?fields=code,population,surface&type=arrondissement-municipal,commune-actuelle')
    ).json();
    const pop = {},
      dens = {};
    for (const c of list)
      if (c.population) {
        pop[c.code] = c.population;
        if (c.surface) dens[c.code] = Math.round(c.population / (c.surface / 100));
      }
    return { year: null, pop, dens };
  },
  async loyers() {
    const last = await loyers();
    const read = async (url) =>
      Object.fromEntries(
        (await csv(url)).rows
          .map((r) => [r.INSEE_C, num(r.loypredm2)])
          .filter(([, v]) => v)
          .map(([c, v]) => [c, +v.toFixed(1)]),
      );
    return { year: last.year, loyA: await read(last.appartement), loyM: await read(last.maison) };
  },
  async revenus() {
    const dir = await mkdtemp(join(tmpdir(), 'filo-')),
      zip = join(dir, 'f.zip');
    try {
      await writeFile(zip, Buffer.from(await (await get(await filosofi())).arrayBuffer()));
      // Depuis l'édition 2025, l'INSEE publie une ligne par commune et par mesure.
      return incomes(table(execFileSync('unzip', ['-p', zip, 'DS_FILOSOFI_CC_data.csv'], { maxBuffer: 2e8 }).toString()).rows);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
  // Recensement : une seule très large table, lue ligne à ligne.
  async recensement() {
    const dir = await mkdtemp(join(tmpdir(), 'rp-'));
    try {
      const zip = process.env.DOSSIER_ZIP || (await kept(await dossierComplet(), join(dir, 'd.zip')));
      const child = spawn('unzip', ['-p', zip, 'dossier_complet.csv'], { stdio: ['ignore', 'pipe', 'ignore'] });
      const done = new Promise((ok) => child.on('close', ok).on('error', () => ok(1)));
      const evol = {},
        sec = {},
        prop = {},
        hlm = {},
        chom = {},
        mais = {},
        anc = {},
        neuf = {},
        piec = {},
        ets = {},
        crea = {};
      let ix = null,
        y1 = 0,
        y0 = 0; // millésimes : le dernier, et le précédent pour la population
      for await (const line of createInterface({ input: child.stdout, crlfDelay: Infinity })) {
        const c = cells(line);
        if (!ix) {
          ix = Object.fromEntries(c.map((k, i) => [k, i]));
          const has = (f) =>
            c
              .map((k) => +(k.match(new RegExp(`^P(\\d\\d)_${f}$`))?.[1] ?? 0))
              .filter(Boolean)
              .sort((a, b) => b - a);
          [y1] = has('RSECOCC');
          y0 = has('POP').find((y) => y < y1);
          if (!y1 || !y0) throw new Error('format inattendu');
          const newest = (re) =>
            c
              .filter((k) => re.test(k))
              .sort()
              .at(-1);
          ix.ets = newest(/^ETTOT\d\d$/);
          ix.crea = newest(/^ETCTOT\d\d$/);
          for (const f of ['MAISON', 'RP_ACHTOT', 'RP_ACH1919', 'RP_ACH1945', 'RP_ACH2019', 'NBPI_RP', 'RP_LOCHLMV'])
            if (!(`P${y1}_${f}` in ix)) throw new Error(`colonne ${f} absente`);
          continue;
        }
        const v = (k) => num(c[ix[k]]),
          ratio = (o, a, b, min) => {
            if (a !== null && b >= min) o[c[0]] = +((a / b) * 100).toFixed(1);
          };
        ratio(sec, v(`P${y1}_RSECOCC`), v(`P${y1}_LOG`), 20);
        ratio(prop, v(`P${y1}_RP_PROP`), v(`P${y1}_RP`), 20);
        ratio(hlm, v(`P${y1}_RP_LOCHLMV`), v(`P${y1}_RP`), 20);
        ratio(mais, v(`P${y1}_MAISON`), v(`P${y1}_LOG`), 20);
        const built = v(`P${y1}_RP_ACHTOT`),
          homes = v(`P${y1}_RP`),
          firms = v(ix.ets),
          made = v(ix.crea);
        ratio(anc, v(`P${y1}_RP_ACH1919`) + v(`P${y1}_RP_ACH1945`), built, 20);
        ratio(neuf, v(`P${y1}_RP_ACH2019`), built, 20);
        if (homes >= 20) piec[c[0]] = +(v(`P${y1}_NBPI_RP`) / homes).toFixed(1);
        if (firms !== null) ets[c[0]] = Math.round(firms);
        if (made !== null) crea[c[0]] = Math.round(made);
        ratio(chom, v(`P${y1}_CHOM1564`), v(`P${y1}_ACT1564`), 50);
        const a = v(`P${y0}_POP`),
          b = v(`P${y1}_POP`);
        if (a >= 50 && b) evol[c[0]] = +(((b / a) ** (1 / (y1 - y0)) - 1) * 100).toFixed(1);
      }
      if (await done) throw new Error('archive incomplète');
      return { year: 2000 + y1, evol, sec, prop, hlm, chom, mais, anc, neuf, piec, ets, crea };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
  async medecins() {
    const { year, values } = await care('medecins_generalistes', 1);
    return { year, med: values };
  },
  async dentistes() {
    const { year, values } = await care('chirurgiens_dentistes');
    return { year, dent: values };
  },
  async infirmiers() {
    const { year, values } = await care('infirmiers');
    return { year, inf: values };
  },
  async kines() {
    const { year, values } = await care('kinesitherapeutes');
    return { year, kine: values };
  },
  async sagesFemmes() {
    const { year, values } = await care('sages_femmes');
    return { year, sf: values };
  },
  async fibre() {
    const { rows } = await csv('https://data.arcep.fr/fixe/maconnexioninternet/statistiques/last/commune/commune_techno.csv');
    const fibre = {};
    for (const r of rows)
      if (r.type === 'all' && num(r.nbr) > 0 && num(r.elig_ftth) !== null)
        fibre[r.code_insee] = Math.round((num(r.elig_ftth) / num(r.nbr)) * 100);
    return { year: +rows[0].date.slice(0, 4), fibre };
  },
  async dette() {
    const base = 'https://data.ofgl.fr/api/explore/v2.1/catalog/datasets/ofgl-base-communes-consolidee';
    const { results } = await (await get(`${base}/records?group_by=exer&select=exer&limit=50`)).json();
    const year = Math.max(...results.map((r) => parseInt(r.exer, 10)));
    const { rows } = await csv(
      `${base}/exports/csv?${new URLSearchParams({ select: 'insee,euros_par_habitant', where: `agregat="Encours de dette" and exer=date'${year}'`, delimiter: ';' })}`,
    );
    return {
      year,
      dette: Object.fromEntries(
        rows
          .map((r) => [r.insee, num(r.euros_par_habitant)])
          .filter(([, v]) => v !== null)
          .map(([c, v]) => [c, Math.round(v)]),
      ),
    };
  },
  async radon() {
    const { rows } = table((await (await get(DG + '531e3fbc-719b-4d71-8504-ce607eab553b')).text()).replaceAll(',', ';'));
    const radon = {};
    for (const r of rows) {
      const n = +r.classe_potentiel_radon?.match(/\d/)?.[0];
      if (n && +r.valeur > 0) radon[r.geocode_commune] = n;
    }
    return { year: await yearOf('531e3fbc-719b-4d71-8504-ce607eab553b'), radon };
  },
  async taxes() {
    const base = 'https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/fiscalite-locale-des-particuliers';
    const { results } = await (await get(`${base}/records?group_by=exercice&select=exercice&limit=50`)).json();
    const year = Math.max(...results.map((r) => +r.exercice));
    const { rows } = await csv(
      `${base}/exports/csv?delimiter=%3B&select=insee_com,taux_global_tfb,taux_plein_teom,thsurtaxrstau&where=exercice%3D%22${year}%22`,
    );
    const pick = (k) => Object.fromEntries(rows.map((r) => [r.insee_com, num(r[k])]).filter(([, v]) => v));
    return { year, tfb: pick('taux_global_tfb'), teom: pick('taux_plein_teom'), surtaxe: pick('thsurtaxrstau') };
  },
  // Part des prélèvements d'eau du robinet conformes aux limites de qualité, bactériologiques et chimiques.
  async eau() {
    const { resources } = await (await get('https://www.data.gouv.fr/api/1/datasets/5cf8d9ed8b4c4110294c841d/')).json(),
      now = new Date();
    // L'année en cours ne compte qu'à partir de juillet : avant, trop peu de prélèvements.
    const [last] = resources
      .map((r) => [+(r.title.match(/^dis-(\d{4})\.zip$/)?.[1] ?? 0), r.url])
      .filter(([y]) => y && (y < now.getFullYear() || now.getMonth() >= 6))
      .sort((a, b) => b[0] - a[0]);
    if (!last) throw new Error('fichier introuvable');
    const dir = await mkdtemp(join(tmpdir(), 'eau-')),
      zip = join(dir, 'e.zip');
    try {
      await download(last[1], zip);
      const read = async (name, need, each) => {
        const child = spawn('unzip', ['-p', zip, name], { stdio: ['ignore', 'pipe', 'inherit'] }),
          done = new Promise((ok, ko) => {
            child.on('close', (c) => (c ? ko(new Error(`unzip : ${c}`)) : ok()));
            child.on('error', ko);
          });
        let h = null;
        for await (const line of createInterface({ input: child.stdout, crlfDelay: Infinity })) {
          const c = splitCsv(line);
          if (!h) {
            h = c;
            for (const k of need) if (!h.includes(k)) throw new Error(`colonne ${k} absente`);
          } else each(need.map((k) => c[h.indexOf(k)]));
        }
        await done;
      };
      const nets = new Map(),
        sums = {},
        eau = {};
      await read('DIS_PLV_*.txt', ['cdreseau', 'plvconformitebacterio', 'plvconformitechimique'], ([net, bac, chi]) => {
        const s = nets.get(net) ?? nets.set(net, [0, 0]).get(net);
        s[0]++;
        if (bac !== 'N' && chi !== 'N') s[1]++;
      });
      const seen = new Set();
      await read('DIS_COM_UDI_*.txt', ['inseecommune', 'cdreseau'], ([c, net]) => {
        const s = nets.get(net);
        if (!s || seen.has(c + net)) return;
        seen.add(c + net);
        const o = (sums[c] ??= [0, 0]);
        o[0] += s[0];
        o[1] += s[1];
      });
      for (const [c, [n, ok]] of Object.entries(sums)) if (n >= 5) eau[c] = +((ok / n) * 100).toFixed(1);
      return { year: last[0], eau };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
  // Logements autorisés par an pour 1 000 habitants, en moyenne sur les trois dernières années complètes.
  async permis() {
    const file = (await dido('6513ee3a3b05e5cd969c270f')).find((f) => f.rid === '9c90a880-4ba0-49b4-b99d-d7dd6c810dd0'),
      last = file?.last;
    if (!last) throw new Error('aucun millésime diffusé');
    const year = +last.slice(0, 4) - 1,
      total = {},
      constr = {};
    const [rows, people] = await Promise.all([
      didoRows(file, { ANNEE: `gte:${year - 2}`, TYPE_LGT: 'eq:Tous Logements' }),
      SOURCES.population(),
    ]);
    for (const r of rows)
      if (+r.ANNEE >= year - 2 && +r.ANNEE <= year && r.TYPE_LGT === 'Tous Logements')
        total[r.COMM] = (total[r.COMM] || 0) + (num(r.LOG_AUT) || 0);
    for (const [c, n] of Object.entries(total)) if (people.pop[c] >= 50) constr[c] = +(((n / 3) * 1000) / people.pop[c]).toFixed(1);
    return { year, constr };
  },
  // Électricité consommée par logement et par an, et part des logements raccordés au gaz, d'après les quartiers INSEE (IRIS).
  async energie() {
    const sums = {},
      conso = {},
      gaz = {},
      all = await dido('610244c9e436671e84ec5da8');
    const latest = (re) =>
      all
        .map((f) => ({ ...f, year: +(f.title.match(/année\s+(\d{4})/)?.[1] ?? 0) }))
        .filter((f) => f.year && f.last && re.test(f.title))
        .sort((a, b) => b.year - a.year)[0];
    const power = latest(/électricité/),
      gas = latest(/gaz naturel/),
      { year } = power;
    if (gas.year !== year) throw new Error('années différentes');
    await Promise.all(
      [
        [power, 0],
        [gas, 2],
      ].map(async ([file, at]) => {
        for (const r of await didoRows(file, { CODE_GRAND_SECTEUR: 'eq:R' })) {
          if (r.CODE_GRAND_SECTEUR !== 'R' || !/^\w{9}$/.test(r.CODE_IRIS) || num(r.CONSO) === null || !num(r.PDL)) continue;
          const o = (sums[r.CODE_IRIS.slice(0, 5)] ??= [0, 0, 0, 0]);
          o[at] += num(r.CONSO);
          o[at + 1] += num(r.PDL);
        }
      }),
    );
    for (const [c, [mwh, homes, , burners]] of Object.entries(sums))
      if (homes >= 50) {
        conso[c] = Math.round((mwh * 100) / homes) * 10;
        gaz[c] = Math.min(100, Math.round((burners / homes) * 100));
      }
    return { year, conso, gaz };
  },
  // Exposition aux risques naturels, publiée par intercommunalité : chaque commune reçoit la valeur de la sienne.
  async exposition() {
    const file = async (dataset, rid) => didoRows((await dido(dataset)).find((f) => f.rid === rid));
    const [towns, clay, river, sea] = await Promise.all([
      get('https://geo.api.gouv.fr/communes?fields=code,codeEpci,surface').then((r) => r.json()),
      file('68678c4364290d2dd795d52e', '1a9ad5c2-0929-4687-8455-78aac6530a76'),
      file('68678efa1da66b014917b8fe', '63c3cde7-ae7e-4985-9e80-44f591ed2047'),
      file('686790f156912d386b95d52e', 'ef9ea429-fe81-4832-9a82-51249e830f03'),
    ]);
    const { argile, inond, submer } = exposure(towns, clay, river, sea);
    return { year: 2025, argile, inond, submer };
  },
  // Taxe de séjour d'une location de vacances non classée : un pourcentage du prix de la nuit.
  async sejour() {
    const year = new Date().getFullYear(),
      { rows } = await csv(
        `https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/delta_deliberation_ts_tarif0/exports/csv?${new URLSearchParams({ delimiter: ';', select: 'departement,commune,date_effet,date_fin,def_prov,tarif,unite', where: 'hebergement like "Hébergements sans classement" and regime="Réel"' })}`,
      ),
      last = {};
    for (const r of rows) {
      const c =
          r.departement.slice(0, 2) === '97'
            ? `97${r.commune.padStart(3, '0')}`
            : r.departement.padStart(2, '0') + r.commune.padStart(3, '0'),
        from = +r.date_effet.slice(0, 4),
        end = r.date_fin ? +r.date_fin.slice(0, 4) : 9999,
        v = num(r.tarif);
      if (r.def_prov !== 'DEFINITIF' || r.unite !== '%' || !v || from > year || end < year) continue;
      if (!last[c] || from > last[c][0]) last[c] = [from, v];
    }
    return { year, sejour: Object.fromEntries(Object.entries(last).map(([c, [, v]]) => [c, v])) };
  },
  // Climat des dix dernières années complètes, à la station Météo-France la plus comparable en distance et en altitude.
  async climat() {
    const end = new Date().getFullYear() - 1,
      stations = new Map(),
      KEYS = ['RR', 'TX', 'TN', 'NBJTX30', 'NBJGELEE'];
    const urls = (await resources('6569b3d7d193b4daf2b43edc'))
      .map((r) => r.url)
      .filter((u) => /MENSQ_\w+_(previous|latest)-[\d-]+\.csv\.gz$/.test(u) && !/_(975|98\d)_/.test(u));
    if (urls.length < 180) throw new Error('fichiers introuvables');
    await Promise.all(
      Array.from({ length: 8 }, async () => {
        while (urls.length) {
          const url = urls.pop(),
            lines = (await retry(async () => gunzipSync(Buffer.from(await (await get(url)).arrayBuffer())), 3))
              .toString('latin1')
              .split('\n'),
            h = lines[0].trim().split(';'),
            at = Object.fromEntries(
              ['NUM_POSTE', 'LAT', 'LON', 'ALTI', 'AAAAMM', ...KEYS].map((k) => {
                const i = h.indexOf(k);
                if (i < 0) throw new Error(`colonne ${k} absente`);
                return [k, i];
              }),
            );
          for (const line of lines) {
            const c = line.split(';'),
              y = parseInt(c[at.AAAAMM]?.slice(0, 4), 10);
            if (!(y > end - 10 && y <= end)) continue;
            const id = c[at.NUM_POSTE],
              s =
                stations.get(id) ??
                stations
                  .set(id, { lon: +c[at.LON], lat: +c[at.LAT], alt: +c[at.ALTI], v: KEYS.map(() => Array.from({ length: 12 }, () => [])) })
                  .get(id),
              m = +c[at.AAAAMM].slice(4, 6) - 1;
            KEYS.forEach((k, i) => {
              const v = num(c[at[k]]);
              if (v !== null) s.v[i][m].push(v);
            });
          }
        }
      }),
    );
    const list = await (
        await get('https://geo.api.gouv.fr/communes?fields=code,mairie,centre&type=arrondissement-municipal,commune-actuelle')
      ).json(),
      towns = list.map((c) => [c.code, ...(c.mairie || c.centre).coordinates]).filter((c) => c[1] && !/^(975|98)/.test(c[0]));
    // Par département : sur un lot trop étendu, l'IGN arrondit les altitudes ou refuse de répondre.
    const parts = Object.values(Object.groupBy(towns, (c) => c[0].slice(0, c[0].startsWith('97') ? 3 : 2)));
    await Promise.all(
      Array.from({ length: 2 }, async () => {
        while (parts.length) {
          const part = parts.pop(),
            r = await retry(async () => {
              const x = await fetch('https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                signal: AbortSignal.timeout(60000),
                body: JSON.stringify({
                  lon: part.map((c) => c[1]).join('|'),
                  lat: part.map((c) => c[2]).join('|'),
                  resource: 'ign_rge_alti_wld',
                  delimiter: '|',
                  zonly: 'true',
                }),
              });
              if (!x.ok) throw new Error(`altitudes : HTTP ${x.status}`);
              return x.json();
            }, 3);
          if (r.elevations.length !== part.length) throw new Error('altitudes incomplètes');
          part.forEach((c, j) => c.push(r.elevations[j]));
        }
      }),
    );
    return { year: end, ...climates([...stations.values()], towns) };
  },
  async petitesVilles() {
    const last = (await resources('5fc1259b703620ed60a49d97'))
      .filter((r) => r.format === 'csv')
      .sort((a, b) => (a.last_modified < b.last_modified ? 1 : -1))[0];
    const { rows } = table((await (await get(last.url)).text()).replace(/","/g, '";"'));
    return {
      year: +last.last_modified.slice(0, 4),
      pvd: Object.fromEntries(rows.filter((r) => /^\w{5}$/.test(r.insee_com)).map((r) => [r.insee_com, 1])),
    };
  },
  ...LIFE,
  async vacance() {
    const { h, rows } = await csv(DG + '2e0417b4-902d-4c60-90e7-bf5df148cb87');
    const y = Math.max(...h.map((k) => +(k.match(/^ff_pp_total_(\d\d)$/)?.[1] ?? 0)));
    const vac = {};
    for (const r of rows) {
      const a = num(r[`pp_vacant_${y}`]),
        b = num(r[`ff_pp_total_${y}`]);
      if (a !== null && b >= 50) vac[r[h[0]]] = +((a / b) * 100).toFixed(1);
    }
    return { year: 2000 + y, vac };
  },
  async zonage() {
    const { h, rows } = await csv(DG + '13f7282b-8a25-43ab-9713-8bb4e476df55');
    return {
      year: await yearOf('13f7282b-8a25-43ab-9713-8bb4e476df55'),
      abc: Object.fromEntries(rows.map((r) => [r[h[0]], r[h[3]]]).filter(([, v]) => v)),
    };
  },
  async dpe() {
    const deps = [
      ...Array.from({ length: 95 }, (_, i) => String(i + 1).padStart(2, '0')).filter((d) => d !== '20'),
      '2A',
      '2B',
      '971',
      '972',
      '973',
      '974',
    ];
    const pass = {};
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        while (deps.length) {
          const d = deps.shift();
          const j = await (
            await get(
              `https://data.ademe.fr/data-fair/api/v1/datasets/dpe03existant/values_agg?field=code_insee_ban;etiquette_dpe&agg_size=1000;7&size=0&qs=code_departement_ban:${d}`,
            )
          ).json();
          for (const c of j.aggs)
            if (c.total >= 30)
              pass[c.value] = Math.round(
                (c.aggs.filter((x) => x.value === 'F' || x.value === 'G').reduce((a, x) => a + x.total, 0) / c.total) * 100,
              );
        }
      }),
    );
    return { year: null, pass };
  },
};

const { data: previous, lost } = await published(PREVIOUS);
const covered = (k) => {
  const i = previous?.fields.indexOf(k) ?? -1;
  return i < 0 ? 0 : Object.values(previous.com).filter((v) => v[i] !== null && v[i] !== undefined).length;
};
const data = {},
  years = {},
  failed = [];
let fresh = 0;
await Promise.all(
  Object.entries(SOURCES).map(async ([name, fn]) => {
    try {
      const { year, ...fields } = await within(LIMIT, () => retry(fn, 2)); // un fichier coupé en route est redemandé
      for (const [k, v] of Object.entries(fields)) {
        if (Object.keys(v).length < 100) throw new Error(`${k} : presque vide`);
        if (shrunk(Object.keys(v).length, covered(k))) throw new Error(`${k} : ${Object.keys(v).length} communes au lieu de ${covered(k)}`);
        data[k] = v;
        years[k] = year;
      }
      fresh++;
      console.log(
        name,
        year ?? '',
        Object.entries(fields)
          .map(([k, v]) => `${k}=${Object.keys(v).length}`)
          .join(' '),
      );
    } catch (e) {
      failed.push(name);
      console.warn(`::warning::Source « ${name} » indisponible : ${e.message}`);
    }
  }),
);
if (!fresh) throw new Error('Aucune source disponible');
replaceable(failed, lost);
if (previous)
  for (const k of previous.fields)
    if (!data[k]) {
      const i = previous.fields.indexOf(k);
      data[k] = Object.fromEntries(
        Object.entries(previous.com)
          .map(([c, v]) => [c, v[i]])
          .filter(([, v]) => v !== null && v !== undefined),
      );
      years[k] = previous.years[k];
    }
// Paris, Lyon, Marseille : les arrondissements héritent des valeurs de la ville quand ils n'en ont pas.
const codes = new Set(Object.values(data).flatMap((o) => Object.keys(o)));
for (const o of Object.values(data))
  for (const [p, re] of Object.entries(PARENTS))
    if (o[p] !== undefined) for (const c of codes) if (re.test(c) && o[c] === undefined) o[c] = o[p];
for (const p of Object.keys(PARENTS)) codes.delete(p);

const fields = Object.keys(data).sort();
const com = {};
for (const c of [...codes].sort()) if (/^(\d\d|2[AB])\d{3}$/.test(c)) com[c] = fields.map((k) => data[k][c] ?? null);
await writeFile(new URL('../data/communes.json', import.meta.url), JSON.stringify({ fields, years, com }));
console.log(`${Object.keys(com).length} communes, ${fields.join(' ')}`);

// Appellations d'origine par commune : { noms: [...], com: { code: [rang du nom, …] } }.
try {
  await within(LIMIT / 5, async () => {
    const last = (await resources('53698ecca3a729239d203579'))
      .filter((r) => /csv$/i.test(r.url))
      .sort((a, b) => (a.last_modified < b.last_modified ? 1 : -1))[0];
    const { h, rows } = table(new TextDecoder('windows-1252').decode(await (await get(last.url)).arrayBuffer())),
      noms = [],
      rank = new Map(),
      list = {},
      col = h.find((k) => /^Aire/.test(k));
    if (!h.includes('CI') || !col) throw new Error('format inattendu');
    for (const r of rows) {
      const n = r[col].trim();
      if (!n) continue;
      if (!rank.has(n)) {
        rank.set(n, noms.length);
        noms.push(n);
      }
      (list[r.CI] ??= []).push(rank.get(n));
    }
    if (Object.keys(list).length < 10000) throw new Error('presque vide');
    await writeFile(new URL('../data/aoc.json', import.meta.url), JSON.stringify({ noms, com: list }));
    console.log(`${noms.length} appellations, ${Object.keys(list).length} communes`);
  });
} catch (e) {
  console.warn(`::warning::Appellations : ${e.message}`);
  await get(new URL('aoc.json', PREVIOUS))
    .then(async (r) => writeFile(new URL('../data/aoc.json', import.meta.url), await r.text()))
    .catch(() => {});
}

// Contours des quartiers prioritaires 2024 (moins utile que le reste : un échec n'arrête rien).
try {
  const online = async () => ({
    features: (await (await get(new URL('qpv.json', PREVIOUS))).json()).features.map((f) => ({
      ...f,
      properties: { nom_quartier: f.properties.nom },
    })),
  });
  const g = await within(LIMIT / 5, () =>
    retry(
      async () =>
        (
          await get(
            'https://opendata.caissedesdepots.fr/api/explore/v2.1/catalog/datasets/quartiers-prioritaires-de-la-politique-de-la-ville-au-1er-janvier-2024/exports/geojson',
          )
        ).json(),
      2,
    ),
  ).catch((e) => {
    console.warn(`::warning::Quartiers prioritaires : ${e.message}`);
    return within(LIMIT / 5, online);
  }); // à défaut, ceux du site en ligne
  const features = g.features
    .filter((f) => f.geometry)
    .map((f) => ({
      type: 'Feature',
      geometry: { type: f.geometry.type, coordinates: lighten(f.geometry.coordinates) },
      properties: { nom: f.properties.nom_quartier },
    }));
  if (features.length < 1000) throw new Error('presque vide');
  await writeFile(new URL('../data/qpv.json', import.meta.url), JSON.stringify({ type: 'FeatureCollection', features }));
  // Les mêmes par carreaux de 0,2° : la fiche d'une parcelle ne lit que le sien.
  const tiles = new Map(),
    dir = new URL('../data/qpv/', import.meta.url);
  for (const f of features) {
    const xy = f.geometry.coordinates.flat(Infinity),
      x = xy.filter((_, i) => i % 2 === 0),
      y = xy.filter((_, i) => i % 2);
    for (const k of tilesIn([Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)])) {
      if (!tiles.has(k)) tiles.set(k, []);
      tiles.get(k).push(f);
    }
  }
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  for (const [k, list] of tiles) await writeFile(new URL(`${k}.json`, dir), JSON.stringify(list));
  console.log(`${features.length} quartiers prioritaires, ${tiles.size} carreaux`);
} catch (e) {
  console.warn(`::warning::Quartiers prioritaires indisponibles : ${e.message}`);
}

// À défaut, celle du site en ligne.
const lastIrve = async () => {
  const { layer } = await within(LIMIT / 15, async () => (await get(new URL('irve.json', PREVIOUS))).json());
  if (!layer) throw new Error('couche inconnue');
  return layer;
};
try {
  const layer = await within(LIMIT / 5, irve).catch(lastIrve);
  await writeFile(new URL('../data/irve.json', import.meta.url), JSON.stringify({ layer }));
  console.log(layer);
} catch (e) {
  console.warn(`::warning::Bornes de recharge : ${e.message}`);
}
