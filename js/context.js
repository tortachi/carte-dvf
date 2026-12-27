// Données publiques lues en direct : couches de carte et environnement d'une parcelle.
import { distance, inPolygon, tilesIn } from './core.js';
import { EQUIP } from './equip.js';
import { antennas, building, coownerships, keyword, sectorOf } from './immeuble.js';
import { around, crashes, crops, GRAVITY, LANES, LIEUX, lowEmission, slope, slopeText, surface, toLine } from './autour.js';
import { h, n0, eur, m2, plural, day } from './ui.js';

const GEO = 'https://data.geopf.fr';
const ADEME = 'https://data.ademe.fr/data-fair/api/v1/datasets/dpe03existant/lines';
const EDU = 'https://data.education.gouv.fr/api/explore/v2.1/catalog/datasets';
const wms = (l) => `${GEO}/wms-v/ows?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${l}&STYLES=&CRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=512&HEIGHT=512&FORMAT=image/png&TRANSPARENT=true`;
const wmts = (l, style = 'normal', set = 'PM_6_16', format = 'png') => `${GEO}/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${l}&STYLE=${style}&TILEMATRIXSET=${set}&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/${format}`;
const insee = (l) => ({ solid: true, tiles: wmts(`INSEE.FILOSOFI.${l}.SECRET`, 'INSEE'), min: 10, max: 16, opacity: 0.6, image: `${GEO}/annexes/ressources/legendes/INSEE.FILOSOFI.${l}-tot-legend-2017.png` });

export const DPE = { A: '#009c6d', B: '#52b153', C: '#78bd76', D: '#f4e70f', E: '#f0b50f', F: '#eb8235', G: '#d7221f' };
const SCHOOL = { Ecole: '#1d5fd1', Collège: '#7a3fb0', Lycée: '#0b7a5c' };

// Équipements de la BD TOPO : catégorie IGN, lettre, couleur, natures retenues.
const PLACES = {
  sante: { cat: 'Santé', text: 'H', color: '#b3261e' },
  sport: { cat: 'Sport', text: 'S', color: '#0b7a5c' },
  culture: { cat: 'Culture et loisirs', text: 'C', color: '#7a3fb0', only: ['Musée', 'Salle de spectacle ou conférence', 'Centre de documentation', 'Monument', 'Ecomusée', 'Parc de loisirs', 'Parc zoologique'] },
};
// Le nom de cette couche IGN change à chaque édition : la publication note le dernier.
let irve = null;
const irveLayer = () => (irve ??= json('data/irve.json').then((d) => d.layer).catch((e) => { irve = null; throw e; }));

