// Points des couches lues en direct, une fonction par couche. Module lu quand un visiteur affiche la première.
import { boxOf, tilesIn } from './core.js';
import {
  cap,
  coproText,
  coproTiles,
  DPE,
  eduUrl,
  equipment,
  json,
  lanes,
  latlon,
  managerText,
  ratings,
  SCHOOL,
  tileLists,
  wfsBox,
} from './acces.js';
import { PLACES } from './context.js';
import { first } from './copie.js';
import { EQUIP } from './equip.js';
import { GRAVITY, LANES, LIEUX } from './autour.js';
import { m2, n0, plural } from './ui.js';

const point = (coordinates, properties) => ({ type: 'Feature', geometry: { type: 'Point', coordinates }, properties });
const pairs = (l) => {
  const out = [];
  for (let i = 0; i < l.length; i += 2) out.push([l[i], l[i + 1]]);
  return out;
};
/** Sans l'altitude, que l'IGN donne pour certains objets. */
const ground = (c) => (typeof c[0] === 'number' ? c.slice(0, 2) : c.map(ground));
/** Milieu de l'emprise d'une géométrie. */
export const centre = (g) => {
  const [w, s, e, n] = boxOf(ground(g.coordinates));
  return [(w + e) / 2, (s + n) / 2];
};
const within = ([x, y], [w, s, e, n]) => x >= w && x <= e && y >= s && y <= n;
// Le nom de cette couche IGN change à chaque édition : la publication note le dernier.
let irve = null;
const irveLayer = () =>
  (irve ??= json('data/irve.json')
    .then((d) => d.layer)
    .catch((e) => {
      irve = null;
      throw e;
    }));

async function ratingsIn(box, signal) {
  const { results } = await ratings(`bbox=${box.map((x) => x.toFixed(5))}`, { cadre: box.map((x) => x.toFixed(5)) }, 1500, signal);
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

async function coownershipsIn(box, signal) {
  return (await coproTiles(box))
    .filter((x) => within(x, box))
    .map((c) =>
      point([c[0], c[1]], {
        text: 'C',
        color: '#6b4a1f',
        ink: '#fff',
        title: c[2] || 'Copropriété',
        line1: coproText(c),
        line2: managerText(c),
      }),
    );
}

async function antennasIn(box, signal) {
  const spots = new Map();
  for (const [op, lon, lat, gen] of await tileLists('mobile', tilesIn(box)).then((l) => l.flat()))
    if (within([lon, lat], box)) {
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

async function lanesIn(box, signal) {
  return (await lanes(box)).map(([k, ...xy]) => ({
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: pairs(xy) },
    properties: { color: k === 1 ? '#0b7a5c' : '#e07b00', title: LANES[k], line1: '', line2: '' },
  }));
}

async function accidentsIn(box, signal) {
  return (await tileLists('accidents', tilesIn(box)))
    .flat()
    .filter((x) => within(x, box))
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
}

/** Friches, ou France services et déchèteries. */
const placesIn = (waste) => async (box) => {
  return (await tileLists('lieux', tilesIn(box)))
    .flat()
    .filter((x) => (x[0] === 'friche') === waste && within(x.slice(1), box))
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
};

async function powerLinesIn(box, signal) {
  return (await wfsBox('BDTOPO_V3:ligne_electrique', box, '', 'geometrie', signal, 'geometrie,voltage')).map((x) => ({
    type: 'Feature',
    geometry: x.geometry,
    properties: {
      color: parseInt(x.properties.voltage) >= 225 ? '#8a1c7c' : '#d0569e',
      title: 'Ligne à haute tension',
      line1: /kV|Hors/.test(x.properties.voltage || '') ? x.properties.voltage : '',
      line2: '',
    },
  }));
}

/** Installations dessinées en surface par l'IGN, montrées par un point. */
const sitesIn = (layer, where, look) => async (box, signal) =>
  (await wfsBox(layer, box, where, 'geometrie', signal, 'geometrie,toponyme')).map((x) =>
    point(centre(x.geometry), { ink: '#fff', line1: x.properties.toponyme || '', line2: '', ...look }),
  );

async function pylonsIn(box, signal) {
  return (await wfsBox('BDTOPO_V3:pylone', box, '', 'geometrie', signal, 'geometrie')).map((x) =>
    point(centre(x.geometry), { text: 'E', color: '#8a1c7c', ink: '#fff', title: 'Pylône électrique', line1: '', line2: '' }),
  );
}

async function carParksIn(box, signal) {
  return (
    await wfsBox('BDTOPO_V3:equipement_de_transport', box, "nature='Parking' AND etat_de_l_objet='En service'", 'geometrie', signal)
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
}

async function shopsIn(box, signal) {
  return (await equipment(tilesIn(box)))
    .filter((x) => within(x.slice(1), box))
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

/** Lieux de la BD TOPO : santé, sport ou culture. */
const activitiesIn = (p) => async (box, signal) => {
  const f = await wfsBox(
    'BDTOPO_V3:zone_d_activite_ou_d_interet',
    box,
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
};

async function chargersIn(box, signal) {
  // Une ligne par point de charge : on regroupe par station.
  const st = new Map();
  for (const x of await wfsBox(await irveLayer(), box, '', 'wkb_geometry', signal)) {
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

async function schoolsIn(box, signal) {
  const [w, s, e, n] = box;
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
      (await (await import('./ecoles.js')).kept(box)).map(([, nom_etablissement, type_etablissement, statut_public_prive, lon, lat]) => ({
        nom_etablissement,
        type_etablissement,
        statut_public_prive,
        position: { lon, lat },
      })),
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

/** Lecture de chaque couche « live » du catalogue : (cadre [ouest, sud, est, nord], signal) → points. */
export const READERS = {
  dpe: ratingsIn,
  copro: coownershipsIn,
  mobile: antennasIn,
  velo: lanesIn,
  accidents: accidentsIn,
  services: placesIn(false),
  friches: placesIn(true),
  haute: powerLinesIn,
  pylones: pylonsIn,
  postes: sitesIn('BDTOPO_V3:poste_de_transformation', '', { text: 'P', color: '#c23b22', title: 'Poste électrique' }),
  epuration: sitesIn('BDTOPO_V3:zone_d_activite_ou_d_interet', "nature LIKE 'Station d%puration'", {
    text: 'E',
    color: '#7a4a1e',
    title: 'Station d’épuration',
  }),
  parkings: carParksIn,
  commerces: shopsIn,
  sante: activitiesIn(PLACES.sante),
  sport: activitiesIn(PLACES.sport),
  culture: activitiesIn(PLACES.culture),
  irve: chargersIn,
  ecoles: schoolsIn,
};
export const livePoints = (id, box, signal) => READERS[id](box, signal);
