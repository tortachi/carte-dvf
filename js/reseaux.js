// Réseaux de la France : catalogue de la page « Carte des réseaux », lecture de ses fichiers, canalisations de Géorisques.
import { n0 } from './ui.js';

const RISKS = 'https://www.georisques.gouv.fr/services?SERVICE=WMS&VERSION=1.3.0&STYLES=&CRS=EPSG:3857&LAYERS=CANALISATIONS';
/** Bandes de passage des grandes canalisations. Le tracé public est volontairement large de quelques centaines de mètres. */
export const PIPES = {
  tiles: `${RISKS}&REQUEST=GetMap&BBOX={bbox-epsg-3857}&WIDTH=512&HEIGHT=512&FORMAT=image/png&TRANSPARENT=true`,
  size: 512,
  min: 8,
  max: 16,
  key: [
    ['#b5cefd', 'Gaz naturel'],
    ['#ff9898', 'Pétrole et carburants'],
    ['#ebd596', 'Produits chimiques'],
  ],
};
/** Géorisques rend une page vide quand rien ne passe là ; comme les autres services, il se trompe parfois : on redemande une fois. */
async function pipes(url, again = true) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new TypeError(`HTTP ${r.status}`);
    const text = await r.text();
    return text.trim() ? JSON.parse(text).features : [];
  } catch (e) {
    if (!again || !(e instanceof TypeError)) throw e; // pas après une longue attente
    await new Promise((ok) => setTimeout(ok, 700));
    return pipes(url, false);
  }
}
/** Canalisations dont la bande de passage couvre un point : [[produit, exploitant], …], sans doublon. */
export async function pipesAt([lon, lat]) {
  const x = (lon * 20037508.34) / 180,
    y = (Math.log(Math.tan(((90 + lat) * Math.PI) / 360)) * 20037508.34) / Math.PI,
    box = [x - 50, y - 50, x + 50, y + 50].map((v) => v.toFixed(1)),
    found = await pipes(
      `${RISKS}&REQUEST=GetFeatureInfo&QUERY_LAYERS=CANALISATIONS&BBOX=${box}&WIDTH=101&HEIGHT=101&I=50&J=50&FEATURE_COUNT=10&INFO_FORMAT=application/json`,
    );
  return [...new Map(found.map(({ properties: p }) => [p.cat_fluide + p.transporteur, [p.cat_fluide, p.transporteur]])).values()];
}
const FLUIDS = {
  'Gaz naturel': 'de gaz naturel',
  Hydrocarbures: 'de pétrole ou de carburant',
  'Produits chimiques': 'de produits chimiques',
};
export const fluid = (name) => FLUIDS[name] ?? 'de produits dangereux';