export const LAYERS = [
  { id: 'dpe', group: 'Logement et énergie', label: 'Diagnostics énergétiques', live: true, min: 15, key: Object.entries(DPE).map(([k, c]) => [c, k]), hint: 'Les 1 500 plus récents du cadre.' },
  { id: 'solaire', group: 'Logement et énergie', label: 'Potentiel solaire des toits', solid: true, tiles: wmts('CADASTRES.SOLAIRES.DETAILLES', 'CADASTRES.SOLAIRES.DETAILLES', 'PM_6_18'), min: 15, max: 18, opacity: 0.8, image: `${GEO}/annexes/ressources/legendes/ENR/CADASTRES.SOLAIRES.DETAILLES-legend.png` },
  { id: 'copro', group: 'Logement et énergie', label: 'Copropriétés', live: true, min: 16.5, key: [['#6b4a1f', 'Copropriété immatriculée']] },
  { id: 'chaleur', group: 'Logement et énergie', label: 'Réseaux de chaleur', tiles: wmts('SITE.PRODUCTION.CHALEUR.RCF.LINEAIRE', 'SITE.PRODUCTION.CHALEUR.RCF.LINEAIRE', 'PM_6_18'), min: 10, max: 18, opacity: 0.9, key: [['#b50d12', 'Réseau de chaleur'], ['#3c93e0', 'Réseau de froid']] },
  { id: 'plu', group: 'Urbanisme et patrimoine', label: 'Zones du plan d’urbanisme', solid: true, tiles: wms('zone_secteur'), size: 512, min: 12, max: 19, opacity: 0.45, key: [['#e60000', 'Urbaine (U)'], ['#ff6565', 'À urbaniser (AU)'], ['#ffff00', 'Agricole (A)'], ['#56aa02', 'Naturelle (N)']] },
  { id: 'mh', group: 'Urbanisme et patrimoine', label: 'Abords des monuments historiques', tiles: wms('monument_historique'), size: 512, min: 12, max: 19, opacity: 0.55, key: [['#ff8000', 'Avis des Bâtiments de France requis']] },
  { id: 'patri', group: 'Urbanisme et patrimoine', label: 'Sites patrimoniaux remarquables', tiles: wms('patrimoine_architectural'), size: 512, min: 12, max: 19, opacity: 0.6, key: [['#ff8000', 'Périmètre protégé']] },
  { id: 'commerces', group: 'Vie quotidienne', label: 'Commerces et cabinets médicaux', live: true, min: 14, key: Object.values(EQUIP).map((e) => [e.color, e.label]) },
  { id: 'ecoles', group: 'Vie quotidienne', label: 'Écoles, collèges et lycées', live: true, min: 12.5, key: [[SCHOOL.Ecole, 'École'], [SCHOOL.Collège, 'Collège'], [SCHOOL.Lycée, 'Lycée']] },
  { id: 'gares', group: 'Vie quotidienne', label: 'Gares, métros et trams', tiles: wmts('stations_transports_commun_france', 'normal', 'PM_4_15'), min: 9, max: 15, opacity: 1, key: [['#f56e14', 'Station']] },
  { id: 'passagers', group: 'Vie quotidienne', label: 'Fréquentation des gares', tiles: wms('Frequentation-gares-ferroviaires'), size: 512, min: 7, max: 19, opacity: 0.9, key: [['#8b0014', 'Plus le point est gros, plus la gare a de voyageurs (2024)']] },
  { id: 'mobile', group: 'Vie quotidienne', label: 'Antennes mobiles', live: true, min: 13, key: [['#4a2f8f', '5G'], ['#8a7fb0', '4G']] },
  { id: 'bus', group: 'Vie quotidienne', label: 'Arrêts de bus', tiles: wmts('IMPACTS-CLIMAT-Localisation-arrets-bus'), min: 12, max: 16, opacity: 0.9, key: [['#2b6690', 'Arrêt']] },
  { id: 'sante', group: 'Vie quotidienne', label: 'Hôpitaux et maisons de retraite', live: true, min: 12.5, key: [[PLACES.sante.color, 'Établissement de santé']] },
  { id: 'sport', group: 'Vie quotidienne', label: 'Équipements sportifs', live: true, min: 13, key: [[PLACES.sport.color, 'Stade, piscine, gymnase']] },
  { id: 'culture', group: 'Vie quotidienne', label: 'Lieux culturels', live: true, min: 13, key: [[PLACES.culture.color, 'Musée, salle, bibliothèque']] },
  { id: 'services', group: 'Vie quotidienne', label: 'France services et déchèteries', live: true, min: 10, key: [[LIEUX.fs.color, 'France services'], [LIEUX.dechet.color, 'Déchèterie']] },
  { id: 'velo', group: 'Se déplacer', label: 'Pistes cyclables', live: true, line: true, min: 12, key: [['#0b7a5c', 'Séparée des voitures'], ['#e07b00', 'Bande ou couloir de bus']] },
  { id: 'parkings', group: 'Se déplacer', label: 'Parkings', live: true, min: 14, key: [['#1d5fd1', 'Parking']], hint: 'Repérés sur les photos aériennes : certains sont privés.' },
  { id: 'accidents', group: 'Se déplacer', label: 'Accidents de la route', live: true, min: 13, key: [['#e0a100', 'Blessé léger'], ['#d2561e', 'Blessé hospitalisé'], ['#8b0014', 'Mortel']], hint: 'Accidents avec blessé des cinq dernières années publiées.' },
  { id: 'zfe', group: 'Se déplacer', label: 'Zones à faibles émissions', geo: 'data/zfe.json', color: '#0b7a5c', min: 7, key: [['#0b7a5c', 'Accès limité selon la vignette Crit’Air']], hint: 'Zones en vigueur ou prévues, déclarées par les villes. Le Grand Paris n’y figure pas. Vérifiez les règles auprès de votre ville.' },
  { id: 'irve', group: 'Se déplacer', label: 'Bornes de recharge', live: true, min: 13, key: [['#1d5fd1', 'Moins de 50 kW'], ['#0d2f73', '50 kW et plus']] },
  { id: 'qpv', group: 'Quartier', label: 'Quartiers prioritaires 2024', geo: 'data/qpv.json', color: '#b3261e', min: 8, key: [['#b3261e', 'Politique de la ville']] },
  { id: 'vie', group: 'Quartier', label: 'Niveau de vie', ...insee('NIVEAU.DE.VIE') },
  { id: 'proprio', group: 'Quartier', label: 'Part de propriétaires', ...insee('PART.MENAGES.PROPRIETAIRES') },
  { id: 'social', group: 'Quartier', label: 'Logements sociaux', ...insee('PART.LOGEMENTS.SOCIAUX') },
  { id: 'ancien', group: 'Quartier', label: 'Logements d’avant 1945', ...insee('PART.LOGEMENTS.AVANT.1945') },
  { id: 'bruit', group: 'Risques et nature', label: 'Bruit des aéroports', tiles: wms('dgac_peb_plan_wmsv'), size: 512, min: 9, max: 19, opacity: 0.55, key: [['#e0705f', 'A, très fort'], ['#d9a55f', 'B, fort'], ['#5fe08c', 'C, modéré'], ['#5f84e0', 'D, faible']] },
  { id: 'trafic', group: 'Risques et nature', label: 'Trafic des grandes routes', tiles: wmts('IMPACTS-CLIMAT-Trafic-oyen-Journalier-Annuel', 'normal', 'PM_4_15'), min: 7, max: 15, opacity: 0.8, image: `${GEO}/annexes/meteo-france/legend/legende-tmja.png`, hint: 'Routes nationales et autoroutes de l’État.' },
  { id: 'feu', group: 'Risques et nature', label: 'Débroussaillement obligatoire', tiles: wmts('IGNF_DEBROUSSAILLEMENT-ZONES-OLD', 'normal', 'PM_6_18'), min: 11, max: 18, opacity: 0.5, key: [['#a55eb4', 'Zone à débroussailler']] },
  { id: 'sismique', group: 'Risques et nature', label: 'Zones sismiques', solid: true, tiles: wmts('COMMUNES.SISMICITE'), min: 6, max: 16, opacity: 0.6, key: [['#e8e3d3', 'Très faible'], ['#fce79e', 'Faible'], ['#fdbf81', 'Modérée'], ['#ef827f', 'Moyenne']] },
  { id: 'pente', group: 'Risques et nature', label: 'Pentes de plus de 10 %', tiles: wmts('GEOGRAPHICALGRIDSYSTEMS.SLOPES.PAC', 'GEOGRAPHICALGRIDSYSTEMS.SLOPES.PAC', 'PM_0_15'), min: 11, max: 15, opacity: 0.45, key: [['#dc0014', 'Plus de 10 %']] },
  { id: 'friches', group: 'Terres et constructions', label: 'Friches', live: true, min: 12, key: [[LIEUX.friche.color, 'Friche recensée']] },
  { id: 'artif', group: 'Terres et constructions', label: 'Sols artificialisés', solid: true, tiles: wmts('OCSGE.ARTIF.2021-2023'), min: 12, max: 16, opacity: 0.55, key: [['#ff9696', 'Bâti, route, chantier…'], ['#a6ff80', 'Sol naturel ou agricole']], hint: 'Situation entre 2021 et 2023, selon le département.' },
  { id: 'bati', group: 'Terres et constructions', label: 'Zones bâties, 2016 à 2020', solid: true, tiles: wmts('OCSGE.CONSTRUCTION.2017-2020'), min: 12, max: 16, opacity: 0.7, key: [['#ead07e', 'Zone bâtie']], hint: 'Pour comparer avec aujourd’hui.' },
  { id: 'cultures', group: 'Terres et constructions', label: 'Champs et cultures', solid: true, tiles: wmts('LANDUSE.AGRICULTURE.LATEST'), min: 11, max: 16, opacity: 0.65, image: `${GEO}/annexes/ressources/legendes/LANDUSE-AGRICULTURE-legend.png` },
  { id: 'bio', group: 'Terres et constructions', label: 'Parcelles bio', tiles: wmts('IGNF_RPG_PARCELLES-BIO_2025'), min: 11, max: 16, opacity: 0.75, key: [['#dd00dd', 'Vigne'], ['#b7ff66', 'Prairie'], ['#ffff99', 'Céréales']], hint: 'Couleurs des cultures : voir « Champs et cultures ».' },
  { id: 'aoc', group: 'Terres et constructions', label: 'Vignobles d’appellation', tiles: wms('INAO-AOC_SYMBO_BDD_FXX_WM_WMS'), size: 512, min: 11, max: 19, opacity: 0.35, key: [['#ec7bec', 'Parcelle classée']] },
  { id: 'carte1950', group: 'Cartes anciennes', label: 'Carte de 1950', solid: true, tiles: wmts('GEOGRAPHICALGRIDSYSTEMS.MAPS.SCAN50.1950', 'SCAN50_1950', 'PM_3_15', 'jpeg'), min: 8, max: 15, opacity: 1, key: [['#c9e3b4', 'Fond IGN des années 1950']] },
  { id: 'etatmajor', group: 'Cartes anciennes', label: 'Carte d’état-major (1820-1866)', solid: true, tiles: wmts('GEOGRAPHICALGRIDSYSTEMS.ETATMAJOR40', 'normal', 'PM_6_15', 'jpeg'), min: 8, max: 15, opacity: 1, key: [['#d8c99a', 'Relevés du XIXᵉ siècle']] },
  { id: 'natura', group: 'Risques et nature', label: 'Natura 2000 (habitats)', tiles: wmts('Patrinat_SIC'), min: 7, max: 16, opacity: 0.45, key: [['#d2b01c', 'Site Natura 2000']] },
  { id: 'znieff', group: 'Risques et nature', label: 'Milieux naturels remarquables', tiles: wmts('Patrinat_ZNIEFF1'), min: 7, max: 16, opacity: 0.45, key: [['#00800f', 'ZNIEFF de type 1']] },
  { id: 'forets', group: 'Risques et nature', label: 'Forêts publiques', tiles: wmts('FORETS.PUBLIQUES', 'FORETS%20PUBLIQUES%20ONF', 'PM_3_16'), min: 7, max: 16, opacity: 0.6, image: `${GEO}/annexes/ressources/legendes/onf_forets_publiques.png` },
  { id: 'littoral', group: 'Risques et nature', label: 'Conservatoire du littoral', tiles: wmts('Patrinat_CDL'), min: 7, max: 16, opacity: 0.6, key: [['#004da8', 'Terrain protégé']] },
];

