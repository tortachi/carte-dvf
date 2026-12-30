// Réseaux de toute la France pour la page « Carte des réseaux » : data/reseaux/{réseau}.json
// Sources : BD TOPO de l'IGN ; Géorisques pour les centrales nucléaires. Un fichier en panne est repris du site en ligne.
import { mkdir, access, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { distance } from '../js/base.js';
import { LIMIT, page, retry, shrunk, thin, within } from './editions.mjs';

const WFS = 'https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=',
  ONLINE = process.env.PREVIOUS_DATA || 'https://tortachi.github.io/carte-dvf/data/',
  NUCLEAR = 'https://www.georisques.gouv.fr/services?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=ms:INSTALLATIONS_NUCLEAIRES',
  OUT = new URL('../data/reseaux/', import.meta.url),
  PART = 5000; // objets par réponse, maximum du service

/** Tous les objets d'une couche, quatre pages à la fois. */
async function features(layer, where, fields) {
  const url = `${WFS}${layer}${where ? `&CQL_FILTER=${encodeURIComponent(where)}` : ''}`,
    n = +(await (await page(`${url}&RESULTTYPE=hits`)).text()).match(/numberMatched="(\d+)"/)?.[1];
  if (!n) throw new Error('aucun objet');
  const starts = Array.from({ length: Math.ceil(n / PART) }, (_, i) => i * PART),
    out = [];
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (starts.length) {
        const q = `&SRSNAME=EPSG:4326&OUTPUTFORMAT=application/json&COUNT=${PART}&STARTINDEX=${starts.shift()}&SORTBY=cleabs&PROPERTYNAME=${fields}`;
        out.push(...(await retry(async () => (await page(url + q)).json(), 3)).features);
      }
    }),
  );
  if (out.length < n) throw new Error(`${out.length} objets sur ${n}`);
  return out.filter((f) => f.geometry);
}
/** Met bout à bout les tronçons d'une même sorte qui se touchent, tant qu'aucun autre ne part du même point. */
export function chain(lines) {
  const key = (p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`,
    ends = new Map(),
    left = new Set(lines);
  for (const l of lines) for (const p of [l[0], l.at(-1)]) (ends.get(key(p)) ?? ends.set(key(p), []).get(key(p))).push(l);
  const next = (p, own) => {
    const all = ends.get(key(p));
    return all.length === 2 ? all.find((l) => l !== own && left.has(l)) : undefined;
  };
  const out = [];
  for (const first of lines) {
    if (!left.delete(first)) continue;
    let path = [...first];
    for (let side = 0; side < 2; side++) {
      let last = first;
      for (let l; (l = next(path.at(-1), last)); last = l) {
        left.delete(l);
        path = path.concat((key(l[0]) === key(path.at(-1)) ? l : [...l].reverse()).slice(1));
      }
      path.reverse();
    }
    out.push(path);
  }
  return out;
}
const units = (x) => Math.round(x * 1e4); // environ 10 m
/** [sorte, x, y, dx, dy, …] : des écarts courts, en dix-millièmes de degré. « network » y ajoute le nom, s'il existe. */
export function packed(kind, path) {
  const out = [kind];
  let x = 0,
    y = 0;
  for (const p of path) {
    const [a, b] = [units(p[0]), units(p[1])];
    if (out.length > 1 && a === x && b === y) continue;
    out.push(a - x, b - y);
    [x, y] = [a, b];
  }
  return out;
}
/** « nameOf » : nom à garder ; deux tronçons de noms différents ne sont pas mis bout à bout. */
export function network(list, kindOf, nameOf = () => '') {
  const groups = new Map();
  for (const f of list) {
    const k = kindOf(f.properties);
    if (k === null) continue;
    const name = nameOf(f.properties) ?? '',
      id = `${k}|${name}`,
      g = groups.get(id) ?? groups.set(id, { k, name, lines: [] }).get(id);
    for (const l of f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates)
      g.lines.push(l.map((p) => p.slice(0, 2)));
  }
  return [...groups.values()].flatMap(({ k, name, lines }) =>
    chain(lines)
      .map((l) => packed(k, thin(l, 0.0002)))
      .filter((l) => l.length > 4)
      .map((l) => (name ? [...l, name] : l)),
  );
}
/** Milieu de l'emprise, sans l'altitude que l'IGN donne pour certains objets. */
export const middle = ({ coordinates }) => {
  const points = [],
    walk = (c) => (typeof c[0] === 'number' ? points.push(c) : c.forEach(walk));
  walk(coordinates);
  return [0, 1].map((i) => {
    const l = points.map((p) => p[i]);
    return units((l.reduce((a, b) => Math.min(a, b)) + l.reduce((a, b) => Math.max(a, b))) / 2);
  });
};
/** Tension en kV → 2 pour 400, 1 pour 225, 0 au-dessous ; null si la ligne est hors service. */
export const voltage = ({ voltage: v }) => (v === 'Hors tension' ? null : parseInt(v) >= 400 ? 2 : parseInt(v) >= 225 ? 1 : 0);
/** 1 pour une ligne à grande vitesse, 0 pour une autre ; null si aucun train n'y passe encore ou n'y passe plus. */
export const railway = ({ nature, usage, etat_de_l_objet: state }) =>
  state !== 'En service' || /rail/.test(usage ?? '') ? null : nature === 'LGV' ? 1 : 0;
/** Centrales nucléaires en service, d'après la liste des installations nucléaires de Géorisques : [longitude, latitude, nom]. */
export const reactors = (xml) =>
  [...xml.matchAll(/<gml:pos>([\d.-]+) ([\d.-]+)<\/gml:pos>[\s\S]*?<ms:nom_inst>([^<]+)</g)]
    .map(([, lat, lon, name]) => [+lon, +lat, name.trim()])
    .filter(([, , name]) => /^Centrale nucléaire d/.test(name) && !/Fessenheim|Réacteur 1/.test(name));
/** Sorte de centrale : 0 autre, 2 eau, 3 soleil, 4 combustible, 5 chaleur du sol, 6 mer ; 1 est réservé au nucléaire, que l'IGN ne précise pas.
 *  Rend null pour les parcs éoliens, dessinés mât par mât, et pour ce qui n'est pas une centrale. */
export function plant({ nature_detaillee: kind, toponyme }) {
  if (/éolien/.test(kind ?? '') || /^(Poste|Pylone|Sous-Station|Relais|Ancien)/.test(toponyme ?? '')) return null;
  const i = [/hydroélectrique/, /photovoltaïque/, /thermique/, /géothermique/, /hydrolienne|marémotrice/].findIndex((re) =>
    re.test(kind ?? ''),
  );
  if (i === 2 && /géothermique/.test(kind)) return 5;
  return i < 0 ? 0 : i + 2;
}
/** 1 pour un canal, 0 pour une rivière. */
export const waterway = ({ nature, etat_de_l_objet: state }) =>
  state && state !== 'En service' ? null : /^Canal/.test(nature ?? '') ? 1 : 0;
/** 2 pour une télécabine ou un téléphérique, 1 pour un télésiège, 0 pour un téléski ou un tapis. */
export const lift = ({ nature, etat_de_l_objet: state }) =>
  state !== 'En service' ? null : /^Télécabine/.test(nature) ? 2 : nature === 'Télésiège' ? 1 : 0;
const long = (line) => line.slice(1).reduce((s, p, i) => s + distance(line[i][0], line[i][1], p[0], p[1]), 0);
/** Les barrages qui ont un nom, et ceux de 200 m et plus : l'IGN dessine aussi des milliers de petites digues d'étang. */
export const dam = ({ geometry, properties }) =>
  /barrage|digue|écluse/i.test(properties.toponyme ?? '') || (geometry.type === 'LineString' && long(geometry.coordinates) >= 200);
const named = (f, ...more) => [...middle(f.geometry), ...more, f.properties.toponyme || 0];

export const NETS = {
  electricite: async () => network(await features('BDTOPO_V3:ligne_electrique', '', 'geometrie,voltage'), voltage),
  trains: async () =>
    network(
      await features(
        'BDTOPO_V3:troncon_de_voie_ferree',
        "nature IN ('LGV','Voie ferrée principale')",
        'geometrie,nature,usage,etat_de_l_objet',
      ),
      railway,
    ),
  postes: async () => (await features('BDTOPO_V3:poste_de_transformation', '', 'geometrie,toponyme')).map((f) => named(f)),
  centrales: async () => {
    const all = await features(
        'BDTOPO_V3:zone_d_activite_ou_d_interet',
        "nature='Centrale électrique'",
        'geometrie,nature_detaillee,toponyme',
      ),
      nuclear = reactors(await (await page(NUCLEAR)).text());
    if (nuclear.length < 15) throw new Error(`${nuclear.length} centrales nucléaires`);
    return all
      .filter((f) => plant(f.properties) !== null)
      .map((f) => named(f, plant(f.properties)))
      .filter(([x, y, kind]) => kind || !nuclear.some(([lon, lat]) => distance(lon, lat, x / 1e4, y / 1e4) < 2500))
      .concat(nuclear.map(([lon, lat, name]) => [units(lon), units(lat), 1, name]));
  },
  eoliennes: async () =>
    (await features('BDTOPO_V3:construction_ponctuelle', "nature='Eolienne'", 'geometrie,hauteur')).map((f) => [
      ...middle(f.geometry),
      Math.round(f.properties.hauteur) || 0,
    ]),
  epuration: async () =>
    (await features('BDTOPO_V3:zone_d_activite_ou_d_interet', "nature LIKE 'Station d%puration'", 'geometrie,toponyme')).map((f) =>
      named(f),
    ),
  navigation: async () =>
    network(
      await features(
        'BDTOPO_V3:troncon_hydrographique',
        'navigabilite=true',
        'geometrie,nature,etat_de_l_objet,cpx_toponyme_de_cours_d_eau',
      ),
      waterway,
      (p) => p.cpx_toponyme_de_cours_d_eau?.split('/')[0],
    ),
  barrages: async () =>
    (await features('BDTOPO_V3:construction_lineaire', "nature='Barrage'", 'geometrie,toponyme')).filter(dam).map((f) => named(f)),
  remontees: async () =>
    network(await features('BDTOPO_V3:transport_par_cable', '', 'geometrie,nature,toponyme,etat_de_l_objet'), lift, (p) => p.toponyme),
  aeroports: async () =>
    (await features('BDTOPO_V3:aerodrome', '', 'geometrie,nature,categorie,toponyme,etat_de_l_objet'))
      .filter((f) => f.properties.etat_de_l_objet === 'En service')
      .map((f) => named(f, /^H/.test(f.properties.nature) ? 0 : f.properties.categorie === 'Internationale' ? 2 : 1)),
};
async function main() {
  await mkdir(OUT, { recursive: true });
  for (const [name, read] of Object.entries(NETS)) {
    const file = new URL(`${name}.json`, OUT),
      before = () =>
        fetch(`${ONLINE}reseaux/${name}.json`, { signal: AbortSignal.timeout(60000) }).then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.text();
        });
    try {
      const list = await within(LIMIT / 3, read),
        old = await before()
          .then((t) => JSON.parse(t).length)
          .catch(() => 0);
      if (list.length < 300 || shrunk(list.length, old)) throw new Error(`${list.length} objets au lieu de ${old}`);
      const text = JSON.stringify(list);
      await writeFile(file, text);
      console.log(`${name} : ${list.length} objets, ${Math.round(text.length / 1000)} ko`);
    } catch (e) {
      console.warn(`::warning::Réseau « ${name} » indisponible : ${e.message}`);
      if (await access(file).then(() => false, () => true)) await before().then((t) => writeFile(file, t)).catch(() => {}); // prettier-ignore
    }
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
