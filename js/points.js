// « En bref » : ce qu'un acheteur doit vérifier à une adresse, et ce qui y est pratique. Des règles simples, sur des faits seulement.
// Le niveau de vie, le quartier et l'indice social des écoles n'y entrent pas : ils décrivent des habitants, pas un logement.
import { n0, plural } from './ui.js';

const see = (text) => ({ see: true, text }),
  good = (text) => ({ see: false, text });
const meters = (d) => `${n0(Math.max(10, Math.round(d / 10) * 10))}\u00a0m`;

/** « report » : rapport trié de Géorisques, ou null ; « line » : [mètres, tension] ou rien. */
export const risks = (report, line) => [
  // Un niveau faible, ou un radon modéré, est très courant : le détail reste dans la rubrique.
  ...(report?.here ?? [])
    .filter((r) => !/faible/.test(r.level) && !(/^Radon/.test(r.name) && r.level === 'modéré'))
    .slice(0, 4)
    .map((r) => see(r.name + (r.level ? ` : ${r.level}` : ''))),
  ...(line && line[0] <= 200 ? [see(`Ligne électrique aérienne à ${meters(line[0])}`)] : []),
];
export const water = (flooded, plan) => [
  ...(flooded ? [see('Terrain en zone inondable')] : []),
  ...(plan ? [see('Plan de prévention des risques : lisez ses règles')] : []),
];
/** « types » : types de zone du plan d'urbanisme ; « rules » : codes des servitudes. */
export const planning = (types, rules) => [
  ...(types.some((t) => /^(A|N)/.test(t) && !/^AU/.test(t)) ? [see('Zone agricole ou naturelle : agrandir y est très limité')] : []),
  ...(types.includes('secteur 03') ? [see('Terrain fermé à la construction, sauf exceptions')] : []),
  ...(types.includes('AUs') ? [see('Zone fermée à la construction pour l’instant')] : []),
  ...(rules.has('ac1') || rules.has('ac4') ? [see('Secteur protégé : travaux extérieurs soumis à avis')] : []),
];
/** Part de logements classés F ou G autour, si elle repose sur assez de diagnostics. */
export const energy = (share, n) =>
  n < 20
    ? []
    : share >= 0.35
      ? [see(`${Math.round(share * 100)} % de passoires énergétiques autour (classes F et G) : regardez le diagnostic`)]
      : share <= 0.08
        ? [good('Peu de passoires énergétiques autour (classes F et G)')]
        : [];
/** Diagnostics obligatoires à la vente : plomb avant 1949, amiante pour un permis d'avant juillet 1997. */
export const building = (year, shared) => [
  ...(year && year < 1949
    ? [see(`Bâtiment d’avant 1949 : lisez les diagnostics plomb et amiante`)]
    : year && year <= 1997
      ? [see('Bâtiment d’avant 1998 : lisez le diagnostic amiante')]
      : []),
  ...(shared ? [see('Copropriété : demandez les charges et les derniers procès-verbaux')] : []),
];
export const school = (near) => {
  const s = near.find((r) => r.type === 'Ecole' && r.d <= 800);
  return s ? [good(`École à ${meters(s.d)}`)] : [];
};
export const services = (close, all) =>
  close >= 6
    ? [good(`${close} services du quotidien sur ${all} à moins de 1 km`)]
    : close <= 1
      ? [see('Presque aucun commerce ou service à moins de 1 km')]
      : [];
/** « hits » : [légers, avec hospitalisé, mortels] ou null ; « path » : distance d'une piste cyclable. */
export const streets = (hits, path) => {
  const n = hits ? hits[0] + hits[1] + hits[2] : null;
  return [
    ...(n >= 10 || hits?.[2] ? [see(`${plural(n, 'accident')} avec blessé à moins de 200 m`)] : []),
    ...(n === 0 ? [good('Aucun accident avec blessé recensé à moins de 200 m')] : []),
    ...(path <= 500 ? [good(`Piste cyclable à ${meters(path)}`)] : []),
  ];
};
/** Distances en mètres, ou rien : voie où les trains passent à l'air libre, poste électrique, station d'épuration. */
export const networks = ({ train, post, plant }) => [
  ...(train != null && train <= 300 ? [see(`Voie ferrée à ${meters(train)} : écoutez passer les trains`)] : []),
  ...(post != null && post <= 100 ? [see(`Poste électrique à ${meters(post)}`)] : []),
  ...(plant != null && plant <= 500 ? [see(`Station d’épuration à ${meters(plant)} : des odeurs sont possibles`)] : []),
];
export const fields = (crops, waste) => [
  ...(crops ? [see('Cultures à moins de 150 m')] : []),
  ...(waste <= 200 ? [see(`Friche à ${meters(waste)} : un projet peut y voir le jour`)] : []),
];
/** « 3 points à vérifier et 2 points forts ». */
export function headline(points) {
  const a = points.filter((p) => p.see).length,
    b = points.length - a;
  return (
    [a && plural(a, 'point à vérifier', 'points à vérifier'), b && plural(b, 'point fort', 'points forts')].filter(Boolean).join(' et ') ||
    'Rien de particulier dans les données lues'
  );
}
