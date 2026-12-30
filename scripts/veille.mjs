// Vérifie que les services publics lus en direct par le navigateur existent toujours sous le même nom.
// Une couche renommée par son producteur disparaît de la carte sans qu'aucun test ne le voie.
// Usage : node scripts/veille.mjs   (une ligne « ::warning:: » par problème)
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CLAY } from '../js/argile.js';

const GEO = 'https://data.geopf.fr/';
/** Tout le code du navigateur : un service est trouvé quel que soit le fichier qui l'appelle. */
export const browserCode = (dir = new URL('../js/', import.meta.url)) =>
  readdirSync(dir)
    .map((f) => readFileSync(new URL(f, dir), 'utf8'))
    .join('\n');
/** Services appelés par ce code : noms de couches et adresses des légendes. */
export function services(src) {
  const all = (re) => [...new Set([...src.matchAll(re)].map((m) => m[1]))];
  return {
    wmts: [...all(/\bwmts\(\s*'([^']+)'/g), ...all(/\binsee\('([^']+)'\)/g).map((l) => `INSEE.FILOSOFI.${l}.SECRET`)],
    wms: all(/\bwms\(\s*'([^']+)'/g),
    wfs: all(/\b(?:wfs(?:Box)?|read|sitesIn)\(\s*'([^':]+:[^']+)'/g),
    images: all(/\$\{GEO\}\/(annexes\/[^`$]+\.png)`/g),
  };
}
const get = async (url) => {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(60000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.text();
    } catch (e) {
      if (i === 3) throw e;
      await new Promise((ok) => setTimeout(ok, 5000 * i));
    }
  }
};
const SITE = 'https://tortachi.github.io/carte-dvf/';
/** Une date « 2026-12-28 » de plus de 62 jours, ou illisible. */
export const stale = (date, now = Date.now()) => !(now - Date.parse(date) < 62 * 86400000);
async function main() {
  const s = services(browserCode());
  let bad = 0;
  const warn = (t) => {
    bad++;
    console.log(`::warning::${t}`);
  };
  const names = async (kind, url, tag) => {
    const xml = await get(GEO + url).catch((e) => warn(`Liste ${kind} de l'IGN : ${e.message}`));
    if (xml)
      for (const l of s[kind]) if (!xml.includes(`<${tag}>${l}</${tag}>`)) warn(`Couche ${l} introuvable dans le service ${kind} de l'IGN`);
  };
  const EDU = 'https://data.education.gouv.fr/api/explore/v2.1/catalog/datasets/';
  const probes = {
    ...Object.fromEntries(s.images.map((i) => [`Légende ${i.split('/').pop()}`, GEO + i])),
    'Recherche d’adresse': `${GEO}geocodage/search?q=bordeaux&limit=1`,
    'Diagnostics ADEME':
      'https://data.ademe.fr/data-fair/api/v1/datasets/dpe03existant/lines?size=1&select=etiquette_dpe,surface_habitable_logement,adresse_ban,_geopoint',
    'Base des adresses (copies privées)': 'https://adresse.data.gouv.fr/data/ban/adresses/latest/csv/adresses-976.csv.gz',
    'Trajets IGN': `${GEO}navigation/isochrone?resource=bdtopo-valhalla&point=-0.5735,44.8405&costType=time&costValue=15&timeUnit=minute&profile=pedestrian&crs=EPSG:4326`,
    'Risques, catastrophes naturelles': 'https://www.georisques.gouv.fr/api/v1/gaspar/catnat?code_insee=33063&page_size=1',
    'Risques recensés': 'https://www.georisques.gouv.fr/api/v1/gaspar/risques?code_insee=33063',
    'Liste des communes': 'https://geo.api.gouv.fr/departements/976/communes?fields=nom,code,codesPostaux,mairie,centre,population',
    'Permis de construire': 'https://data.statistiques.developpement-durable.gouv.fr/dido/api/v1/datasets/6513f0189d7d312c80ec5b5b',
    Écoles: `${EDU}fr-en-annuaire-education/records?limit=1&select=nom_etablissement,type_etablissement,statut_public_prive,position`,
  };
  await Promise.all([
    names('wmts', 'wmts?SERVICE=WMTS&REQUEST=GetCapabilities', 'ows:Identifier'),
    names('wms', 'wms-v/ows?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetCapabilities', 'Name'),
    names('wfs', 'wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetCapabilities', 'Name'),
    // Le fichier des argiles pèse 122 Mo : on n'en lit que l'en-tête.
    fetch(CLAY, { headers: { Range: 'bytes=0-6' }, signal: AbortSignal.timeout(60000) })
      .then(async (r) => {
        if (r.status !== 206) await r.body?.cancel();
        if (r.status !== 206 || (await r.text()) !== 'PMTiles') warn('Carte des sols argileux : lecture partielle impossible');
      })
      .catch((e) => warn(`Carte des sols argileux : ${e.message}`)),
    // Lus une fois par mois : au-delà de deux mois, la récolte échoue sans bruit.
    get(`${SITE}data/risques/33.json`)
      .then((t) => stale(JSON.parse(t).lu) && warn(`Risques par commune : pas relus depuis le ${JSON.parse(t).lu}`))
      .catch((e) => warn(`Risques par commune : ${e.message}`)),
    ...Object.entries(probes).map(([name, url]) => get(url).catch((e) => warn(`${name} : ${e.message}`))),
  ]);
  console.log(
    `${s.wmts.length + s.wms.length + s.wfs.length} couches et ${Object.keys(probes).length} services contrôlés, ${bad} en défaut`,
  );
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