/** [clair, sombre] : les couleurs foncées disparaîtraient sur le fond de nuit. */
export const NETS = [
  {
    id: 'electricite',
    group: 'Énergie',
    label: 'Lignes électriques',
    line: true,
    kinds: [
      { name: 'Moins de 225 000 volts', color: ['#d0569e', '#a8609f'], width: 1 },
      { name: '225 000 volts', color: ['#9c2b90', '#d98ad0'], width: 1.7 },
      { name: '400 000 volts', color: ['#4a0f52', '#ffd3f6'], width: 2.8 },
    ],
    title: 'Ligne électrique',
  },
  {
    id: 'trains',
    group: 'Transports',
    label: 'Voies ferrées',
    line: true,
    kinds: [
      { name: 'Ligne classique', color: ['#40507c', '#a9b9e6'], width: 1.1 },
      { name: 'Ligne à grande vitesse', color: ['#1d5fd1', '#8db7ff'], width: 2.8 },
    ],
    title: 'Voie ferrée',
  },
  {
    id: 'centrales',
    group: 'Énergie',
    label: 'Centrales électriques',
    kinds: [
      { name: 'Type non précisé', color: ['#5b4a12', '#e2c25a'] },
      { name: 'Centrale nucléaire', letter: 'N', color: ['#5b4a12', '#e2c25a'], big: true },
      { name: 'Centrale hydraulique', letter: 'E', color: ['#5b4a12', '#e2c25a'] },
      { name: 'Centrale solaire', letter: 'S', color: ['#5b4a12', '#e2c25a'] },
      { name: 'Centrale thermique', letter: 'T', color: ['#5b4a12', '#e2c25a'] },
      { name: 'Centrale géothermique', letter: 'G', color: ['#5b4a12', '#e2c25a'] },
      { name: 'Énergie de la mer', letter: 'M', color: ['#5b4a12', '#e2c25a'] },
    ],
  },
  { id: 'eoliennes', group: 'Énergie', label: 'Éoliennes', kinds: [{ name: 'Éolienne', color: ['#0b7a5c', '#5fd0ae'] }] },
  { id: 'postes', group: 'Énergie', label: 'Postes électriques', kinds: [{ name: 'Poste électrique', color: ['#c23b22', '#ff9c86'] }] },
  { id: 'epuration', group: 'Eau', label: 'Stations d’épuration', kinds: [{ name: 'Station d’épuration', color: ['#7a4a1e', '#dba56f'] }] },
  {
    id: 'navigation',
    group: 'Transports',
    label: 'Voies navigables',
    line: true,
    kinds: [
      { name: 'Rivière ou fleuve', color: ['#0093a7', '#54d3e4'], width: 2.4 },
      { name: 'Canal', color: ['#00606e', '#b4f1f8'], width: 1.6 },
    ],
    title: 'Voie navigable',
  },
  {
    id: 'remontees',
    group: 'Transports',
    label: 'Téléphériques et remontées',
    line: true,
    kinds: [
      { name: 'Téléski, tapis ou autre', color: ['#c96a00', '#e0a050'], width: 1 },
      { name: 'Télésiège', color: ['#a64b00', '#ffb55c'], width: 1.6 },
      { name: 'Télécabine ou téléphérique', color: ['#6b2d00', '#ffe0b8'], width: 2.6 },
    ],
    title: 'Remontée mécanique',
  },
  {
    id: 'aeroports',
    group: 'Transports',
    label: 'Aéroports et aérodromes',
    kinds: [
      { name: 'Héliport', letter: 'H', color: ['#4a5168', '#c3cadd'] },
      { name: 'Petit aérodrome', letter: 'P', color: ['#4a5168', '#c3cadd'] },
      { name: 'Aéroport', letter: 'A', color: ['#4a5168', '#c3cadd'], big: true },
    ],
  },
  { id: 'barrages', group: 'Eau', label: 'Barrages', kinds: [{ name: 'Barrage', color: ['#1f4e79', '#9cc3ec'] }] },
  { id: 'canalisations', group: 'Énergie', label: 'Canalisations de gaz et de pétrole', raster: PIPES, title: 'Canalisation' },
];
/** Une ligne du fichier : [sorte, x, y, dx, dy, …, nom] en dix-millièmes de degré → { kind, path, name }. */
export function unpack([kind, ...steps]) {
  const path = [],
    name = typeof steps.at(-1) === 'string' ? steps.pop() : '';
  let x = 0,
    y = 0;
  for (let i = 0; i + 1 < steps.length; i += 2) path.push([(x += steps[i]) / 1e4, (y += steps[i + 1]) / 1e4]);
  return { kind, path, name };
}
/** Fichier d'un réseau → objets de la carte ; « k » est leur sorte. */
export function shapes(net, list) {
  if (net.line)
    return list.map((row) => {
      const { kind, path, name } = unpack(row);
      return { type: 'Feature', geometry: { type: 'LineString', coordinates: path }, properties: { k: kind, name } };
    });
  return list.map(([x, y, a, b]) => ({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [x / 1e4, y / 1e4] },
    properties:
      net.kinds.length > 1
        ? { k: a, name: b || '' }
        : net.id === 'eoliennes'
          ? { k: 0, name: a ? `${n0(a)} m de haut` : '' }
          : { k: 0, name: a || '' },
  }));
}
const DEFAULTS = ['electricite', 'trains'];
/** Adresse de la page : « #c=46.5,2.5,5&r=trains.postes ». */
export function readView(hash) {
  const p = new URLSearchParams(hash.replace(/^#/, '')),
    [lat, lon, zoom] = (p.get('c') ?? '').split(',').map(Number),
    known = NETS.map((n) => n.id),
    on = p.has('r') ? p.get('r').split('.').filter((id) => known.includes(id)) : DEFAULTS; // prettier-ignore
  return {
    on: new Set(on),
    at: Math.abs(lat) <= 85 && Math.abs(lon) <= 180 && zoom > 0 && zoom < 20 ? { center: [lon, lat], zoom } : null,
  };
}
export const writeView = ({ lat, lng }, zoom, on) => `#c=${lat.toFixed(4)},${lng.toFixed(4)},${zoom.toFixed(1)}&r=${[...on].join('.')}`;
