// Écoles proches d'une parcelle et collèges de secteur : copie locale si elle existe, sinon Éducation nationale en direct.
import { distance, tilesIn } from './core.js';
import { eduUrl, GEO, json, tileLists } from './acces.js';
import { first } from './copie.js';
import { keyword, sectorOf } from './immeuble.js';
import { plural } from './ui.js';

const PLACE =
  'identifiant_de_l_etablissement as uai,nom_etablissement as nom,type_etablissement as type,statut_public_prive as statut,position';
const versus = (v) =>
  typeof v !== 'number'
    ? ''
    : Math.abs(v) < 1
      ? ', comme attendu'
      : `, ${plural(Math.abs(v), 'point')} ${v > 0 ? 'au-dessus' : 'au-dessous'} de l’attendu`;
const examText = (exam, year, rate, gap) => `${exam} ${String(year).slice(0, 4)} : ${Math.round(rate)} % de réussite${versus(gap)}`;

/** L'adresse vient de l'IGN, le découpage de la carte scolaire. « rows » : tronçons d'une commune, pour une rue. */
async function sector([lon, lat], rows) {
  const p = (await json(`${GEO}/geocodage/reverse?index=address&limit=1&lon=${lon}&lat=${lat}`)).features[0]?.properties;
  if (!p?.citycode || p.distance > 200) return [];
  const road = p.street || p.name || '';
  return sectorOf(await rows(p.citycode, road), road, p.housenumber);
}
/** Les plus proches de chaque type, puis les collèges de secteur plus éloignés. */
async function choose(list, mine, find) {
  list.sort((a, b) => a.d - b.d);
  const near = [
    ['Ecole', 3],
    ['Collège', 2],
    ['Lycée', 2],
  ].flatMap(([t, n]) => list.filter((r) => r.type === t).slice(0, n));
  const far = (mine || []).filter((u) => !near.some((r) => r.uai === u));
  if (far.length) near.push(...(await find(far).catch(() => [])));
  return { near, mine };
}

/* ---------- En direct ---------- */
const liveSector = async (commune, road) => {
  const word = keyword(road).replace(/\W/g, '');
  const { results } = await json(
    eduUrl(
      'fr-en-carte-scolaire-colleges-publics',
      `code_insee="${commune}" and (secteur_unique="O"${word ? ` or search(type_et_libelle,"${word}")` : ''})`,
      'type_et_libelle,n_de_voie_debut,n_de_voie_fin,parite,code_rne,secteur_unique',
    ),
  );
  return results;
};
/** Réussite au brevet et au bac, session la plus récente : Map(établissement → texte). */
async function exams(ids) {
  const out = new Map(),
    get = async (set, year, exam, n, rate, gap) => {
      const r = await json(
        eduUrl(set, `uai in (${ids})`, `uai,${year} as an,${n} as n,${rate} as taux,${gap} as va`) +
          `&order_by=${encodeURIComponent(`${year} desc`)}`,
      ).catch(() => ({ results: [] }));
      for (const x of r.results) if (!out.has(x.uai) && x.taux !== null && x.n >= 10) out.set(x.uai, examText(exam, x.an, x.taux, x.va));
    };
  await Promise.all([
    get(
      'fr-en-indicateurs-valeur-ajoutee-colleges',
      'session',
      'brevet',
      'nb_candidats_g',
      'taux_de_reussite_g',
      'va_du_taux_de_reussite_g',
    ),
    get('fr-en-indicateurs-de-resultat-des-lycees-gt_v2', 'annee', 'bac', 'presents_total', 'taux_reu_total', 'va_reu_total'),
  ]);
  return out;
}
async function live(at) {
  const zone = sector(at, liveSector).catch(() => null),
    placed = ({ results }) => results.filter((r) => r.position).map((r) => ({ ...r, d: distance(...at, r.position.lon, r.position.lat) }));
  const list = placed(
    await json(
      eduUrl(
        'fr-en-annuaire-education',
        `within_distance(position,geom'POINT(${at[0]} ${at[1]})',5km) and etat="OUVERT" and type_etablissement in ("Ecole","Collège","Lycée")`,
        PLACE,
      ) + `&order_by=${encodeURIComponent(`distance(position,geom'POINT(${at[0]} ${at[1]})')`)}`,
    ),
  );
  const { near, mine } = await choose(list, await zone, async (ids) =>
    placed(
      await json(eduUrl('fr-en-annuaire-education', `identifiant_de_l_etablissement in (${ids.map((u) => `"${u}"`).join(',')})`, PLACE)),
    ).filter((r) => r.type === 'Collège'),
  );
  if (!near.length) return { near, mine };
  const ips = new Map(),
    ids = near.map((r) => `"${r.uai}"`).join(',');
  const [marks] = await Promise.all([
    exams(ids),
    ...['fr-en-ips-ecoles-ap2022', 'fr-en-ips-colleges-ap2023'].map(async (set) => {
      // L'indice social est un complément : son absence n'empêche pas d'afficher la liste.
      const r = await json(eduUrl(set, `uai in (${ids})`, 'uai,ips,rentree_scolaire')).catch(() => ({ results: [] }));
      for (const x of r.results) {
        const o = ips.get(x.uai);
        if (!o || x.rentree_scolaire > o.y) ips.set(x.uai, { y: x.rentree_scolaire, v: Math.round(+x.ips) });
      }
    }),
  ]);
  return { near: near.map((r) => ({ ...r, ips: ips.get(r.uai)?.v, exam: marks.get(r.uai) })), mine };
}

/* ---------- Copie locale ---------- */
const school = ([uai, nom, type, statut, lon, lat, ips, exam], at) => ({
  uai,
  nom,
  type,
  statut,
  at: [lon, lat],
  ips,
  exam: exam && examText(...exam),
  d: distance(...at, lon, lat),
});
/** Écoles d'un cadre, pour la carte. */
export const kept = async (box) =>
  (await tileLists('copie/ecoles', tilesIn(box)))
    .flat()
    .filter(([, , , , x, y]) => x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3]);
async function local(at) {
  const box = [at[0] - 0.08, at[1] - 0.046, at[0] + 0.08, at[1] + 0.046]; // un peu plus de 5 km
  let colleges = {};
  const zone = sector(at, async (commune) => {
    const f = await json(`data/copie/ecoles/secteur-${commune.slice(0, commune.startsWith('97') ? 3 : 2)}.json`);
    colleges = f.colleges;
    return (f.communes[commune] || []).map(([type_et_libelle, n_de_voie_debut, n_de_voie_fin, parite, code_rne, secteur_unique]) => ({
      type_et_libelle,
      n_de_voie_debut,
      n_de_voie_fin,
      parite,
      code_rne,
      secteur_unique,
    }));
  }).catch(() => null);
  const list = (await kept(box)).map((r) => school(r, at)).filter((r) => r.d <= 5000);
  return choose(list, await zone, async (ids) => ids.filter((u) => colleges[u]).map((u) => school(colleges[u], at)));
}
/** { near : établissements à montrer, mine : codes des collèges de secteur ou null }. */
export const schoolsAround = (at) =>
  first(
    'ecoles',
    () => local(at),
    () => live(at),
  );
