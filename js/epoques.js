// Règles de la page « Remonter le temps » : époques, tuiles, lieux à voir, adresse de la page.
const WMTS =
  'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}';
const photo = (id, label, layer, year, more = {}) => ({ id, label, year, group: 'Photos aériennes', style: 'normal', format: 'jpeg', min: 6, max: 18, layer: `ORTHOIMAGERY.ORTHOPHOTOS${layer}`, ...more }); // prettier-ignore
const old = { style: 'BDORTHOHISTORIQUE', format: 'png' };
const map = (id, label, layer, year, more) => ({ id, label, year, group: 'Cartes anciennes', style: 'normal', format: 'jpeg', max: 15, layer, ...more }); // prettier-ignore
/** « year » : le recensement le plus proche, pour dire combien d'habitants la commune comptait alors ; null s'il n'y en a pas. */
export const ERAS = [
  map('cassini', 'Vers 1750 (Cassini)', 'BNF-IGNF_GEOGRAPHICALGRIDSYSTEMS.CASSINI', null, { format: 'png', min: 6, max: 14 }),
  map('etatmajor', '1820-1866 (état-major)', 'GEOGRAPHICALGRIDSYSTEMS.ETATMAJOR40', null, { min: 6 }),
  map('carte1950', 'Carte de 1950', 'GEOGRAPHICALGRIDSYSTEMS.MAPS.SCAN50.1950', 1954, { style: 'SCAN50_1950', min: 3 }),
  photo('1950', '1950-1965', '.1950-1965', 1954, old),
  photo('1965', '1965-1980', '.1965-1980', 1975, old),
  photo('1980', '1980-1995', '.1980-1995', 1990, old),
  photo('2000', '2000-2005', '2000-2005', 1999),
  photo('2006', '2006-2010', '2006-2010', 2010),
  photo('2011', '2011-2015', '2011-2015', 2015),
  photo('2016', '2016-2020', '2016-2020', 2020, { max: 19 }),
  photo('auj', 'Aujourd’hui', '', Infinity, { min: 0, max: 19 }),
];
export const era = (id) => ERAS.find((e) => e.id === id);
export const tiles = (e) => `${WMTS}&LAYER=${e.layer}&STYLE=${e.style}&FORMAT=image/${e.format}`;
/** Adresse de l'image qui couvre un point : elle dit si l'époque existe à cet endroit. */
export function sample(e, [lon, lat], zoom = 14) {
  const z = Math.max(e.min, Math.min(e.max, zoom)),
    n = 2 ** z,
    x = Math.floor(((lon + 180) / 360) * n),
    y = Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n);
  return tiles(e).replace('{z}', z).replace('{x}', x).replace('{y}', y);
}

/** Lieux méconnaissables : [nom, ce qu'il y avait, latitude, longitude, zoom, époque de gauche]. Chacun a été vérifié à l'image. */
export const PLACES = [
  ['Disneyland Paris', 'des champs de blé jusqu’aux années 1980', 48.87, 2.782, 14],
  ['La Défense', 'un quartier de petites maisons et d’ateliers', 48.8915, 2.241, 14.5],
  ['Aéroport de Roissy', 'des champs autour d’un village', 49.009, 2.553, 13.3],
  ['La Grande-Motte', 'une plage et des étangs, sans une maison', 43.561, 4.083, 14],
  ['Lac de Serre-Ponçon', 'une vallée habitée, noyée vers 1960', 44.52, 6.35, 12.8],
  ['Port de Fos-sur-Mer', 'des marais au bord de la Méditerranée', 43.415, 4.865, 12.8],
  ['Le Cap d’Agde', 'des vignes et des étangs', 43.281, 3.512, 14],
  ['Val Thorens', 'un alpage à 2 300 m', 45.298, 6.58, 14.3],
  ['Villeneuve-d’Ascq', 'trois villages et leurs champs', 50.625, 3.14, 13.5],
  ['Grenoble, le village olympique', 'un aérodrome', 45.163, 5.738, 14.3],
  ['Le tunnel sous la Manche', 'des champs près de Calais', 50.925, 1.8, 13.3],
  ['Le Stade de France', 'des usines à gaz', 48.9245, 2.36, 15],
  ['Kourou', 'un village et la forêt, avant les fusées', 5.165, -52.65, 13.5],
  ['Soulac-sur-Mer', 'une plage plus large : la mer avance', 45.498, -1.137, 14.5],
];

export const DEFAULTS = { avant: '1950', apres: 'auj' };
/** Lit « #c=lat,lon,zoom&a=1950&b=auj » ; ce qui manque ou n'existe pas reprend sa valeur habituelle. */
export function readView(hash) {
  const p = new URLSearchParams(hash.replace(/^#/, '')),
    [lat, lon, zoom] = (p.get('c') ?? '').split(',').map(Number),
    one = (k, d) => (era(p.get(k)) ? p.get(k) : d);
  return {
    avant: one('a', DEFAULTS.avant),
    apres: one('b', DEFAULTS.apres),
    at: Math.abs(lat) <= 85 && Math.abs(lon) <= 180 && zoom > 0 && zoom < 20 ? { center: [lon, lat], zoom } : null,
  };
}
export const writeView = ({ lat, lng }, zoom, { avant, apres }) =>
  `#c=${lat.toFixed(4)},${lng.toFixed(4)},${zoom.toFixed(1)}&a=${avant}&b=${apres}`;
