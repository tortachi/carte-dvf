// Couches publiques de la carte et leurs points lus en direct.
import { boxOf, tilesIn } from './core.js';
import {
  ADEME,
  cap,
  coproText,
  coproTiles,
  DPE,
  DPE_FIELDS,
  eduUrl,
  equipment,
  GEO,
  json,
  lanes,
  latlon,
  managerText,
  SCHOOL,
  tileLists,
  wfsBox,
} from './acces.js';
import { first } from './copie.js';
import { EQUIP } from './equip.js';
import { GRAVITY, LANES, LIEUX } from './autour.js';
import { m2, n0, plural } from './ui.js';

const wms = (l) =>
  `${GEO}/wms-v/ows?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${l}&STYLES=&CRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=512&HEIGHT=512&FORMAT=image/png&TRANSPARENT=true`;
const wmts = (l, style = 'normal', set = 'PM_6_16', format = 'png') =>
  `${GEO}/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${l}&STYLE=${style}&TILEMATRIXSET=${set}&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/${format}`;
const insee = (l) => ({
  solid: true,
  tiles: wmts(`INSEE.FILOSOFI.${l}.SECRET`, 'INSEE'),
  min: 10,
  max: 16,
  opacity: 0.6,
  image: `${GEO}/annexes/ressources/legendes/INSEE.FILOSOFI.${l}-tot-legend-2017.png`,
});

// Équipements de la BD TOPO : catégorie IGN, lettre, couleur, natures retenues.
const PLACES = {
  sante: { cat: 'Santé', text: 'H', color: '#b3261e' },
  sport: { cat: 'Sport', text: 'S', color: '#0b7a5c' },
  culture: {
    cat: 'Culture et loisirs',
    text: 'C',
    color: '#7a3fb0',
    only: [
      'Musée',
      'Salle de spectacle ou conférence',
      'Centre de documentation',
      'Monument',
      'Ecomusée',
      'Parc de loisirs',
      'Parc zoologique',
    ],
  },
};
// Le nom de cette couche IGN change à chaque édition : la publication note le dernier.
let irve = null;
const irveLayer = () =>
  (irve ??= json('data/irve.json')
    .then((d) => d.layer)
    .catch((e) => {
      irve = null;
      throw e;
    }));