async function json(url, signal) {
  const r = await fetch(url, { signal: signal ?? AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
const eduUrl = (set, where, select, limit = 100) => `${EDU}/${set}/records?limit=${limit}&select=${encodeURIComponent(select)}&where=${encodeURIComponent(where)}`;
const point = (coordinates, properties) => ({ type: 'Feature', geometry: { type: 'Point', coordinates }, properties });
const latlon = (s) => { const [a, b] = s.split(',').map(Number); return [b, a]; };
const DPE_FIELDS = 'etiquette_dpe,etiquette_ges,surface_habitable_logement,type_batiment,periode_construction,date_etablissement_dpe,adresse_ban,cout_total_5_usages,_geopoint';

/** Points d'une couche en direct dans le cadre [ouest, sud, est, nord]. */
export async function livePoints(id, [w, s, e, n], signal) {
  if (id === 'dpe') {
    const { results } = await json(`${ADEME}?size=1500&bbox=${[w, s, e, n].map((x) => x.toFixed(5))}&select=${DPE_FIELDS}&sort=-date_etablissement_dpe`, signal);
    // Les diagnostics d'un même immeuble partagent un point : on affiche leur classe médiane.
    const spots = new Map();
    for (const r of results) if (r._geopoint && DPE[r.etiquette_dpe]) { const g = spots.get(r._geopoint); if (g) g.push(r); else spots.set(r._geopoint, [r]); }
    return [...spots.values()].map((g) => {
      const r = g[0], k = g.map((x) => x.etiquette_dpe).sort()[Math.floor(g.length / 2)];
      return g.length > 1 ? point(latlon(r._geopoint), { text: k, color: DPE[k], ink: 'ABFG'.includes(k) ? '#fff' : '#1b2340', title: `Classe médiane ${k}`, line1: plural(g.length, 'diagnostic'), line2: r.adresse_ban || '' }) : point(latlon(r._geopoint), {
      text: r.etiquette_dpe, color: DPE[r.etiquette_dpe], ink: 'ABFG'.includes(r.etiquette_dpe) ? '#fff' : '#1b2340',
      title: `Classe ${r.etiquette_dpe}`, line1: [cap(r.type_batiment), r.surface_habitable_logement ? m2(r.surface_habitable_logement) : ''].filter(Boolean).join(', '), line2: r.adresse_ban || '',
      });
    });
  }
  const within = (x) => x[0] >= w && x[0] <= e && x[1] >= s && x[1] <= n;
  if (id === 'copro') return (await coproTiles([w, s, e, n])).filter(within).map((c) => point([c[0], c[1]], { text: 'C', color: '#6b4a1f', ink: '#fff', title: c[2] || 'Copropriété', line1: coproText(c), line2: managerText(c) }));
  if (id === 'mobile') {
    const spots = new Map();
    for (const [op, lon, lat, gen] of await tileLists('mobile', tilesIn([w, s, e, n])).then((l) => l.flat())) if (within([lon, lat])) { const k = `${lon.toFixed(4)},${lat.toFixed(4)}`, o = spots.get(k) ?? spots.set(k, { at: [lon, lat], ops: new Map() }).get(k); o.ops.set(op, Math.max(gen, o.ops.get(op) || 0)); }
    return [...spots.values()].map((o) => { const g = Math.max(...o.ops.values()); return point(o.at, { text: String(g), color: g === 5 ? '#4a2f8f' : '#8a7fb0', ink: '#fff', title: 'Antenne mobile', line1: [...o.ops].map(([op, x]) => `${op} ${x}G`).join(', '), line2: '' }); });
  }
  if (id === 'velo') return (await lanes([w, s, e, n])).map(([k, ...xy]) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: pairs(xy) }, properties: { color: k === 1 ? '#0b7a5c' : '#e07b00', title: LANES[k], line1: '', line2: '' } }));
  if (id === 'accidents') return (await tileLists('accidents', tilesIn([w, s, e, n]))).flat().filter(within).map(([lon, lat, y, g]) => point([lon, lat], { text: '!', color: ['#e0a100', '#d2561e', '#8b0014'][g], ink: g ? '#fff' : '#1b2340', title: GRAVITY[g], line1: String(y), line2: '' }));
  if (id === 'services' || id === 'friches') return (await tileLists('lieux', tilesIn([w, s, e, n]))).flat().filter((x) => (x[0] === 'friche') === (id === 'friches') && within(x.slice(1))).map(([k, lon, lat, name, more]) => point([lon, lat], { text: LIEUX[k].text, color: LIEUX[k].color, ink: '#fff', title: name || LIEUX[k].label, line1: more || LIEUX[k].label, line2: '' }));
  if (id === 'parkings') return (await wfsBox('BDTOPO_V3:equipement_de_transport', [w, s, e, n], "nature='Parking' AND etat_de_l_objet='En service'", 'geometrie', signal)).map((x) => point(centre(x.geometry), { text: 'P', color: '#1d5fd1', ink: '#fff', title: x.properties.toponyme || 'Parking', line1: '', line2: '' }));
  if (id === 'commerces') {
    return (await equipment(tilesIn([w, s, e, n]))).filter((x) => x[1] >= w && x[1] <= e && x[2] >= s && x[2] <= n)
      .map(([k, lon, lat, name]) => point([lon, lat], { text: EQUIP[k].text, color: EQUIP[k].color, ink: '#fff', title: name || EQUIP[k].label, line1: name ? EQUIP[k].label : '', line2: '' }));
  }
  if (PLACES[id]) {
    const p = PLACES[id], f = await wfsBox('BDTOPO_V3:zone_d_activite_ou_d_interet', [w, s, e, n], `categorie='${p.cat}' AND etat_de_l_objet='En service'`, 'geometrie', signal);
    return f.filter((x) => !p.only || p.only.includes(x.properties.nature)).map((x) => point(centre(x.geometry), { text: p.text, color: p.color, ink: '#fff', title: x.properties.toponyme || x.properties.nature, line1: x.properties.nature_detaillee || x.properties.nature, line2: '' }));
  }
  if (id === 'irve') {
    // Une ligne par point de charge : on regroupe par station.
    const st = new Map();
    for (const x of await wfsBox(await irveLayer(), [w, s, e, n], '', 'wkb_geometry', signal)) {
      const k = x.geometry.coordinates.map((v) => v.toFixed(4)).join(), kw = +x.properties.puissance_nominale || 0, o = st.get(k);
      if (o) { o.n++; o.kw = Math.max(o.kw, kw); } else st.set(k, { at: x.geometry.coordinates, n: 1, kw, p: x.properties });
    }
    return [...st.values()].map((o) => point(o.at, { text: 'R', color: o.kw >= 50 ? '#0d2f73' : '#1d5fd1', ink: '#fff', title: o.p.nom_enseigne || 'Station de recharge', line1: `${plural(o.n, 'point')} de charge${o.kw ? `, jusqu’à ${n0(o.kw)} kW` : ''}`, line2: o.p.adresse_station || '' }));
  }
  // L'export n'est pas plafonné à 100 réponses, contrairement à la recherche.
  const results = await json(eduUrl('fr-en-annuaire-education', `in_bbox(position,${s},${w},${n},${e}) and etat="OUVERT" and type_etablissement in ("Ecole","Collège","Lycée")`, 'nom_etablissement,type_etablissement,statut_public_prive,position', 1000).replace('/records?', '/exports/json?'), signal);
  return results.filter((r) => r.position).map((r) => point([r.position.lon, r.position.lat], { text: r.type_etablissement[0], color: SCHOOL[r.type_etablissement], ink: '#fff', title: r.nom_etablissement, line1: `${r.type_etablissement === 'Ecole' ? 'École' : r.type_etablissement}, ${(r.statut_public_prive || '').toLowerCase()}`, line2: '' }));
}
const tileCache = new Map();
/** Listes rangées par carreaux de 0,2° ; un carreau absent est un carreau vide. */
function tileLists(folder, tiles) {
  const load = async (k) => {
    const r = await fetch(`data/${k}.json`, { signal: AbortSignal.timeout(15000) });
    if (r.status === 404) return [];
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  };
  return Promise.all(tiles.map((t) => `${folder}/${t}`).map((k) => {
    if (!tileCache.has(k)) tileCache.set(k, load(k).catch((e) => { tileCache.delete(k); throw e; }));
    return tileCache.get(k);
  }));
}
// Carreaux de 0,025° pour les copropriétés, trop nombreuses dans les grandes villes.
const coproTiles = async (box) => (await tileLists('copro', tilesIn(box.map((x) => x * 8)))).flat();
const pairs = (l) => { const out = []; for (let i = 0; i < l.length; i += 2) out.push([l[i], l[i + 1]]); return out; };
/** Aménagements cyclables ; un tronçon est rangé dans le carreau de 0,1° où il commence. */
const lanes = async (box) => (await tileLists('velo', tilesIn(box.map((x) => x * 2)))).flat();
const coproText = (c) => [plural(c[3], 'logement'), c[4] > c[3] && `${n0(c[4])} lots en tout`, c[5] && `construite ${/^\d/.test(c[5]) ? 'de ' : ''}${c[5]}`, c[6] && `règlement de ${c[6]}`].filter(Boolean).join(', ');
const managerText = (c) => (/^(bénévole|professionnel)$/.test(c[7]) ? `Syndic ${c[7]}` : c[7] ? `Syndic : ${c[7]}` : 'Syndic non déclaré');
const equipment = async (tiles) => (await tileLists('equip', tiles)).flat();
const wfsBox = async (layer, [w, s, e, n], where, geom, signal, fields = '') => {
  const q = new URLSearchParams({ SERVICE: 'WFS', VERSION: '2.0.0', REQUEST: 'GetFeature', OUTPUTFORMAT: 'application/json', SRSNAME: 'EPSG:4326', COUNT: 5000, TYPENAMES: layer, CQL_FILTER: `BBOX(${geom},${[w, s, e, n].map((x) => x.toFixed(5))},'EPSG:4326')${where ? ` AND ${where}` : ''}`, ...(fields && { PROPERTYNAME: fields }) });
  return (await json(`${GEO}/wfs/ows?${q}`, signal)).features.filter((f) => f.geometry);
};
/** Milieu de l'emprise d'une géométrie. */
const centre = (g) => {
  const xy = g.coordinates.flat(Infinity), b = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < xy.length; i += 2) { b[0] = Math.min(b[0], xy[i]); b[1] = Math.min(b[1], xy[i + 1]); b[2] = Math.max(b[2], xy[i]); b[3] = Math.max(b[3], xy[i + 1]); }
  return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
};
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');

