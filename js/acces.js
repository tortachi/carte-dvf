// Accès aux services publics et aux fichiers par carreaux, communs aux couches de la carte et à la fiche d'une parcelle.
import { tilesIn } from './core.js';
import { dated, first } from './copie.js';
import { trace } from './journal.js';
import { n0, plural } from './ui.js';

export const GEO = 'https://data.geopf.fr';
export const ADEME = 'https://data.ademe.fr/data-fair/api/v1/datasets/dpe03existant/lines';
const EDU = 'https://data.education.gouv.fr/api/explore/v2.1/catalog/datasets';
export const DPE = { A: '#009c6d', B: '#52b153', C: '#78bd76', D: '#f4e70f', E: '#f0b50f', F: '#eb8235', G: '#d7221f' };
export const SCHOOL = { Ecole: '#1d5fd1', Collège: '#7a3fb0', Lycée: '#0b7a5c' };

/** Un service public répond parfois en erreur à une bonne question, puis répond bien : on redemande une fois. */
export async function json(url, signal, again = /^https:/.test(url)) {
  let status = 0; // 0 : aucune réponse, connexion coupée
  try {
    const r = await fetch(url, { signal: signal ?? AbortSignal.timeout(15000) });
    status = r.status;
    if (!r.ok) throw new Error(`HTTP ${status}`);
    return await r.json();
  } catch (e) {
    // Ni après une longue attente ou un abandon, ni quand la réponse est claire : absent, ou trop de demandes.
    const passing = status === 400 || status >= 500 || (!status && e instanceof TypeError);
    if (!again || !passing) {
      if (!signal?.aborted) trace(url, e); // un abandon voulu n'est pas une panne
      throw e;
    }
    await new Promise((ok) => setTimeout(ok, 700));
    if (signal?.aborted) throw e;
    return json(url, signal, false);
  }
}
export const eduUrl = (set, where, select, limit = 100) =>
  `${EDU}/${set}/records?limit=${limit}&select=${encodeURIComponent(select)}&where=${encodeURIComponent(where)}`;
export const latlon = (s) => {
  const [a, b] = s.split(',').map(Number);
  return [b, a];
};
const DPE_FIELDS =
  'etiquette_dpe,etiquette_ges,surface_habitable_logement,type_batiment,periode_construction,date_etablissement_dpe,adresse_ban,cout_total_5_usages,_geopoint';

/** Base du serveur d'une copie privée (serveur/api.mjs). « k » : nom de la copie. */
export async function base(k, path, query, signal) {
  const r = await json(`api/${path}?${new URLSearchParams(query)}`, signal ?? AbortSignal.timeout(5000));
  dated(k, r.copie);
  return r;
}
/** Diagnostics énergétiques : « where » suit la forme de l'ADEME, « local » celle de la base du serveur. */
export const ratings = (where, local, size, signal) =>
  first(
    'dpe',
    () => base('dpe', 'dpe', { ...local, limite: size }, signal),
    () => json(`${ADEME}?size=${size}&${where}&select=${DPE_FIELDS}&sort=-date_etablissement_dpe`, signal),
  );
/** Adresse la plus proche d'un point : ses propriétés, ou rien. */
export const addressAt = ([lon, lat]) =>
  first(
    'adresses',
    () => base('adresses', 'lieu', { lon, lat }),
    () => json(`${GEO}/geocodage/reverse?index=address&limit=1&lon=${lon}&lat=${lat}`),
  ).then((r) => r.features[0]?.properties);

const tileCache = new Map(),
  TILES_HELD = 300; // carreaux gardés en mémoire ; une longue visite ne doit pas la remplir
/** Listes rangées par carreaux de 0,2° ; un carreau absent est un carreau vide. */
export function tileLists(folder, tiles) {
  const load = async (k) => {
    const r = await fetch(`data/${k}.json`, { signal: AbortSignal.timeout(15000) });
    if (r.status === 404) return [];
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  };
  return Promise.all(
    tiles
      .map((t) => `${folder}/${t}`)
      .map((k) => {
        if (!tileCache.has(k))
          tileCache.set(
            k,
            load(k).catch((e) => {
              tileCache.delete(k);
              trace(`data/${k}.json`, e);
              throw e;
            }),
          );
        const tile = tileCache.get(k);
        // Remis en fin de liste : le carreau le plus anciennement lu part d'abord.
        tileCache.delete(k);
        tileCache.set(k, tile);
        if (tileCache.size > TILES_HELD) tileCache.delete(tileCache.keys().next().value);
        return tile;
      }),
  );
}
// Carreaux de 0,025° pour les copropriétés, trop nombreuses dans les grandes villes.
export const coproTiles = async (box) => (await tileLists('copro', tilesIn(box.map((x) => x * 8)))).flat();
/** Aménagements cyclables ; un tronçon est rangé dans le carreau de 0,1° où il commence. */
export const lanes = async (box) => (await tileLists('velo', tilesIn(box.map((x) => x * 2)))).flat();
export const coproText = (c) =>
  [
    plural(c[3], 'logement'),
    c[4] > c[3] && `${n0(c[4])} lots en tout`,
    c[5] && `construite ${/^\d/.test(c[5]) ? 'de ' : ''}${c[5]}`,
    c[6] && `règlement de ${c[6]}`,
  ]
    .filter(Boolean)
    .join(', ');
export const managerText = (c) =>
  /^(bénévole|professionnel)$/.test(c[7]) ? `Syndic ${c[7]}` : c[7] ? `Syndic : ${c[7]}` : 'Syndic non déclaré';
export const equipment = async (tiles) => (await tileLists('equip', tiles)).flat();
export const wfsBox = async (layer, [w, s, e, n], where, geom, signal, fields = '') => {
  const q = new URLSearchParams({
    SERVICE: 'WFS',
    VERSION: '2.0.0',
    REQUEST: 'GetFeature',
    OUTPUTFORMAT: 'application/json',
    SRSNAME: 'EPSG:4326',
    COUNT: 5000,
    TYPENAMES: layer,
    CQL_FILTER: `BBOX(${geom},${[w, s, e, n].map((x) => x.toFixed(5))},'EPSG:4326')${where ? ` AND ${where}` : ''}`,
    ...(fields && { PROPERTYNAME: fields }),
  });
  return (await json(`${GEO}/wfs/ows?${q}`, signal)).features.filter((f) => f.geometry);
};
export const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');

/** Centre d'une parcelle, d'après sa référence cadastrale. */
export async function parcelPoint(id) {
  const f = (await json(`${GEO}/geocodage/search?index=parcel&limit=1&q=${id}`)).features[0];
  return f?.properties.id === id ? f.geometry.coordinates : null;
}
/** Objets du Géoportail qui touchent un point. */
export const wfs = async (layer, geom, [lon, lat], count = 30, fields = '') => {
  const q = new URLSearchParams({
    SERVICE: 'WFS',
    VERSION: '2.0.0',
    REQUEST: 'GetFeature',
    OUTPUTFORMAT: 'application/json',
    COUNT: count,
    TYPENAMES: layer,
    CQL_FILTER: `INTERSECTS(${geom},SRID=4326;POINT(${lon} ${lat}))`,
    ...(fields && { PROPERTYNAME: fields }),
  });
  return (await json(`${GEO}/wfs?${q}`)).features.map((f) => f.properties);
};
