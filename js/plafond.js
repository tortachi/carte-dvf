// Communes où l'État plafonne les loyers (loi Élan, article 140), avec la page officielle des montants. Liste relevée en octobre 2026.
const IDF = 'http://www.referenceloyer.drihl.ile-de-france.developpement-durable.gouv.fr';
const ZONES = [
  [
    'https://www.gironde.gouv.fr/Actions-de-l-Etat/Amenagement-du-territoire-construction-logement/Habitat-logement/Encadrement-des-loyers-a-Bordeaux/Dispositif-d-encadrement-des-loyers',
    '33063',
  ],
  [
    'https://www.herault.gouv.fr/Actions-de-l-Etat/Amenagement-du-territoire-construction-et-logement/Habitat-et-logement/Les-politiques-de-l-habitat-dans-l-Herault/Encadrement-des-loyers/Encadrement-des-loyers',
    '34172',
  ],
  [
    'https://www.isere.gouv.fr/Actions-de-l-Etat/Amenagement-du-territoire-construction-logement-et-associations-de-proprietaires/Construction-logement/Logement/Encadrement-des-loyers/Application-de-l-encadrement-des-loyers-2026',
    '38057 38111 38150 38151* 38158 38169* 38170 38179 38185* 38516 38317* 38229 38271 38309 38382* 38421* 38474* 38485* 38486 38524 38533',
  ],
  ['https://www.lille.fr/Vivre-a-Lille/Mon-logement/L-encadrement-des-loyers', '59350'],
  [
    'https://www.pyrenees-atlantiques.gouv.fr/Actions-de-l-Etat/Logement/Encadrement-des-loyers-Zone-tendue-du-Pays-basque',
    '64009 64024 64035 64038 64065 64100 64102 64122 64125 64130 64140 64189 64249 64260 64282 64304 64317 64407 64483 64496 64540 64545 64547 64558',
  ],
  [
    'https://www.rhone.gouv.fr/Actions-de-l-Etat/Amenagement-du-territoire-urbanisme-construction-logement/Logement/Encadrement-des-loyers',
    '69123 69266',
  ],
  [`${IDF}/paris/`, '75056'],
  [`${IDF}/plaine-commune/`, '93001 93031 93039 93027 93059 93066 93070 93072 93079'],
  [`${IDF}/est-ensemble/`, '93006 93008 93010 93061 93045 93048 93053 93055 93063'],
];
// Pierrefitte-sur-Seine (93059), réunie à Saint-Denis en 2025, garde ici son ancien code : ses ventes d'avant le portent encore.
const TOWNS = new Map(ZONES.flatMap(([url, codes]) => codes.split(' ').map((c) => [c.slice(0, 5), { url, part: c.endsWith('*') }]))); // « * » : une partie de la commune seulement
/** { url, text } si les loyers peuvent être plafonnés dans cette commune, null sinon. */
export function capped(code = '') {
  const t = TOWNS.get(/^751/.test(code) ? '75056' : /^6938/.test(code) ? '69123' : code);
  return (
    (t && {
      url: t.url,
      text: `L’État fixe un loyer maximal ${t.part ? 'dans une partie de cette commune' : 'ici'} : un propriétaire ne peut pas demander plus, sauf exception. Vérifiez la règle en vigueur avant de louer.`,
    }) ??
    null
  );
}
/** Ce que le décret demande aux communes dont la côte recule. */
export const COAST =
  'La mer gagne sur la terre dans cette commune, ou pourrait le faire : l’État lui demande d’adapter ses constructions au recul de la côte. Près du rivage, demandez en mairie la carte des zones menacées avant d’acheter.';
