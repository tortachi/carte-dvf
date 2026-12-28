// Écrit data/risques/{département}.json : risques recensés et catastrophes naturelles reconnues dans chaque commune (base GASPAR).
// Géorisques répond mal certains jours : lus d'avance, ces chiffres s'affichent même quand il est en panne.
// Usage : node scripts/build-risques.mjs [33 75 …]
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { disasters } from '../js/catnat.js';
import { LIMIT, page, request, within } from './editions.mjs';

const API = 'https://www.georisques.gouv.fr/api/v1/gaspar/',
  LOT = 20, // communes par question, maximum du service
  ROWS = 1000, // lignes par page, maximum du service
  AT_ONCE = 5,
  ROUNDS = 12; // passages sur les lots en échec
/** Fusions sans commune déléguée, absentes de la liste officielle : Ciel (Verdun-Ciel), Saint-Gervais-en-Belin (Laigné-Saint-Gervais). */
const FUSIONS = [
  ['71131', '71566'],
  ['72287', '72155'],
];
/** Écrit ici : relire toute la France à chaque retouche de js/pages.js prendrait dix minutes. */
const depOf = (code) => code.slice(0, code.startsWith('97') ? 3 : 2);
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** Toutes les lignes d'un lot de communes. */
async function lines(kind, codes) {
  const out = [];
  for (let n = 1, last = 1; n <= last; n++) {
    const r = await request(`${API}${kind}?code_insee=${codes.join(',')}&page_size=${ROWS}&page=${n}`);
    if (!r.ok || r.redirected) throw new Error(`HTTP ${r.status}`);
    const d = await r.json();
    if (d.response_code !== 200) throw new Error(d.message || `réponse ${d.response_code}`);
    out.push(...(d.data ?? []));
    last = d.total_pages;
  }
  return out;
}
/** Un fichier de département : les noms sont écrits une fois, puis cités par leur rang.
 *  « former » : ancienne commune → [code, nom] de la commune nouvelle. Ses risques ne sont plus suivis que là ; ses catastrophes restent à son ancien code. */
export function pack(codes, risks, orders, today, former = new Map()) {
  const noms = [],
    rank = (t) => (noms.includes(t) ? noms.indexOf(t) : noms.push(t) - 1),
    com = {};
  for (const c of codes) {
    const now = former.get(c),
      // Une commune nouvelle encore absente de la base reprend l'histoire de ses anciennes communes.
      past = orders.get(c) ?? [...former].flatMap(([old, [code]]) => (code === c ? (orders.get(old) ?? []) : []));
    com[c] = [
      [...new Set(risks.get(c) ?? risks.get(now?.[0]) ?? [])].map(rank),
      disasters(past).map(([t, n, last]) => [rank(t), n, +last.slice(0, 4)]),
      ...(now ? [now[1]] : []),
    ];
  }
  return { lu: today, noms, com };
}
async function main() {
  const only = process.argv.slice(2),
    out = fileURLToPath(new URL('../data/risques', import.meta.url)),
    read = async (what) => (await page(`https://geo.api.gouv.fr/${what}`)).json(),
    names = new Map((await read('communes?fields=code,nom&format=json')).map((c) => [c.code, c.nom])),
    // Les ventes d'avant une fusion portent encore l'ancien code.
    former = new Map(
      (await read('communes_associees_deleguees?fields=code,chefLieu'))
        .map((c) => [c.code, c.chefLieu])
        .concat(FUSIONS)
        .filter(([old, now]) => !names.has(old) && names.has(now))
        .map(([old, now]) => [old, [now, names.get(now)]]),
    ),
    codes = [...names.keys(), ...former.keys()].filter((c) => !only.length || only.includes(depOf(c))).sort();
  if (codes.length < (only.length ? 1 : 34000)) throw new Error(`${codes.length} communes seulement`);
  const risks = new Map(),
    orders = new Map(),
    put = (map, code, x) => (map.has(code) ? map.get(code).push(x) : map.set(code, [x]));
  let todo = [];
  for (let i = 0; i < codes.length; i += LOT) for (const kind of ['risques', 'catnat']) todo.push([kind, codes.slice(i, i + LOT)]);
  await within(LIMIT / 2, async () => {
    for (let round = 1; todo.length; round++) {
      const queue = todo;
      todo = [];
      let why = '';
      await Promise.all(
        Array.from({ length: AT_ONCE }, async () => {
          while (queue.length) {
            const [kind, lot] = queue.pop();
            try {
              for (const x of await lines(kind, lot))
                if (kind === 'catnat') put(orders, x.code_insee, x);
                else for (const r of x.risques_detail ?? []) put(risks, x.code_insee, r.libelle_risque_long);
            } catch (e) {
              why = e.message;
              todo.push([kind, lot]);
            }
          }
        }),
      );
      if (!todo.length) break;
      console.log(`Passage ${round} : ${todo.length} lots sans réponse (${why})`);
      if (round === ROUNDS) throw new Error(`Géorisques : ${todo.length} lots sans réponse`);
      await pause(5000 * round);
    }
  });
  // Une base vide ne doit pas passer pour l'absence de risque.
  if (orders.size < codes.length * 0.8) throw new Error(`Catastrophes naturelles : ${orders.size} communes seulement`);
  await rm(`${out}.neuf`, { recursive: true, force: true });
  await mkdir(`${out}.neuf`, { recursive: true });
  const by = new Map();
  for (const c of codes) put(by, depOf(c), c);
  const today = new Date().toISOString().slice(0, 10);
  let bytes = 0;
  for (const [d, own] of by) {
    const text = JSON.stringify(pack(own, risks, orders, today, former));
    bytes += text.length;
    await writeFile(`${out}.neuf/${d}.json`, text);
  }
  await rm(out, { recursive: true, force: true });
  await rename(`${out}.neuf`, out);
  console.log(`${codes.length} communes, ${by.size} départements, ${(bytes / 1e6).toFixed(1)} Mo`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