/** Centre d'une parcelle, d'après sa référence cadastrale. */
export async function parcelPoint(id) {
  const f = (await json(`${GEO}/geocodage/search?index=parcel&limit=1&q=${id}`)).features[0];
  return f?.properties.id === id ? f.geometry.coordinates : null;
}

/* ---------- Environnement d'une parcelle ---------- */
const wfs = async (layer, geom, [lon, lat], count = 30, fields = '') => {
  const q = new URLSearchParams({ SERVICE: 'WFS', VERSION: '2.0.0', REQUEST: 'GetFeature', OUTPUTFORMAT: 'application/json', COUNT: count, TYPENAMES: layer, CQL_FILTER: `INTERSECTS(${geom},SRID=4326;POINT(${lon} ${lat}))`, ...(fields && { PROPERTYNAME: fields }) });
  return (await json(`${GEO}/wfs?${q}`)).features.map((f) => f.properties);
};
const ZONES = { U: 'Zone urbaine, constructible sous conditions', AUc: 'Zone à urbaniser, ouverte à la construction', AUs: 'Zone à urbaniser plus tard, fermée pour l’instant', A: 'Zone agricole, constructions très limitées', N: 'Zone naturelle, constructions très limitées', Ah: 'Zone agricole avec habitat', Nh: 'Zone naturelle avec habitat' };
const SUP = { ac1: 'Abords d’un monument historique : travaux soumis à l’avis des Bâtiments de France', ac2: 'Site naturel classé ou inscrit', ac3: 'Réserve naturelle', ac4: 'Site patrimonial remarquable : travaux soumis à autorisation', as1: 'Protection d’un captage d’eau', el7: 'Alignement de voirie', el9: 'Passage des piétons le long du littoral', i1: 'Canalisation de matières dangereuses', i3: 'Canalisation de gaz', i4: 'Ligne électrique', pm1: 'Plan de prévention des risques naturels', pm2: 'Installation classée ou site pollué', pm3: 'Plan de prévention des risques technologiques', pt1: 'Protection radioélectrique', pt2: 'Protection radioélectrique', t1: 'Proximité d’une voie ferrée', t4: 'Dégagement aérien', t5: 'Dégagement aérien', t7: 'Dégagement aérien', a4: 'Bord de cours d’eau', a5: 'Canalisation publique d’eau', ar3: 'Zone militaire', int1: 'Voisinage d’un cimetière' };

