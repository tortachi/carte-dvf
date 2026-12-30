// Rubrique « Trains et réseaux » de la fiche : voie ferrée, poste électrique, station d'épuration, canalisations.
import { wfsBox } from './acces.js';
import { inPolygon } from './base.js';
import { toLine } from './autour.js';
import * as points from './points.js';
import { fluid, pipesAt } from './reseaux.js';
import { far, h } from './ui.js';

const flat = (l) => l.flatMap((p) => p.slice(0, 2));
/** Distance en mètres d'un point à une ligne ou une surface ; 0 à l'intérieur. */
export function reachOf([x, y], { type, coordinates: c }) {
  if (type === 'LineString') return toLine([x, y], flat(c));
  if (type === 'MultiLineString') return Math.min(...c.map((l) => toLine([x, y], flat(l))));
  const shapes = type === 'Polygon' ? [c] : type === 'MultiPolygon' ? c : [];
  return Math.min(Infinity, ...shapes.map(([ring]) => (inPolygon(x, y, ring) ? 0 : toLine([x, y], flat(ring)))));
}
/** Sorte de voie, pour qui habite à côté. Les voies de garage et les lignes fermées ne comptent pas. */
export const track = ({ nature, usage, position_par_rapport_au_sol: level }) =>
  /rail/.test(usage ?? '')
    ? null
    : nature === 'LGV' || nature === 'Voie ferrée principale'
      ? +level < 0
        ? 'tunnel'
        : nature === 'LGV'
          ? 'lgv'
          : 'train'
      : nature === 'Tramway' && !(+level < 0)
        ? 'tram'
        : nature === 'Métro'
          ? +level < 0
            ? 'metro'
            : 'aerien'
          : null;
/** La plus proche de chaque sorte, dans la limite demandée : { train: 120, tram: 640 }. */
export function nearest(at, features, kindOf, limit) {
  const best = {};
  for (const f of features) {
    const k = kindOf(f.properties),
      d = k ? reachOf(at, f.geometry) : Infinity;
    if (d <= limit && d < (best[k] ?? Infinity)) best[k] = d;
  }
  return best;
}
const TRACKS = {
  train: 'Voie ferrée',
  lgv: 'Ligne à grande vitesse',
  tram: 'Tramway',
  aerien: 'Métro aérien',
  tunnel: 'Voie ferrée en tunnel',
  metro: 'Métro souterrain',
};
const ALOUD = ['train', 'lgv', 'aerien']; // ce qui s'entend de loin
const RAIL = 1000,
  POST = 500,
  PLANT = 1000;
const read = async (layer, [x, y], limit, where, fields, kindOf) => {
  const b = limit / 110540,
    a = limit / (111320 * Math.cos((y * Math.PI) / 180));
  return nearest([x, y], await wfsBox(layer, [x - a, y - b, x + a, y + b], where, 'geometrie', undefined, fields), kindOf, limit);
};
const near = (label, d) => h('p', {}, h('b', {}, d < 5 ? `${label} sur place` : `${label} à ${far(Math.max(10, d))}`), '.');

export async function networks(at, id, mark) {
  const ko = (e) => void console.warn('Réseaux', e);
  const [rail, post, plant, pipes] = await Promise.all([
    read(
      'BDTOPO_V3:troncon_de_voie_ferree',
      at,
      RAIL,
      "etat_de_l_objet='En service'",
      'geometrie,nature,usage,position_par_rapport_au_sol',
      track,
    ).catch(ko),
    read('BDTOPO_V3:poste_de_transformation', at, POST, '', 'geometrie', () => 'd')
      .then((r) => r.d ?? null)
      .catch(ko),
    read('BDTOPO_V3:zone_d_activite_ou_d_interet', at, PLANT, "nature LIKE 'Station d%puration'", 'geometrie', () => 'd')
      .then((r) => r.d ?? null)
      .catch(ko),
    pipesAt(at).catch(ko),
  ]);
  if (!rail && post === undefined && plant === undefined && !pipes) throw new Error('aucune réponse');
  const loud = rail && Math.min(...ALOUD.map((k) => rail[k] ?? Infinity)),
    tracks = rail && Object.keys(TRACKS).filter((k) => k in rail);
  mark(points.networks({ train: loud, post, plant }), !!rail && post !== undefined && plant !== undefined, !pipes);
  const first = tracks?.sort((a, b) => rail[a] - rail[b])[0];
  return [
    !rail
      ? 'voies ferrées non lues'
      : first
        ? `${TRACKS[first].toLowerCase()} à ${far(Math.max(10, rail[first]))}`
        : 'aucune voie ferrée à 1 km',
    tracks?.map((k) => near(TRACKS[k], rail[k])),
    rail && !tracks.length && h('p', {}, 'Aucune voie ferrée en service à moins de 1 km.'),
    loud <= 300 && h('p', {}, 'Visitez aux heures de pointe, fenêtre ouverte, pour entendre passer les trains.'),
    post != null && near('Poste électrique', post),
    post === null && h('p', {}, 'Aucun poste électrique à moins de 500 m.'),
    plant != null && near('Station d’épuration des eaux usées', plant),
    plant === null && h('p', {}, 'Aucune station d’épuration à moins de 1 km.'),
    pipes?.map(([what, who]) =>
      h(
        'p',
        {},
        h('b', {}, `Une grande canalisation ${fluid(what)} passe à proximité`),
        who ? ` (exploitant : ${who}).` : '.',
        ' Son tracé public est volontairement imprécis, de quelques centaines de mètres. La mairie connaît les règles pour construire.',
      ),
    ),
    pipes?.length === 0 && h('p', {}, 'Aucune grande canalisation de gaz, de pétrole ou de produits chimiques signalée ici.'),
    h('p', {}, h('a', { href: `reseaux/#c=${at[1].toFixed(4)},${at[0].toFixed(4)},13` }, 'Voir la carte des réseaux')),
  ];
}