export const LAYERS = [
  {
    id: 'dpe',
    group: 'Logement et énergie',
    label: 'Diagnostics énergétiques',
    live: true,
    min: 15,
    key: Object.entries(DPE).map(([k, c]) => [c, k]),
    hint: 'Les 1 500 plus récents du cadre.',
  },
  {
    id: 'solaire',
    group: 'Logement et énergie',
    label: 'Potentiel solaire des toits',
    solid: true,
    tiles: wmts('CADASTRES.SOLAIRES.DETAILLES', 'CADASTRES.SOLAIRES.DETAILLES', 'PM_6_18'),
    min: 15,
    max: 18,
    opacity: 0.8,
    image: `${GEO}/annexes/ressources/legendes/ENR/CADASTRES.SOLAIRES.DETAILLES-legend.png`,
  },
  {
    id: 'copro',
    group: 'Logement et énergie',
    label: 'Copropriétés',
    live: true,
    min: 16.5,
    key: [['#6b4a1f', 'Copropriété immatriculée']],
  },
  {
    id: 'chaleur',
    group: 'Logement et énergie',
    label: 'Réseaux de chaleur',
    tiles: wmts('SITE.PRODUCTION.CHALEUR.RCF.LINEAIRE', 'SITE.PRODUCTION.CHALEUR.RCF.LINEAIRE', 'PM_6_18'),
    min: 10,
    max: 18,
    opacity: 0.9,
    key: [
      ['#b50d12', 'Réseau de chaleur'],
      ['#3c93e0', 'Réseau de froid'],
    ],
  },
  {
    id: 'plu',
    group: 'Urbanisme et patrimoine',
    label: 'Zones du plan d’urbanisme',
    solid: true,
    tiles: wms('zone_secteur'),
    size: 512,
    min: 12,
    max: 19,
    opacity: 0.45,
    key: [
      ['#e60000', 'Urbaine (U)'],
      ['#ff6565', 'À urbaniser (AU)'],
      ['#ffff00', 'Agricole (A)'],
      ['#56aa02', 'Naturelle (N)'],
    ],
  },
  {
    id: 'mh',
    group: 'Urbanisme et patrimoine',
    label: 'Abords des monuments historiques',
    tiles: wms('monument_historique'),
    size: 512,
    min: 12,
    max: 19,
    opacity: 0.55,
    key: [['#ff8000', 'Avis des Bâtiments de France requis']],
  },
  {
    id: 'patri',
    group: 'Urbanisme et patrimoine',
    label: 'Sites patrimoniaux remarquables',
    tiles: wms('patrimoine_architectural'),
    size: 512,
    min: 12,
    max: 19,
    opacity: 0.6,
    key: [['#ff8000', 'Périmètre protégé']],
  },
  {
    id: 'commerces',
    group: 'Vie quotidienne',
    label: 'Commerces et cabinets médicaux',
    live: true,
    min: 14,
    key: Object.values(EQUIP).map((e) => [e.color, e.label]),
  },
  {
    id: 'ecoles',
    group: 'Vie quotidienne',
    label: 'Écoles, collèges et lycées',
    live: true,
    min: 12.5,
    key: [
      [SCHOOL.Ecole, 'École'],
      [SCHOOL.Collège, 'Collège'],
      [SCHOOL.Lycée, 'Lycée'],
    ],
  },
  {
    id: 'gares',
    group: 'Vie quotidienne',
    label: 'Gares, métros et trams',
    tiles: wmts('stations_transports_commun_france', 'normal', 'PM_4_15'),
    min: 9,
    max: 15,
    opacity: 1,
    key: [['#f56e14', 'Station']],
  },
  {
    id: 'passagers',
    group: 'Vie quotidienne',
    label: 'Fréquentation des gares',
    tiles: wms('Frequentation-gares-ferroviaires'),
    size: 512,
    min: 7,
    max: 19,
    opacity: 0.9,
    key: [['#8b0014', 'Plus le point est gros, plus la gare a de voyageurs (2024)']],
  },
  {
    id: 'mobile',
    group: 'Vie quotidienne',
    label: 'Antennes mobiles',
    live: true,
    min: 13,
    key: [
      ['#4a2f8f', '5G'],
      ['#8a7fb0', '4G'],
    ],
  },
  {
    id: 'bus',
    group: 'Vie quotidienne',
    label: 'Arrêts de bus',
    tiles: wmts('IMPACTS-CLIMAT-Localisation-arrets-bus'),
    min: 12,
    max: 16,
    opacity: 0.9,
    key: [['#2b6690', 'Arrêt']],
  },
  {
    id: 'sante',
    group: 'Vie quotidienne',
    label: 'Hôpitaux et maisons de retraite',
    live: true,
    min: 12.5,
    key: [[PLACES.sante.color, 'Établissement de santé']],
  },
  {
    id: 'sport',
    group: 'Vie quotidienne',
    label: 'Équipements sportifs',
    live: true,
    min: 13,
    key: [[PLACES.sport.color, 'Stade, piscine, gymnase']],
  },
  {
    id: 'culture',
    group: 'Vie quotidienne',
    label: 'Lieux culturels',
    live: true,
    min: 13,
    key: [[PLACES.culture.color, 'Musée, salle, bibliothèque']],
  },
  {
    id: 'services',
    group: 'Vie quotidienne',
    label: 'France services et déchèteries',
    live: true,
    min: 10,
    key: [
      [LIEUX.fs.color, 'France services'],
      [LIEUX.dechet.color, 'Déchèterie'],
    ],
  },
  {
    id: 'velo',
    group: 'Se déplacer',
    label: 'Pistes cyclables',
    live: true,
    line: true,
    min: 12,
    key: [
      ['#0b7a5c', 'Séparée des voitures'],
      ['#e07b00', 'Bande ou couloir de bus'],
    ],
  },
  {
    id: 'parkings',
    group: 'Se déplacer',
    label: 'Parkings',
    live: true,
    min: 14,
    key: [['#1d5fd1', 'Parking']],
    hint: 'Repérés sur les photos aériennes : certains sont privés.',
  },
  {
    id: 'accidents',
    group: 'Se déplacer',
    label: 'Accidents de la route',
    live: true,
    min: 13,
    key: [
      ['#e0a100', 'Blessé léger'],
      ['#d2561e', 'Blessé hospitalisé'],
      ['#8b0014', 'Mortel'],
    ],
    hint: 'Accidents avec blessé des cinq dernières années publiées.',
  },
  {
    id: 'zfe',
    group: 'Se déplacer',
    label: 'Zones à faibles émissions',
    geo: 'data/zfe.json',
    color: '#0b7a5c',
    min: 7,
    key: [['#0b7a5c', 'Accès limité selon la vignette Crit’Air']],
    hint: 'Zones en vigueur ou prévues, déclarées par les villes. Le Grand Paris n’y figure pas. Vérifiez les règles auprès de votre ville.',
  },
  {
    id: 'irve',
    group: 'Se déplacer',
    label: 'Bornes de recharge',
    live: true,
    min: 13,
    key: [
      ['#1d5fd1', 'Moins de 50 kW'],
      ['#0d2f73', '50 kW et plus'],
    ],
  },
  {
    id: 'qpv',
    group: 'Quartier',
    label: 'Quartiers prioritaires 2024',
    geo: 'data/qpv.json',
    color: '#b3261e',
    min: 8,
    key: [['#b3261e', 'Politique de la ville']],
  },
  { id: 'vie', group: 'Quartier', label: 'Niveau de vie', ...insee('NIVEAU.DE.VIE') },
  { id: 'proprio', group: 'Quartier', label: 'Part de propriétaires', ...insee('PART.MENAGES.PROPRIETAIRES') },
  { id: 'social', group: 'Quartier', label: 'Logements sociaux', ...insee('PART.LOGEMENTS.SOCIAUX') },
  { id: 'ancien', group: 'Quartier', label: 'Logements d’avant 1945', ...insee('PART.LOGEMENTS.AVANT.1945') },
  {
    id: 'bruit',
    group: 'Risques et nature',
    label: 'Bruit des aéroports',
    tiles: wms('dgac_peb_plan_wmsv'),
    size: 512,
    min: 9,
    max: 19,
    opacity: 0.55,
    key: [
      ['#e0705f', 'A, très fort'],
      ['#d9a55f', 'B, fort'],
      ['#5fe08c', 'C, modéré'],
      ['#5f84e0', 'D, faible'],
    ],
  },
  {
    id: 'trafic',
    group: 'Risques et nature',
    label: 'Trafic des grandes routes',
    tiles: wmts('IMPACTS-CLIMAT-Trafic-oyen-Journalier-Annuel', 'normal', 'PM_4_15'),
    min: 7,
    max: 15,
    opacity: 0.8,
    image: `${GEO}/annexes/meteo-france/legend/legende-tmja.png`,
    hint: 'Routes nationales et autoroutes de l’État.',
  },
  {
    id: 'feu',
    group: 'Risques et nature',
    label: 'Débroussaillement obligatoire',
    tiles: wmts('IGNF_DEBROUSSAILLEMENT-ZONES-OLD', 'normal', 'PM_6_18'),
    min: 11,
    max: 18,
    opacity: 0.5,
    key: [['#a55eb4', 'Zone à débroussailler']],
  },
  {
    id: 'argile',
    group: 'Risques et nature',
    label: 'Sols argileux (risque de fissures)',
    solid: true,
    vector: 'rga',
    tiles: 'argile://{z}/{x}/{y}',
    min: 5,
    max: 12,
    opacity: 0.45,
    color: ['match', ['get', 'ALEA'], 'Fort', '#c8321e', 'Moyen', '#f08c1e', '#f6dc5a'],
    key: [
      ['#c8321e', 'Fort'],
      ['#f08c1e', 'Moyen'],
      ['#f6dc5a', 'Faible'],
    ],
    hint: 'L’argile gonfle avec la pluie et se rétracte avec la sécheresse. Édition 2026.',
  },
  {
    id: 'haute',
    group: 'Risques et nature',
    label: 'Lignes à haute tension',
    live: true,
    line: true,
    min: 12,
    key: [
      ['#8a1c7c', '225 000 volts et plus'],
      ['#d0569e', 'Moins de 225 000 volts'],
    ],
  },
  {
    id: 'pylones',
    group: 'Risques et nature',
    label: 'Pylônes électriques',
    live: true,
    min: 14,
    key: [['#8a1c7c', 'Pylône']],
  },
  {
    id: 'sismique',
    group: 'Risques et nature',
    label: 'Zones sismiques',
    solid: true,
    tiles: wmts('COMMUNES.SISMICITE'),
    min: 6,
    max: 16,
    opacity: 0.6,
    key: [
      ['#e8e3d3', 'Très faible'],
      ['#fce79e', 'Faible'],
      ['#fdbf81', 'Modérée'],
      ['#ef827f', 'Moyenne'],
    ],
  },
  {
    id: 'pente',
    group: 'Risques et nature',
    label: 'Pentes de plus de 10 %',
    tiles: wmts('GEOGRAPHICALGRIDSYSTEMS.SLOPES.PAC', 'GEOGRAPHICALGRIDSYSTEMS.SLOPES.PAC', 'PM_0_15'),
    min: 11,
    max: 15,
    opacity: 0.45,
    key: [['#dc0014', 'Plus de 10 %']],
  },
  {
    id: 'friches',
    group: 'Terres et constructions',
    label: 'Friches',
    live: true,
    min: 12,
    key: [[LIEUX.friche.color, 'Friche recensée']],
  },
  {
    id: 'artif',
    group: 'Terres et constructions',
    label: 'Sols artificialisés',
    solid: true,
    tiles: wmts('OCSGE.ARTIF.2021-2023'),
    min: 12,
    max: 16,
    opacity: 0.55,
    key: [
      ['#ff9696', 'Bâti, route, chantier…'],
      ['#a6ff80', 'Sol naturel ou agricole'],
    ],
    hint: 'Situation entre 2021 et 2023, selon le département.',
  },
  {
    id: 'bati',
    group: 'Terres et constructions',
    label: 'Zones bâties, 2016 à 2020',
    solid: true,
    tiles: wmts('OCSGE.CONSTRUCTION.2017-2020'),
    min: 12,
    max: 16,
    opacity: 0.7,
    key: [['#ead07e', 'Zone bâtie']],
    hint: 'Pour comparer avec aujourd’hui.',
  },
  {
    id: 'cultures',
    group: 'Terres et constructions',
    label: 'Champs et cultures',
    solid: true,
    tiles: wmts('LANDUSE.AGRICULTURE.LATEST'),
    min: 11,
    max: 16,
    opacity: 0.65,
    image: `${GEO}/annexes/ressources/legendes/LANDUSE-AGRICULTURE-legend.png`,
  },
  {
    id: 'bio',
    group: 'Terres et constructions',
    label: 'Parcelles bio',
    tiles: wmts('IGNF_RPG_PARCELLES-BIO_2025'),
    min: 11,
    max: 16,
    opacity: 0.75,
    key: [
      ['#dd00dd', 'Vigne'],
      ['#b7ff66', 'Prairie'],
      ['#ffff99', 'Céréales'],
    ],
    hint: 'Couleurs des cultures : voir « Champs et cultures ».',
  },
  {
    id: 'aoc',
    group: 'Terres et constructions',
    label: 'Vignobles d’appellation',
    tiles: wms('INAO-AOC_SYMBO_BDD_FXX_WM_WMS'),
    size: 512,
    min: 11,
    max: 19,
    opacity: 0.35,
    key: [['#ec7bec', 'Parcelle classée']],
  },
  {
    id: 'carte1950',
    group: 'Cartes anciennes',
    label: 'Carte de 1950',
    solid: true,
    tiles: wmts('GEOGRAPHICALGRIDSYSTEMS.MAPS.SCAN50.1950', 'SCAN50_1950', 'PM_3_15', 'jpeg'),
    min: 8,
    max: 15,
    opacity: 1,
    key: [['#c9e3b4', 'Fond IGN des années 1950']],
  },
  {
    id: 'etatmajor',
    group: 'Cartes anciennes',
    label: 'Carte d’état-major (1820-1866)',
    solid: true,
    tiles: wmts('GEOGRAPHICALGRIDSYSTEMS.ETATMAJOR40', 'normal', 'PM_6_15', 'jpeg'),
    min: 8,
    max: 15,
    opacity: 1,
    key: [['#d8c99a', 'Relevés du XIXᵉ siècle']],
  },
  {
    id: 'natura',
    group: 'Risques et nature',
    label: 'Natura 2000 (habitats)',
    tiles: wmts('Patrinat_SIC'),
    min: 7,
    max: 16,
    opacity: 0.45,
    key: [['#d2b01c', 'Site Natura 2000']],
  },
  {
    id: 'znieff',
    group: 'Risques et nature',
    label: 'Milieux naturels remarquables',
    tiles: wmts('Patrinat_ZNIEFF1'),
    min: 7,
    max: 16,
    opacity: 0.45,
    key: [['#00800f', 'ZNIEFF de type 1']],
  },
  {
    id: 'forets',
    group: 'Risques et nature',
    label: 'Forêts publiques',
    tiles: wmts('FORETS.PUBLIQUES', 'FORETS%20PUBLIQUES%20ONF', 'PM_3_16'),
    min: 7,
    max: 16,
    opacity: 0.6,
    image: `${GEO}/annexes/ressources/legendes/onf_forets_publiques.png`,
  },
  {
    id: 'littoral',
    group: 'Risques et nature',
    label: 'Conservatoire du littoral',
    tiles: wmts('Patrinat_CDL'),
    min: 7,
    max: 16,
    opacity: 0.6,
    key: [['#004da8', 'Terrain protégé']],
  },
];