const urbanism = async (at) => {
  const [zones, sups] = await Promise.all([wfs('wfs_du:zone_urba', 'the_geom', at, 3), wfs('wfs_sup:assiette_sup_s', 'the_geom', at)]);
  const seen = new Map(sups.map((s) => [String(s.suptype).toLowerCase(), s]));
  const labels = [...new Set([...seen.keys()].map((k) => SUP[k] || `Autre servitude (${k.toUpperCase()})`))];
  return [
    zones.length ? zones.map((z) => h('p', {}, h('b', {}, `Zone ${z.libelle}`), `. ${ZONES[z.typezone] || z.libelong || ''}. `,
      /^[\w.\- ]+\.pdf$/i.test(z.nomfic || '') && /^\w+$/.test(z.gpu_doc_id) ? h('a', { href: `${GEO}/annexes/gpu/documents/${encodeURIComponent(z.partition)}/${z.gpu_doc_id}/${encodeURIComponent(z.nomfic)}`, target: '_blank', rel: 'noopener noreferrer' }, 'Lire le règlement (PDF)') : ''))
      : h('p', {}, 'Aucun zonage numérisé ici. Renseignez-vous en mairie.'),
    labels.length ? h('ul', {}, labels.map((l) => h('li', {}, l))) : h('p', { class: 'sub' }, 'Aucune servitude numérisée sur cette parcelle.'),
  ];
};

const estate = async (at, id) => {
  const [x, y] = at, box = (d) => [x - d * 1.4, y - d, x + d * 1.4, y + d];
  const [b, co] = await Promise.all([
    wfsBox('BDTOPO_V3:batiment', box(0.0002), '', 'geometrie', undefined, 'geometrie,date_d_apparition,nombre_de_logements,nombre_d_etages,materiaux_des_murs,hauteur').then((f) => building(f, at)),
    coproTiles(box(0.0002)).then((l) => coownerships(l, id, at)).catch(() => null),
  ]);
  const rows = b && [['Année de construction', b.year], ['Logements', b.homes && n0(b.homes)], ['Étages, rez-de-chaussée compris', b.floors], ['Hauteur', b.height && `${n0(b.height)} m`], ['Murs', b.walls.join(' et ')]].filter(([, v]) => v);
  return [rows?.length ? h('table', {}, h('tbody', {}, rows.map(([k, v]) => h('tr', {}, h('td', {}, k), h('td', {}, String(v)))))) : h('p', {}, 'Aucun logement décrit sur ce terrain.'),
    b && b.d > 0 && h('p', { class: 'note' }, 'Bâtiment le plus proche du point.'),
    co === null ? h('p', {}, 'Le registre des copropriétés ne répond pas.') : co.list.length ? h('ul', { class: 'mini' }, co.list.slice(0, 5).map((c) => h('li', {}, h('i', { class: 'letter', style: 'background:#6b4a1f;color:#fff' }, 'C'), h('span', {}, `Copropriété, ${c[2] || 'adresse non précisée'}`, h('small', {}, `${coproText(c)}. ${managerText(c)}`)))))
      : h('p', {}, 'Aucune copropriété immatriculée trouvée ici.'),
    co?.list.length > 0 && !co.exact && h('p', { class: 'note' }, 'Rapprochée par la distance : le registre n’indique pas la parcelle.'),
    h('p', { class: 'note' }, 'L’année vient des fichiers fonciers ; elle est approximative pour les immeubles anciens.')].filter(Boolean);
};

const phones = async (at) => {
  const list = antennas((await tileLists('mobile', tilesIn([at[0] - 0.2, at[1] - 0.14, at[0] + 0.2, at[1] + 0.14]))).flat(), at);
  if (!list.length) return [h('p', {}, 'Aucune antenne à moins de 15 km.')];
  return [h('table', {}, h('tbody', {}, list.map(([op, g4, g5]) => h('tr', {}, h('td', {}, op), h('td', {}, g5 === g4 ? `5G à ${far(g5)}` : `4G à ${far(g4)}${g5 < Infinity ? `, 5G à ${far(g5)}` : ''}`))))),
    h('p', { class: 'note' }, 'Antenne la plus proche de chaque opérateur, à vol d’oiseau. Le relief et les murs comptent aussi : la qualité réelle peut différer.')];
};

const energy = async (at) => {
  const { results, total } = await json(`${ADEME}?size=500&geo_distance=${at[0]},${at[1]},300&select=${DPE_FIELDS}&sort=-date_etablissement_dpe`);
  const all = results.filter((r) => DPE[r.etiquette_dpe] && r._geopoint).map((r) => ({ ...r, d: distance(...at, ...latlon(r._geopoint)) }));
  if (!all.length) return [h('p', {}, 'Aucun diagnostic publié à moins de 300 m.')];
  const count = Object.keys(DPE).map((k) => [k, all.filter((r) => r.etiquette_dpe === k).length]);
  const fg = (count[5][1] + count[6][1]) / all.length;
  return [
    h('p', {}, `${total > all.length ? `Les ${n0(all.length)} plus récents` : plural(all.length, 'diagnostic')} à moins de 300 m, dont ${Math.round(fg * 100)} % classés F ou G.`),
    h('div', { class: 'dpebar', role: 'img', 'aria-label': count.map(([k, n]) => `${k} : ${n}`).join(', ') }, count.filter(([, n]) => n).map(([k, n]) => h('i', { style: `flex:${n};background:${DPE[k]};color:${'ABFG'.includes(k) ? '#fff' : '#1b2340'}`, title: `${k} : ${n}` }, n / all.length > 0.06 ? k : ''))),
    h('ul', { class: 'mini' }, [...new Map(all.slice().reverse().map((r) => [`${r.adresse_ban}|${r.surface_habitable_logement}`, r])).values()].sort((a, b) => a.d - b.d).slice(0, 4).map((r) => h('li', {}, h('i', { class: 'letter', style: `background:${DPE[r.etiquette_dpe]};color:${'ABFG'.includes(r.etiquette_dpe) ? '#fff' : '#1b2340'}` }, r.etiquette_dpe),
      h('span', {}, `${r.adresse_ban || 'Adresse non précisée'}, ${[r.type_batiment, r.surface_habitable_logement ? m2(r.surface_habitable_logement) : ''].filter(Boolean).join(' de ')}`, h('small', {}, `${n0(r.d)} m, ${day(r.date_etablissement_dpe)}${r.cout_total_5_usages ? `, environ ${eur(r.cout_total_5_usages)} par an` : ''}`))))),
  ];
};

