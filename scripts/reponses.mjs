// Réponses fixes des services publics et des fichiers récoltés, pour les parcours (scripts/parcours.mjs).
import { readFile } from 'node:fs/promises';
import { Indicators } from '../js/indicators.js';
import { criteria } from './explorer.mjs';

const example = (name) => readFile(new URL(`../test/exemples/${name}.json`, import.meta.url));
/** Critères de « Trouver ma commune », tirés des mêmes exemples. */
async function sampleCriteria() {
  const [resume, dep, buy] = (await Promise.all(['resume', 'd-2A', 'achat'].map(example))).map((b) => JSON.parse(b)),
    ind = new Indicators(resume, {});
  ind.add('d-2A', dep);
  return JSON.stringify(criteria(buy.communes.map((c) => c[1]), ind)); // prettier-ignore
}
/** Fichiers que la récolte d'un seul département ne fabrique pas. */
export const SAMPLES = {
  '/data/indicateurs/resume.json': await example('resume'),
  '/data/indicateurs/d-2A.json': await example('d-2A'),
  '/acheter/communes.json': await example('achat'),
  '/trouver/criteres.json': await sampleCriteria(),
  '/data/loyers.json': JSON.stringify({ com: { '2A004': 'X' }, zones: { X: { an: 2025, A: [8, 10, 12, 300] } } }),
  '/data/risques/2A.json': JSON.stringify({ lu: '2026-12-01', noms: ['Séisme', 'Sécheresse'], com: { '2A004': [[0], [[1, 3, 2017]]] } }),
  // Un bus d'Ajaccio à Ajaccio : 1 km en dix minutes, toutes les demi-heures.
  '/data/transports/regions.json':
    '[{"id":"essai","nom":"Corse d’essai","jour":"2027-01-12","deps":["2A"],"deps":["2A"],"cadre":[8.5,41.8,9,42.1]}]',
  '/data/transports/essai.json': JSON.stringify({ nom: 'Corse d’essai', jour: '2027-01-12', lines: ['Bus 1'], stops: [419267, 87369, 333, 0], trips: [[0, [0, 1], [0, 20], [480, 30]]] }), // prettier-ignore
  // Deux lignes, une voie ferrée et quelques points près d'Ajaccio, au format de scripts/build-reseaux.mjs.
  '/data/reseaux/electricite.json': '[[2,87000,419500,1000,0],[0,87000,419000,500,500,500,0]]',
  '/data/reseaux/trains.json': '[[0,87300,419000,100,500]]',
  '/data/reseaux/postes.json': '[[87400,419300,"Poste d’essai"]]',
  '/data/reseaux/centrales.json': '[[87369,419267,1,"Centrale d’essai"],[87500,419000,3,0]]',
  '/data/reseaux/navigation.json': '[[1,87300,419200,200,300,"Canal d’essai"]]',
  '/data/reseaux/barrages.json': '[[87450,419350,"Barrage d’essai"]]',
  '/data/reseaux/remontees.json': '[[2,87200,419100,100,100]]',
  '/data/reseaux/aeroports.json': '[[87700,419100,2,"Aéroport d’essai"]]',
  '/data/reseaux/eoliennes.json': '[[87600,419400,150]]',
  // Aucune parcelle d'Ajaccio dans cet exemple : la fiche dit « particulier ou copropriété ».
  '/data/proprios/2A/2A004.json.gz': '[2026,[[4,"COMMUNE D’AJACCIO","COM"]],{}]',
  '/data/population/2A.json': JSON.stringify({
    years: [1936, 1954, 1962, 1968, 1975, 1982, 1990, 1999, 2010, 2025],
    com: { '2A004': [25542, 28109, 33642, 43438, 49065, 54089, 58949, 52880, 65542, 76706] },
  }),
  '/data/irve.json': JSON.stringify({ layer: 'irve:essai' }),
  '/data/zfe-cadres.json': '[]',
};
/** Un exemple de chaque liste rangée par carreaux : le même dans tous les carreaux, près de la mairie d'Ajaccio. */
export const TILES = {
  equip: [['pain', 8.7351, 41.9201, '']],
  copro: [[8.7352, 41.9202, '2 cours Napoléon', 12, 20, '1961 à 1974', 1980, 'bénévole', []]],
  mobile: [['Opérateur', 8.7353, 41.9203, 5]],
  accidents: [[8.7354, 41.9204, 2023, 1]],
  lieux: [
    ['fs', 8.7355, 41.9205, 'France services', 'Mairie'],
    ['friche', 8.7356, 41.9206, 'Ancienne usine', 'sans projet'],
  ],
  velo: [[1, 8.7357, 41.9207, 8.7367, 41.9207]],
  qpv: [],
};