const point = (coordinates, properties) => ({ type: 'Feature', geometry: { type: 'Point', coordinates }, properties });

/** Points d'une couche en direct dans le cadre [ouest, sud, est, nord]. */
export async function livePoints(id, [w, s, e, n], signal) {
  if (id === 'dpe') {
    const { results } = await json(
      `${ADEME}?size=1500&bbox=${[w, s, e, n].map((x) => x.toFixed(5))}&select=${DPE_FIELDS}&sort=-date_etablissement_dpe`,
      signal,
    );
    // Les diagnostics d'un même immeuble partagent un point : on affiche leur classe médiane.
    const spots = new Map();
    for (const r of results)
      if (r._geopoint && DPE[r.etiquette_dpe]) {
        const g = spots.get(r._geopoint);
        if (g) g.push(r);
        else spots.set(r._geopoint, [r]);
      }
    return [...spots.values()].map((g) => {
      const r = g[0],
        k = g.map((x) => x.etiquette_dpe).sort()[Math.floor(g.length / 2)];
      return g.length > 1
        ? point(latlon(r._geopoint), {
            text: k,
            color: DPE[k],
            ink: 'ABFG'.includes(k) ? '#fff' : '#1b2340',
            title: `Classe médiane ${k}`,
            line1: plural(g.length, 'diagnostic'),
            line2: r.adresse_ban || '',
          })
        : point(latlon(r._geopoint), {
            text: r.etiquette_dpe,
            color: DPE[r.etiquette_dpe],
            ink: 'ABFG'.includes(r.etiquette_dpe) ? '#fff' : '#1b2340',
            title: `Classe ${r.etiquette_dpe}`,
            line1: [cap(r.type_batiment), r.surface_habitable_logement ? m2(r.surface_habitable_logement) : ''].filter(Boolean).join(', '),
            line2: r.adresse_ban || '',
          });
    });
  }
  const within = (x) => x[0] >= w && x[0] <= e && x[1] >= s && x[1] <= n;
  if (id === 'copro')
    return (await coproTiles([w, s, e, n])).filter(within).map((c) =>
      point([c[0], c[1]], {
        text: 'C',
        color: '#6b4a1f',
        ink: '#fff',
        title: c[2] || 'Copropriété',
        line1: coproText(c),
        line2: managerText(c),
      }),
    );
  if (id === 'mobile') {
    const spots = new Map();
    for (const [op, lon, lat, gen] of await tileLists('mobile', tilesIn([w, s, e, n])).then((l) => l.flat()))
      if (within([lon, lat])) {
        const k = `${lon.toFixed(4)},${lat.toFixed(4)}`,
          o = spots.get(k) ?? spots.set(k, { at: [lon, lat], ops: new Map() }).get(k);
        o.ops.set(op, Math.max(gen, o.ops.get(op) || 0));
      }
    return [...spots.values()].map((o) => {
      const g = Math.max(...o.ops.values());
      return point(o.at, {
        text: String(g),
        color: g === 5 ? '#4a2f8f' : '#8a7fb0',
        ink: '#fff',
        title: 'Antenne mobile',
        line1: [...o.ops].map(([op, x]) => `${op} ${x}G`).join(', '),
        line2: '',
      });
    });
  }
  if (id === 'velo')
    return (await lanes([w, s, e, n])).map(([k, ...xy]) => ({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: pairs(xy) },
      properties: { color: k === 1 ? '#0b7a5c' : '#e07b00', title: LANES[k], line1: '', line2: '' },
    }));
  if (id === 'accidents')
    return (await tileLists('accidents', tilesIn([w, s, e, n])))
      .flat()
      .filter(within)
      .map(([lon, lat, y, g]) =>
        point([lon, lat], {
          text: '!',
          color: ['#e0a100', '#d2561e', '#8b0014'][g],
          ink: g ? '#fff' : '#1b2340',
          title: GRAVITY[g],
          line1: String(y),
          line2: '',
        }),
      );
  if (id === 'services' || id === 'friches')
    return (await tileLists('lieux', tilesIn([w, s, e, n])))
      .flat()
      .filter((x) => (x[0] === 'friche') === (id === 'friches') && within(x.slice(1)))
      .map(([k, lon, lat, name, more]) =>
        point([lon, lat], {
          text: LIEUX[k].text,
          color: LIEUX[k].color,
          ink: '#fff',
          title: name || LIEUX[k].label,
          line1: more || LIEUX[k].label,
          line2: '',
        }),
      );
  if (id === 'haute')
    return (await wfsBox('BDTOPO_V3:ligne_electrique', [w, s, e, n], '', 'geometrie', signal, 'geometrie,voltage')).map((x) => ({
      type: 'Feature',
      geometry: x.geometry,
      properties: {
        color: parseInt(x.properties.voltage) >= 225 ? '#8a1c7c' : '#d0569e',
        title: 'Ligne à haute tension',
        line1: /kV|Hors/.test(x.properties.voltage || '') ? x.properties.voltage : '',
        line2: '',
      },
    }));
  if (id === 'pylones')
    return (await wfsBox('BDTOPO_V3:pylone', [w, s, e, n], '', 'geometrie', signal, 'geometrie')).map((x) =>
      point(centre(x.geometry), { text: 'E', color: '#8a1c7c', ink: '#fff', title: 'Pylône électrique', line1: '', line2: '' }),
    );
  if (id === 'parkings')
    return (
      await wfsBox(
        'BDTOPO_V3:equipement_de_transport',
        [w, s, e, n],
        "nature='Parking' AND etat_de_l_objet='En service'",
        'geometrie',
        signal,
      )
    ).map((x) =>
      point(centre(x.geometry), {
        text: 'P',
        color: '#1d5fd1',
        ink: '#fff',
        title: x.properties.toponyme || 'Parking',
        line1: '',
        line2: '',
      }),
    );
  if (id === 'commerces') {
    return (await equipment(tilesIn([w, s, e, n])))
      .filter((x) => x[1] >= w && x[1] <= e && x[2] >= s && x[2] <= n)
      .map(([k, lon, lat, name]) =>
        point([lon, lat], {
          text: EQUIP[k].text,
          color: EQUIP[k].color,
          ink: '#fff',
          title: name || EQUIP[k].label,
          line1: name ? EQUIP[k].label : '',
          line2: '',
        }),
      );
  }
  if (PLACES[id]) {
    const p = PLACES[id],
      f = await wfsBox(
        'BDTOPO_V3:zone_d_activite_ou_d_interet',
        [w, s, e, n],
        `categorie='${p.cat}' AND etat_de_l_objet='En service'`,
        'geometrie',
        signal,
      );
    return f
      .filter((x) => !p.only || p.only.includes(x.properties.nature))
      .map((x) =>
        point(centre(x.geometry), {
          text: p.text,
          color: p.color,
          ink: '#fff',
          title: x.properties.toponyme || x.properties.nature,
          line1: x.properties.nature_detaillee || x.properties.nature,
          line2: '',
        }),
      );
  }
  if (id === 'irve') {
    // Une ligne par point de charge : on regroupe par station.
    const st = new Map();
    for (const x of await wfsBox(await irveLayer(), [w, s, e, n], '', 'wkb_geometry', signal)) {
      const k = x.geometry.coordinates.map((v) => v.toFixed(4)).join(),
        kw = +x.properties.puissance_nominale || 0,
        o = st.get(k);
      if (o) {
        o.n++;
        o.kw = Math.max(o.kw, kw);
      } else st.set(k, { at: x.geometry.coordinates, n: 1, kw, p: x.properties });
    }
    return [...st.values()].map((o) =>
      point(o.at, {
        text: 'R',
        color: o.kw >= 50 ? '#0d2f73' : '#1d5fd1',
        ink: '#fff',
        title: o.p.nom_enseigne || 'Station de recharge',
        line1: `${plural(o.n, 'point')} de charge${o.kw ? `, jusqu’à ${n0(o.kw)} kW` : ''}`,
        line2: o.p.adresse_station || '',
      }),
    );
  }
  // L'export n'est pas plafonné à 100 réponses, contrairement à la recherche.
  const live = () =>
    json(
      eduUrl(
        'fr-en-annuaire-education',
        `in_bbox(position,${s},${w},${n},${e}) and etat="OUVERT" and type_etablissement in ("Ecole","Collège","Lycée")`,
        'nom_etablissement,type_etablissement,statut_public_prive,position',
        1000,
      ).replace('/records?', '/exports/json?'),
      signal,
    );
  const results = await first(
    'ecoles',
    async () =>
      (await (await import('./ecoles.js')).kept([w, s, e, n])).map(
        ([, nom_etablissement, type_etablissement, statut_public_prive, lon, lat]) => ({
          nom_etablissement,
          type_etablissement,
          statut_public_prive,
          position: { lon, lat },
        }),
      ),
    live,
  );
  return results
    .filter((r) => r.position)
    .map((r) =>
      point([r.position.lon, r.position.lat], {
        text: r.type_etablissement[0],
        color: SCHOOL[r.type_etablissement],
        ink: '#fff',
        title: r.nom_etablissement,
        line1: `${r.type_etablissement === 'Ecole' ? 'École' : r.type_etablissement}, ${(r.statut_public_prive || '').toLowerCase()}`,
        line2: '',
      }),
    );
}
const pairs = (l) => {
  const out = [];
  for (let i = 0; i < l.length; i += 2) out.push([l[i], l[i + 1]]);
  return out;
};
/** Milieu de l'emprise d'une géométrie. */
const centre = (g) => {
  const [w, s, e, n] = boxOf(g.coordinates);
  return [(w + e) / 2, (s + n) / 2];
};