async function priority(at) {
  const [zones] = await tileLists('qpv', tilesIn([...at, ...at]));
  const inside = (rings) => inPolygon(at[0], at[1], rings[0]) && !rings.slice(1).some((r) => inPolygon(at[0], at[1], r));
  return zones.find(({ geometry: g }) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).some(inside))?.properties.nom ?? null;
}
const area = async (at) => {
  const [[c], q] = await Promise.all([wfs('INSEE.FILOSOFI.INDICATORS:carreaux_200m', 'geom', at, 1), priority(at).catch(() => null)]);
  const qpv = q && h('p', {}, h('b', {}, `Quartier prioritaire : ${q}.`), ' Des aides et une TVA réduite peuvent s’y appliquer.');
  if (!c) return [qpv || '', h('p', {}, 'Aucun habitant recensé dans ce carreau de 200 m.')];
  const rows = [['Niveau de vie moyen', `${eur(c.ind_snv_div_ind)} par an`], ['Ménages propriétaires', c.men_prop_div_men], ['Logements sociaux', c.part_log_soc_div_men], ['Ménages pauvres', c.men_pauv_div_men], ['65 ans et plus', c.part_ind_65p_div_ind], ['Logements d’avant 1945', c.part_log_av45_div_men]];
  return [qpv || '', h('table', {}, h('tbody', {}, rows.map(([a, b]) => h('tr', {}, h('td', {}, a), h('td', {}, typeof b === 'number' ? `${Math.round(b)} %` : b))))),
    h('p', { class: 'note' }, `Carreau de 200 m, environ ${plural(Math.round(c.ind), 'habitant')}.${+c.i_car_est ? ' Trop peu peuplé : valeurs estimées par l’INSEE.' : ''}`)];
};

/** Dessine sur la carte la zone accessible en 15 minutes, ou l'efface. */
function reach(at) {
  const out = h('p', { class: 'sub', role: 'status' }), modes = [['pedestrian', 'À pied'], ['car', 'En voiture']]; let on = null, run = 0;
  document.addEventListener('trajet', ({ detail }) => { if (!detail && on) { on = null; run++; out.textContent = ''; buttons.forEach((b) => b.setAttribute('aria-pressed', 'false')); } });
  const buttons = modes.map(([mode, label]) => h('button', { type: 'button', class: 'btn', 'aria-pressed': 'false', onclick: async () => {
    const mine = ++run; on = on === mode ? null : mode; buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(modes[i][0] === on)));
    if (!on) { out.textContent = ''; document.dispatchEvent(new CustomEvent('trajet', { detail: null })); return; }
    out.textContent = 'Calcul en cours…';
    try {
      const { geometry } = await json(`${GEO}/navigation/isochrone?resource=bdtopo-valhalla&point=${at.join()}&costType=time&costValue=15&timeUnit=minute&profile=${mode}&crs=EPSG:4326&geometryFormat=geojson`);
      if (mine !== run) return;
      const km = surface(geometry); out.textContent = `Zone dessinée sur la carte : ${km < 10 ? km.toFixed(1).replace('.', ',') : n0(km)} km².`;
      document.dispatchEvent(new CustomEvent('trajet', { detail: geometry }));
    } catch (e) { if (mine === run) { console.warn('trajet', e); on = null; buttons.forEach((b) => b.setAttribute('aria-pressed', 'false')); out.textContent = 'Le calcul d’itinéraire de l’IGN ne répond pas.'; } }
  } }, label));
  return [h('p', {}, h('b', {}, 'Où aller en 15 minutes ?')), h('div', { class: 'actions' }, buttons), out];
}
let zfe = null;
const zfeAll = () => (zfe ??= json('data/zfe.json').then((d) => d.features).catch((e) => { zfe = null; throw e; }));
/** Le tracé des zones est lourd : il n'est lu que si le point tombe dans le cadre de l'une d'elles. */
const zfeList = async ([x, y]) => (await json('data/zfe-cadres.json')).some(([w, s, e, n]) => x >= w && x <= e && y >= s && y <= n) ? zfeAll() : [];
const CRITAIR = (v) => (v > 5 ? 'les voitures sans vignette Crit’Air n’y sont pas admises' : v ? `les voitures Crit’Air ${v} et plus anciennes n’y sont pas admises` : 'aucune règle déclarée pour les voitures');
const moving = async (at, id) => {
  const [x, y] = at, box = (d) => [x - d * 1.4, y - d, x + d * 1.4, y + d], ko = () => null;
  const [hits, paths, zones] = await Promise.all([tileLists('accidents', tilesIn(box(0.002))).then((l) => l.flat()).catch(ko), lanes(box(0.05)).catch(ko), zfeList(at).catch(ko)]);
  const today = new Date().toISOString().slice(0, 10), years = hits?.length ? [Math.min(...hits.map((r) => r[2])), Math.max(...hits.map((r) => r[2]))] : null, n = hits && crashes(hits, at), all = n && n[0] + n[1] + n[2];
  const near = paths && [1, 2].map((k) => Math.min(...paths.filter((p) => p[0] === k).map((p) => toLine(at, p.slice(1))), Infinity)), rule = zones && lowEmission(zones, at, today);
  return [...reach(at),
    all === null ? h('p', {}, 'Les accidents ne sont pas disponibles.') : h('p', {}, h('b', {}, all ? `${plural(all, 'accident')} avec blessé à moins de 200 m` : 'Aucun accident avec blessé à moins de 200 m'), years ? `, de ${years[0]} à ${years[1]}` : '', all && (n[1] || n[2]) ? `, dont ${[n[1] && `${n0(n[1])} avec un blessé hospitalisé`, n[2] && `${n0(n[2])} ${n[2] > 1 ? 'mortels' : 'mortel'}`].filter(Boolean).join(' et ')}` : '', '.'),
    near && h('p', {}, id.startsWith('97') ? 'Les pistes cyclables ne sont recensées qu’en métropole.' : near[0] < 3000 ? `Piste cyclable ou voie verte la plus proche : ${far(near[0])}.` : 'Aucune piste cyclable à moins de 3 km.', near[1] < near[0] && near[1] < 3000 ? ` Bande cyclable ou couloir de bus : ${far(near[1])}.` : ''),
    rule?.length > 0 && h('p', {}, h('b', {}, 'Zone à faibles émissions. '), `${CRITAIR(Math.min(...rule.map((f) => f.properties.vp || 9)) % 9).replace(/^l/, 'L').replace(/^a/, 'A')}. Règle déclarée par la ville, avec parfois des dérogations. À vérifier auprès d’elle.`),
    rule && !rule.length && /^(75|92|93|94)/.test(id) && h('p', {}, 'La zone à faibles émissions du Grand Paris n’est pas dans la base nationale : renseignez-vous auprès de votre mairie.')].filter(Boolean);
};

