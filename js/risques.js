// Risques connus à une adresse et catastrophes passées, lus chez Géorisques.
import * as points from './points.js';
import { store } from './memoire.js';
import { addressAt, json, wfsBox } from './acces.js';
import { toLine } from './autour.js';
import { disasters, townRisks, wholeCity } from './catnat.js';
import { dangers, disasterName, inSentence } from './dangers.js';
import { depOf } from './pages.js';
import { day, h, n0, plural } from './ui.js';

const API = 'https://www.georisques.gouv.fr/api/v1';
/** Le service est parfois en maintenance une fois sur deux : on insiste un peu. */
export async function insist(url, tries = 4, wait = 700) {
  for (let i = 1; ; i++)
    try {
      return await json(url, undefined, false);
    } catch (e) {
      if (i === tries) throw e;
      await new Promise((ok) => setTimeout(ok, wait));
    }
}
const HELD = 40, // réponses gardées, les plus récentes
  OLD = 180 * 864e5; // au-delà de six mois, une réponse ne sert plus
/** Lit une réponse, et la garde sur l'appareil. Si le service échoue, rend la dernière bonne : [réponse, date de lecture ou null]. */
export async function lastGood(key, ask) {
  const others = () => store.get('risques').filter((x) => x.k !== key),
    old = store.get('risques').find((x) => x.k === key && Date.now() - x.t < OLD);
  try {
    const d = await ask(old ? 2 : 4); // une copie en réserve : inutile d'insister autant
    store.set('risques', [{ k: key, t: Date.now(), d }, ...others()].slice(0, HELD));
    return [d, null];
  } catch (e) {
    if (old) return [old.d, old.t];
    throw e;
  }
}
// Mêmes noms que pour la commune (js/dangers.js).
const NAMES = {
  risqueCotier: 'Submersion par la mer',
  mouvementTerrain: 'Mouvement de terrain',
  radon: 'Radon (gaz du sous-sol)',
  cyclone: 'Cyclone',
  nucleaire: 'Site nucléaire',
  risqueMinier: 'Anciennes mines',
  retraitGonflementArgile: 'Sols argileux (fissures possibles)',
  feuForet: 'Feu de forêt',
  reculTraitCote: 'Recul de la côte',
  eruptionVolcanique: 'Volcan',
  icpe: 'Usine ou installation classée à proximité',
  canalisationsMatieresDangereuses: 'Canalisation de gaz ou de produits dangereux à proximité',
  pollutionSols: 'Site ou sol pollué à proximité',
};
/** Trie le rapport : ce qui touche l'adresse, et ce qui n'est signalé que pour la commune. */
export function sortRisks(report) {
  const here = [],
    town = [];
  for (const [k, r] of Object.entries({ ...report.risquesNaturels, ...report.risquesTechnologiques })) {
    if (!r?.present) continue;
    const name = NAMES[k] ?? r.libelle,
      status = r.libelleStatutAdresse || '',
      level = status.split(' - ')[1] ?? '';
    if (/^Risque (Existant|Concern)/.test(status)) here.push({ name, level });
    else if (!/^Risque non Concern/.test(status)) town.push({ name });
  }
  const rank = (r) => ['fort', 'important', 'modéré', 'moyen', '', 'faible', 'très faible'].indexOf(r.level);
  return { here: here.sort((a, b) => rank(a) - rank(b)), town };
}
const list = (items) =>
  h(
    'ul',
    {},
    items.map((t) => h('li', {}, t)),
  );