const address = (label, type, at) => ({
  geometry: { coordinates: at },
  properties: { label, type, city: 'Ajaccio', citycode: '2A004', context: '2A, Corse-du-Sud' },
});
/** Réponses des services publics ; ce qui n'est pas prévu ici est une panne. */
export function services(url) {
  if (url.includes('/geocodage/search')) {
    if (/q=xxx/.test(url)) return { features: [] };
    return {
      features: [address('Ajaccio', 'municipality', [8.7369, 41.9267]), address('Cours Napoléon, Ajaccio', 'street', [8.7373, 41.9225])],
    };
  }
  if (url.includes('ORTHOPHOTOS.1980-1995')) return null; // époque sans photo ici
  if (url.includes('arrondissement_municipal')) return { features: [] };
  if (url.includes('ADMINEXPRESS-COG-CARTO.LATEST%3Acommune'))
    return { features: [{ properties: { nom_officiel: 'Ajaccio', code_insee: '2A004' } }] };
  if (url.includes('zone_urba')) return { features: [{ properties: { libelle: 'UB', typezone: 'U' } }] };
  if (url.includes('assiette_sup')) return { features: [{ properties: { suptype: 'ac1' } }] };
  if (url.includes('elevation')) return { elevations: [12, 12, 12, 12, 12] };
  if (url.includes('VIGINOND')) return { features: [] };
  if (url.includes('resultats_rapport_risque'))
    return { risquesNaturels: { feuForet: { present: true, libelleStatutAdresse: 'Risque Existant' } }, risquesTechnologiques: {} };
  if (url.includes('gaspar/catnat'))
    return { total_pages: 1, data: [{ code_national_catnat: 'A1', date_debut_evt: '01/07/2003', libelle_risque_jo: 'Sécheresse' }] };
  if (url.includes('gaspar/risques')) return { data: [{ risques_detail: [{ libelle_risque_long: 'Feu de forêt' }] }] };
  if (url.includes('ligne_electrique'))
    return { features: [{ geometry: { type: 'LineString', coordinates: [[8.7, 41.9208, 3], [8.8, 41.9208, 3]] }, properties: { voltage: '225 kV' } }] }; // prettier-ignore
  if (url.includes('troncon_de_voie_ferree'))
    return { features: [{ geometry: { type: 'LineString', coordinates: [[8.7, 41.922], [8.8, 41.922]] }, properties: { nature: 'Voie ferrée principale', position_par_rapport_au_sol: '0' } }] }; // prettier-ignore
  if (url.includes('poste_de_transformation') || /epuration|d%2525puration/.test(url)) return { features: [] };
  if (url.includes('LAYERS=CANALISATIONS') && url.includes('GetFeatureInfo'))
    return { features: [{ properties: { cat_fluide: 'Gaz naturel', transporteur: 'Exploitant d’essai' } }] };
  // Une maison de 10 m au point visé, une tour de 40 m à une vingtaine de mètres au sud.
  if (url.includes('altitude_minimale')) {
    const block = (x, y, hauteur) => ({
      geometry: { type: 'Polygon', coordinates: [[[x, y], [x + 0.0002, y], [x + 0.0002, y + 0.00015], [x, y + 0.00015], [x, y]]] }, // prettier-ignore
      properties: { hauteur, altitude_minimale_sol: 12 },
    });
    return { features: [block(8.7349, 41.92, 10), block(8.7349, 41.9197, 40)] };
  }
  if (/bdtopo|irve/i.test(url) && url.includes('/wfs')) {
    const properties = {
        toponyme: 'Lieu d’essai',
        nature: 'Hôpital',
        puissance_nominale: 22,
        date_d_apparition: '1965-01-01',
        nombre_de_logements: 12,
      },
      geometry = url.includes('batiment')
        ? { type: 'Polygon', coordinates: [[[8, 41], [9, 41], [9, 42], [8, 42], [8, 41]]] } // prettier-ignore
        : { type: 'Point', coordinates: [8.7358, 41.9208] };
    return { features: [{ type: 'Feature', geometry, properties }] };
  }
  if (url.includes('carreaux_200m')) return { features: [{ properties: { ind_snv_div_ind: 21000, ind: 80, men_prop_div_men: 40 } }] };
  if (url.includes('/geocodage/reverse'))
    return { features: [{ properties: { citycode: '2A004', street: 'Cours Napoléon', housenumber: '2', distance: 5 } }] };
  if (url.includes('carte-scolaire'))
    return {
      results: [
        { type_et_libelle: 'CRS NAPOLEON', n_de_voie_debut: 1, n_de_voie_fin: 99, parite: 'PI', code_rne: 'COL1', secteur_unique: 'N' },
      ],
    };
  if (url.includes('annuaire-education')) {
    const school = (uai, nom, type) => ({
        uai,
        nom,
        type,
        statut: 'Public',
        nom_etablissement: nom,
        type_etablissement: type,
        position: { lon: 8.736, lat: 41.921 },
      }),
      list = [school('ECO1', 'École du Port', 'Ecole'), school('COL1', 'Collège Fesch', 'Collège')];
    return url.includes('/exports/') ? list : { results: list };
  }
  if (url.includes('fr-en-ips')) return { results: [{ uai: 'COL1', ips: '101.4', rentree_scolaire: '2024-2025' }] };
  if (url.includes('valeur-ajoutee-colleges')) return { results: [{ uai: 'COL1', an: '2025', n: 90, taux: 88, va: 2 }] };
  if (url.includes('resultat-des-lycees')) return { results: [] };
  if (url.includes('isochrone'))
    return { geometry: { type: 'Polygon', coordinates: [[[8.73, 41.91], [8.75, 41.91], [8.75, 41.93], [8.73, 41.93], [8.73, 41.91]]] } }; // prettier-ignore
  if (url.includes('dpe03existant/values_agg') && url.includes('cout_total'))
    return { aggs: [['C', 1200], ['F', 3600]].map(([value, metric]) => ({ value, total: 40, metric, surface_habitable_logement_avg: 100 })) }; // prettier-ignore
  if (url.includes('dpe03existant')) {
    const dpe = (letter, at) => ({
      etiquette_dpe: letter,
      _geopoint: at,
      adresse_ban: `1 rue ${letter}`,
      type_batiment: 'appartement',
      surface_habitable_logement: 50,
      date_etablissement_dpe: '2025-01-10',
    });
    return {
      total: 4,
      results: [dpe('C', '41.92,8.735'), dpe('D', '41.9201,8.7351'), dpe('D', '41.9202,8.7352'), dpe('G', '41.9203,8.7353')],
    };
  }
}