const land = async (at) => {
  const [x, y] = at, box = (d) => [x - d * 1.4, y - d, x + d * 1.4, y + d], ko = () => null;
  const [fields, wine, sites] = await Promise.all([wfsBox('RPG.LATEST:parcelles_graphiques', box(0.0014), '', 'geom', undefined, 'geom,code_group,surf_parc').catch(ko), wfs('AOC-VITICOLES:aire_parcellaire', 'geom', at).catch(ko), tileLists('lieux', tilesIn(box(0.01))).then((l) => l.flat()).catch(ko)]);
  const list = fields && crops(fields.map((f) => f.properties)), wasted = sites?.filter((s) => s[0] === 'friche').map((s) => [...s, distance(...at, s[1], s[2])]).filter((s) => s[5] <= 1000).sort((a, b) => a[5] - b[5]);
  if (!list && !wasted) throw new Error('aucune réponse');
  const names = [...new Set((wine || []).map((p) => p.denom).filter(Boolean))];
  return [list && h('p', {}, list.length ? h('b', {}, `Cultures à moins de 150 m environ : ${list.join(', ')}.`) : 'Aucun champ déclaré à moins de 150 m environ.', list.length ? ' Des traitements peuvent y être pratiqués.' : ''),
    names.length > 0 && h('p', {}, h('b', {}, 'Terrain classé en vignoble d’appellation : '), `${names.slice(0, 4).join(', ')}${names.length > 4 ? '…' : ''}.`),
    wasted && (wasted.length ? h('div', {}, h('p', {}, `${plural(wasted.length, 'friche')} à moins de 1 km, où un projet peut voir le jour :`), h('ul', { class: 'mini' }, wasted.slice(0, 4).map((s) => h('li', {}, h('i', { class: 'letter', style: `background:${LIEUX.friche.color};color:#fff` }, 'F'), h('span', {}, s[3], h('small', {}, `${far(s[5])}, ${s[4]}`)))))) : h('p', {}, 'Aucune friche recensée à moins de 1 km.')),
    h('p', { class: 'note' }, 'L’inventaire des friches est complété par les collectivités : il n’est pas complet partout.')].filter(Boolean);
};

const far = (d) => (d < 1000 ? `${n0(Math.round(d / 10) * 10)}\u00a0m` : `${(d / 1000).toFixed(1).replace('.', ',')}\u00a0km`);
const nearby = async (at) => {
  const list = await equipment(tilesIn([at[0] - 0.14, at[1] - 0.09, at[0] + 0.14, at[1] + 0.09]));
  const more = (await tileLists('lieux', tilesIn([at[0] - 0.14, at[1] - 0.09, at[0] + 0.14, at[1] + 0.09])).catch(() => [])).flat().filter((x) => x[0] !== 'friche');
  const best = {};
  for (const [k, lon, lat, name] of [...list, ...more]) { const d = distance(...at, lon, lat); if (!best[k] || d < best[k].d) best[k] = { d, name }; }
  return [h('ul', { class: 'mini' }, [...Object.entries(EQUIP), ['fs', LIEUX.fs], ['dechet', LIEUX.dechet]].map(([k, e]) => h('li', {}, h('i', { class: 'letter', style: `background:${e.color};color:#fff` }, e.text),
    h('span', {}, e.label, h('small', {}, best[k] && best[k].d < 9000 ? `${far(best[k].d)}${best[k].name ? `, ${best[k].name}` : ''}` : 'Aucun à moins de 9 km'))))),
    h('p', { class: 'note' }, 'Le plus proche de chaque type, à vol d’oiseau.')];
};

/** Collèges publics de secteur : la rue vient de l'IGN, le découpage de la carte scolaire. */
async function sector([lon, lat]) {
  const p = (await json(`${GEO}/geocodage/reverse?index=address&limit=1&lon=${lon}&lat=${lat}`)).features[0]?.properties;
  if (!p?.citycode || p.distance > 200) return [];
  const road = p.street || p.name || '', q = `code_insee="${p.citycode}"`, word = keyword(road).replace(/\W/g, '');
  const { results } = await json(eduUrl('fr-en-carte-scolaire-colleges-publics', `${q} and (secteur_unique="O"${word ? ` or search(type_et_libelle,"${word}")` : ''})`, 'type_et_libelle,n_de_voie_debut,n_de_voie_fin,parite,code_rne,secteur_unique'));
  return sectorOf(results, road, p.housenumber);
}
const versus = (v) => (typeof v !== 'number' ? '' : Math.abs(v) < 1 ? ', comme attendu' : `, ${plural(Math.abs(v), 'point')} ${v > 0 ? 'au-dessus' : 'au-dessous'} de l’attendu`);
/** Réussite au brevet et au bac, session la plus récente : Map(établissement → texte). */
async function exams(ids) {
  const out = new Map(), get = async (set, year, exam, n, rate, gap) => {
    const r = await json(eduUrl(set, `uai in (${ids})`, `uai,${year} as an,${n} as n,${rate} as taux,${gap} as va`) + `&order_by=${encodeURIComponent(`${year} desc`)}`).catch(() => ({ results: [] }));
    for (const x of r.results) if (!out.has(x.uai) && x.taux !== null && x.n >= 10) out.set(x.uai, `${exam} ${String(x.an).slice(0, 4)} : ${Math.round(x.taux)} % de réussite${versus(x.va)}`);
  };
  await Promise.all([get('fr-en-indicateurs-valeur-ajoutee-colleges', 'session', 'brevet', 'nb_candidats_g', 'taux_de_reussite_g', 'va_du_taux_de_reussite_g'), get('fr-en-indicateurs-de-resultat-des-lycees-gt_v2', 'annee', 'bac', 'presents_total', 'taux_reu_total', 'va_reu_total')]);
  return out;
}
const schools = async (at) => {
  const zone = sector(at).catch(() => null);
  const { results } = await json(eduUrl('fr-en-annuaire-education', `within_distance(position,geom'POINT(${at[0]} ${at[1]})',5km) and etat="OUVERT" and type_etablissement in ("Ecole","Collège","Lycée")`, 'identifiant_de_l_etablissement as uai,nom_etablissement as nom,type_etablissement as type,statut_public_prive as statut,position') + `&order_by=${encodeURIComponent(`distance(position,geom'POINT(${at[0]} ${at[1]})')`)}`);
  const list = results.filter((r) => r.position).map((r) => ({ ...r, d: distance(...at, r.position.lon, r.position.lat) })).sort((a, b) => a.d - b.d);
  const mine = await zone, near = [['Ecole', 3], ['Collège', 2], ['Lycée', 2]].flatMap(([t, n]) => list.filter((r) => r.type === t).slice(0, n));
  const far5 = (mine || []).filter((u) => !near.some((r) => r.uai === u));
  if (far5.length) near.push(...(await json(eduUrl('fr-en-annuaire-education', `identifiant_de_l_etablissement in (${far5.map((u) => `"${u}"`).join(',')})`, 'identifiant_de_l_etablissement as uai,nom_etablissement as nom,type_etablissement as type,statut_public_prive as statut,position')).catch(() => ({ results: [] }))).results.filter((r) => r.position && r.type === 'Collège').map((r) => ({ ...r, d: distance(...at, r.position.lon, r.position.lat) })));
  if (!near.length) return [h('p', {}, 'Aucun établissement à moins de 5 km.')];
  const ips = new Map(), ids = near.map((r) => `"${r.uai}"`).join(',');
  const marks = exams(ids);
  await Promise.all(['fr-en-ips-ecoles-ap2022', 'fr-en-ips-colleges-ap2023'].map(async (set) => {
    // L'indice social est un complément : son absence n'empêche pas d'afficher la liste.
    const r = await json(eduUrl(set, `uai in (${ids})`, 'uai,ips,rentree_scolaire')).catch(() => ({ results: [] }));
    for (const x of r.results) { const o = ips.get(x.uai); if (!o || x.rentree_scolaire > o.y) ips.set(x.uai, { y: x.rentree_scolaire, v: Math.round(+x.ips) }); }
  }));
  const exam = await marks, own = near.filter((r) => mine?.includes(r.uai));
  return [own.length ? h('p', {}, h('b', {}, `Collège public de secteur : ${own.map((r) => r.nom).join(' ou ')}.`), own.length > 1 ? ' Le découpage officiel laisse le choix entre eux, ou dépend du numéro.' : '') : h('p', {}, 'Collège de secteur non trouvé : demandez-le au département.'),
    h('ul', { class: 'mini' }, near.map((r) => h('li', {}, h('i', { class: 'letter', style: `background:${SCHOOL[r.type]};color:#fff` }, r.type === 'Ecole' ? 'É' : r.type[0]),
    h('span', {}, r.nom, h('small', {}, `${far(r.d)}, ${(r.statut || '').toLowerCase()}${ips.get(r.uai)?.v ? `, indice social ${ips.get(r.uai).v}` : ''}`), exam.has(r.uai) && h('small', {}, exam.get(r.uai)))))),
    h('p', { class: 'note' }, 'Distances à vol d’oiseau. L’indice de position sociale décrit le milieu des élèves, en moyenne autour de 105, et non la qualité de l’établissement. « L’attendu » est le résultat moyen d’établissements aux élèves comparables. Secteur donné d’après la carte scolaire publiée, à confirmer auprès du département.')];
};