const files = new Map();
/** Risques de la commune lus d'avance à la publication (scripts/build-risques.mjs) ; rien si le fichier manque. */
async function prepared(code) {
  const d = depOf(code);
  if (!files.has(d)) files.set(d, json(`data/risques/${d}.json`));
  try {
    return townRisks(await files.get(d), code) ?? null;
  } catch {
    files.delete(d);
    return null;
  }
}
async function past(code, tries) {
  const rows = [];
  for (let page = 1, last = 1; page <= last && page <= 5; page++) {
    const d = await insist(`${API}/gaspar/catnat?code_insee=${code}&page_size=100&page=${page}`, tries);
    rows.push(...d.data);
    last = d.total_pages;
  }
  return disasters(rows);
}
/** Ligne à haute tension la plus proche, à moins de 500 m : [mètres, tension]. */
async function powerLine([x, y]) {
  const d = 0.0045,
    near = await wfsBox(
      'BDTOPO_V3:ligne_electrique',
      [x - d * 1.5, y - d, x + d * 1.5, y + d],
      '',
      'geometrie',
      undefined,
      'geometrie,voltage',
    );
  let best = null;
  for (const f of near)
    for (const l of f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates) {
      const m = toLine(
        [x, y],
        l.flatMap((p) => p.slice(0, 2)),
      );
      if (m <= 500 && (!best || m < best[0])) best = [m, f.properties.voltage];
    }
  return best;
}
const PATIENCE = 1200; // au-delà, les risques de la commune s'affichent sans attendre ceux de l'adresse
/** « early » reçoit une première version de la rubrique si le rapport à l'adresse tarde. */
export async function officialRisks(at, id, mark = () => {}, early = () => {}) {
  const where = `latlon=${at[0].toFixed(5)},${at[1].toFixed(5)}`,
    known = id && /^[\dAB]{5}/.test(id) ? Promise.resolve(id.slice(0, 5)) : null,
    code = (known ?? addressAt(at).then((p) => p?.citycode)).then((c) => c && wholeCity(c)).catch(() => null);
  let since = Infinity; // date de la plus ancienne réponse reprise de l'appareil
  const read = (key, ask) =>
    lastGood(key, ask).then(([d, t]) => {
      if (t) since = Math.min(since, t);
      return d;
    });
  const town = code.then((c) => c && prepared(c)),
    // Sans fichier préparé, la commune est demandée au service, comme l'adresse.
    live = (ask) => Promise.all([code, town]).then(([c, ready]) => c && !ready && ask(c));
  let settled = false;
  Promise.all([town, new Promise((ok) => setTimeout(ok, PATIENCE))]).then(
    ([ready]) => ready && !settled && early(section({ ready, declared: ready.risks, catnat: ready.disasters, pending: true })),
  );
  const [report, ready, declaredLive, catnatLive, line] = await Promise.all([
    read(where, (tries) => insist(`${API}/resultats_rapport_risque?${where}`, tries).then(sortRisks)).catch(() => null),
    town,
    live((c) =>
      read(`c${c}`, async (tries) => {
        const d = await insist(`${API}/gaspar/risques?code_insee=${c}`, tries);
        return [...new Set((d.data[0]?.risques_detail ?? []).map((r) => r.libelle_risque_long))];
      }),
    ).catch(() => null),
    live((c) => read(`n${c}`, (tries) => past(c, tries))).catch(() => null),
    powerLine(at).catch(() => undefined),
  ]);
  settled = true;
  const declared = ready ? ready.risks : declaredLive,
    catnat = ready ? ready.disasters : catnatLive;
  if (!report && !declared && !catnat) throw new Error('Géorisques ne répond pas');
  mark(points.risks(report, line), !!report && line !== undefined, since < Infinity || catnat === null);
  return section({ report, ready, declared, catnat, since, line });
}
/** Contenu de la rubrique : [résumé, …lignes]. « pending » : le rapport à l'adresse n'est pas encore arrivé. */
export function section({ report = null, ready, declared, catnat, since = Infinity, line, pending = false }) {
  const total = catnat?.reduce((s, x) => s + x[1], 0);
  return [
    report
      ? report.here.length
        ? plural(report.here.length, 'risque connu', 'risques connus')
        : 'aucun connu à l’adresse'
      : declared?.length
        ? `${plural(dangers(declared).length, 'risque')} dans la commune`
        : 'par commune seulement',
    report && [
      h('p', {}, h('b', {}, report.here.length ? 'À cette adresse' : 'Aucun risque connu à cette adresse précise.')),
      report.here.length > 0 && list(report.here.map((r) => r.name + (r.level ? ` : ${r.level}` : ''))),
      report.town.length > 0 &&
        h('p', {}, `Signalés dans la commune, sans précision pour l’adresse : ${inSentence(report.town.map((r) => r.name))}.`),
    ],
    !report && [
      h(
        'p',
        pending ? { role: 'status' } : {},
        pending ? 'Le détail à cette adresse est demandé…' : 'Le rapport à l’adresse ne répond pas en ce moment.',
      ),
      declared &&
        h(
          'p',
          {},
          declared.length
            ? `Risques recensés dans la commune : ${inSentence(dangers(declared))}.`
            : 'La base nationale ne dit rien des risques de cette commune.',
        ),
    ],
    catnat &&
      h(
        'p',
        {},
        h(
          'b',
          {},
          total
            ? `${plural(total, 'catastrophe naturelle reconnue', 'catastrophes naturelles reconnues')} dans la commune`
            : 'Aucune catastrophe naturelle enregistrée pour la commune.',
        ),
      ),
    total > 0 &&
      list(catnat.slice(0, 6).map(([k, n, last]) => `${disasterName(k)} : ${n}${last ? `, la dernière en ${last.slice(0, 4)}` : ''}`)),
    since < Infinity &&
      h(
        'p',
        {},
        `Géorisques ne répond pas en ce moment : réponse du ${day(new Date(since).toLocaleDateString('sv-SE'))}, gardée sur cet appareil.`,
      ),
    catnat === null && h('p', {}, 'La liste des catastrophes naturelles ne répond pas.'),
    ready && h('p', { class: 'src' }, `Commune : base GASPAR de Géorisques, lue le ${day(ready.date)}.`),
    line &&
      h(
        'p',
        {},
        h('b', {}, `Ligne électrique aérienne à ${n0(Math.round(line[0] / 10) * 10)}\u00a0m`),
        /kV/.test(line[1] || '') ? ` (${line[1].replace(' ', '\u00a0')}).` : '.',
      ),
    line === null && h('p', {}, 'Aucune ligne électrique à haute tension à moins de 500 m.'),
    h(
      'p',
      { class: 'note' },
      `Un risque absent de cette liste peut exister. Le vendeur doit remettre un état des risques de moins de six mois. Consulté le ${day(new Date().toLocaleDateString('sv-SE'))}.`,
    ),
    h(
      'p',
      {},
      h(
        'a',
        { href: 'https://www.georisques.gouv.fr/', target: '_blank', rel: 'noopener noreferrer' },
        'Obtenir le rapport complet sur Géorisques',
      ),
    ),
  ]
    .flat()
    .filter(Boolean);
}