/** Zones d'inondation potentielles de Vigicrues : par station, la hauteur d'eau qui atteint le terrain. */
export function floodLevels(zones) {
  const low = new Map();
  for (const z of zones) if (z.hauteurstation > 0) { const k = z.lbstationhydro || 'la plus proche', v = z.hauteurstation / 1000; if (!low.has(k) || v < low.get(k)) low.set(k, v); }
  return [...low];
}
const risks = async (at) => {
  const four = around(at), rgealti = (l) => json(`${GEO}/altimetrie/1.0/calcul/alti/rest/elevation.json?lon=${l.map((p) => p[0].toFixed(6)).join('|')}&lat=${l.map((p) => p[1].toFixed(6)).join('|')}&resource=ign_rge_alti_wld&zonly=true`).catch(() => null);
  const [flood, alt, sup] = await Promise.all([wfs('VIGINOND-DIFFUSION:zip', 'the_geom', at, 50, 'lbstationhydro,hauteurstation').then(floodLevels).catch(() => null), rgealti([at, ...four]), wfs('wfs_sup:assiette_sup_s', 'the_geom', at)]);
  const z = alt?.elevations?.[0], tilt = alt?.elevations?.length === 5 ? slope(alt.elevations.slice(1)) : null, pm = new Set(sup.map((s) => String(s.suptype).toLowerCase()).filter((s) => /^pm[13]$/.test(s)));
  return [z > -1000 && h('p', {}, `Altitude du terrain : ${z.toFixed(0)} m.`, tilt !== null && ` ${slopeText(tilt)}, environ ${Math.round(tilt)}\u00a0% au milieu de la parcelle.`),
    flood === null ? h('p', {}, 'Les cartes d’inondation ne répondent pas.') : flood.length ? h('p', {}, h('b', {}, 'Zone inondable. '), `Selon les cartes de l’État, l’eau peut atteindre ce terrain ${flood.map(([st, v]) => `à partir de ${v.toFixed(1).replace('.', ',')}\u00a0m à la station ${st}`).join(', ou ')}.`)
      : h('p', {}, 'Hors des zones d’inondation cartographiées par Vigicrues, qui ne couvrent qu’une partie des cours d’eau.'),
    h('p', {}, pm.size ? `Terrain couvert par un ${[...pm].map((s) => SUP[s].toLowerCase()).join(' et un ')}.` : 'Aucun plan de prévention des risques numérisé sur ce terrain. Cela ne prouve pas l’absence de risque.'),
    h('p', {}, h('a', { href: 'https://www.georisques.gouv.fr/', target: '_blank', rel: 'noopener noreferrer' }, 'Obtenir le rapport complet sur Géorisques'))].filter(Boolean);
};

const cache = new Map();
/** Blocs repliables ; chacun se charge à part, une panne n'affecte pas les autres. */
export function parcelContext(id, at) {
  if (cache.has(id)) return cache.get(id);
  const el = h('section', { class: 'context' }, h('h3', {}, 'Autour de cette parcelle'));
  for (const [title, src, fn] of [['Urbanisme', 'Géoportail de l’urbanisme', urbanism], ['Bâtiment et copropriété', 'IGN et DGFiP, Anah', estate], ['Énergie', 'ADEME', energy], ['Voisinage', 'INSEE', area], ['Déplacements', 'IGN, ministère de l’Intérieur, Geovelo et OpenStreetMap, transport.data.gouv.fr', moving], ['Commerces et services', 'INSEE, ANCT, ADEME', nearby], ['Écoles', 'Éducation nationale', schools], ['Réseau mobile', 'Arcep', phones], ['Champs et friches', 'IGN, INAO, Cerema (Cartofriches)', land], ['Risques et terrain', 'Vigicrues, IGN, Géoportail de l’urbanisme', risks]]) {
    const body = h('div', { class: 'body' });
    const run = () => {
      body.replaceChildren(h('p', { class: 'sub' }, 'Chargement…'));
      fn(at, id).then((kids) => body.replaceChildren(...kids.flat(), h('p', { class: 'src' }, `Source : ${src}`)))
        .catch((e) => { console.warn(title, e); body.replaceChildren(h('p', { class: 'sub' }, 'Ce service public ne répond pas. '), h('button', { class: 'link', onclick: run }, 'Réessayer')); });
    };
    el.append(h('details', { open: title === 'Urbanisme' || title === 'Énergie' }, h('summary', {}, title), body));
    run();
  }
  if (cache.size > 30) cache.delete(cache.keys().next().value);
  cache.set(id, el);
  return el;
}
