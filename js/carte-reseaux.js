// Page « Carte des réseaux » : lignes électriques, trains, énergie, transports, eau.
import { basemap } from './basemap.js';
import { NETS, fluid, pipesAt, readView, shapes, writeView } from './reseaux.js';
import { h, n0 } from './ui.js';

const $ = (id) => document.getElementById(id),
  FRANCE = [
    [-5.2, 41.2],
    [9.7, 51.2],
  ];
const root = document.documentElement,
  system = matchMedia('(prefers-color-scheme: dark)'),
  dark = () => (root.dataset.theme ? root.dataset.theme === 'dark' : system.matches),
  tone = (kind) => kind.color[+dark()];
const view = readView(location.hash);
let on = view.on,
  map = null,
  Popup = null;
const say = (...text) => $('etat').replaceChildren(...text);

/* ---------- Légende, qui sert aussi à choisir ---------- */
const chip = (net, kind) =>
  h(
    'i',
    {
      class: net.line ? 'trait' : net.raster ? 'bande' : 'rond',
      style: `--c:${kind.color}${net.line ? `;height:${Math.round(kind.width * 1.6)}px` : ''}`,
    },
    kind.letter ?? '',
  );
/** Légende d'un réseau : une ligne par sorte, ou la pastille seule s'il n'y en a qu'une. */
const legend = (net) => {
  const kinds = net.raster ? net.raster.key.map(([color, name]) => ({ color, name })) : net.kinds.map((k) => ({ ...k, color: tone(k) }));
  return kinds.length === 1 ? null : h('ul', {}, kinds.map((k) => h('li', {}, chip(net, k), k.name))); // prettier-ignore
};
function choices() {
  const box = (net) =>
    h(
      'div',
      {},
      h(
        'label',
        {},
        h('input', {
          type: 'checkbox',
          name: net.id,
          checked: on.has(net.id),
          onchange: (e) => {
            on[e.target.checked ? 'add' : 'delete'](net.id);
            legendOf(net);
            remember();
            show(net);
          },
        }),
        net.kinds?.length === 1 && chip(net, { color: tone(net.kinds[0]) }),
        net.label,
        h('small', { id: `n-${net.id}` }),
      ),
      h('div', { id: `l-${net.id}` }),
    );
  $('liste').replaceChildren(
    ...[...new Set(NETS.map((n) => n.group))].map((g) =>
      h('div', { role: 'group', 'aria-label': g }, h('p', {}, g), NETS.filter((n) => n.group === g).map(box)),
    ),
  );
  NETS.forEach(legendOf);
}
const legendOf = (net) => $(`l-${net.id}`).replaceChildren(on.has(net.id) ? (legend(net) ?? '') : '');
const remember = () => map && history.replaceState(null, '', writeView(map.getCenter(), map.getZoom(), on));

/* ---------- Réseaux sur la carte ---------- */
const files = new Map(); // réseau → objets, lus une seule fois
const load = (net) => {
  if (!files.has(net.id))
    files.set(
      net.id,
      fetch(`../data/reseaux/${net.id}.json`)
        .then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.json();
        })
        .then((list) => {
          if (!net.line) $(`n-${net.id}`).textContent = n0(list.length);
          return { type: 'FeatureCollection', features: shapes(net, list) };
        })
        .catch((e) => {
          files.delete(net.id);
          throw e;
        }),
    );
  return files.get(net.id);
};
const PIPE = NETS.find((n) => n.raster);
const byKind = (net, value) => (net.kinds.length === 1 ? value(net.kinds[0]) : ['match', ['get', 'k'], ...net.kinds.slice(1).flatMap((k, i) => [i + 1, value(k)]), value(net.kinds[0])]); // prettier-ignore
const grow = (value, far, near) => ['interpolate', ['linear'], ['zoom'], 5, value(far), 13, value(near)];
/** Ordre d'empilement : bandes, traits, puis points. */
const above = (net) => {
  const rank = (n) => (n.raster ? 0 : n.line ? 1 : 2);
  return NETS.filter((n) => rank(n) > rank(net))
    .map((n) => n.id)
    .find((id) => map.getLayer(id));
};
function draw(net, data) {
  if (map.getLayer(net.id)) return;
  if (net.raster) {
    const { tiles, size, min, max } = net.raster;
    map.addSource(net.id, { type: 'raster', tiles: [tiles], tileSize: size, minzoom: min, maxzoom: max, attribution: 'Géorisques' });
    map.addLayer({ id: net.id, type: 'raster', source: net.id, minzoom: min }, above(net));
    return;
  }
  map.addSource(net.id, { type: 'geojson', data });
  if (net.line)
    return map.addLayer(
      {
        id: net.id,
        type: 'line',
        source: net.id,
        layout: { 'line-join': 'round', 'line-sort-key': ['get', 'k'] },
        paint: { 'line-color': byKind(net, tone), 'line-width': grow((x) => byKind(net, (k) => k.width * x), 0.6, 1.8) },
      },
      above(net),
    );
  map.addLayer({
    id: net.id,
    type: 'circle',
    source: net.id,
    layout: { 'circle-sort-key': byKind(net, (k) => (k.big ? 1 : 0)) },
    paint: {
      'circle-color': byKind(net, tone),
      'circle-radius': grow((x) => byKind(net, (k) => (k.big ? Math.max(8, x) : x)), 1.6, 8),
      'circle-stroke-color': dark() ? '#10162a' : '#fff',
      'circle-stroke-width': grow((x) => x, 0.3, 1.5),
    },
  });
  if (net.kinds.some((k) => k.letter))
    map.addLayer({
      id: `${net.id}-txt`,
      type: 'symbol',
      source: net.id,
      filter: ['any', ['in', ['get', 'k'], ['literal', net.kinds.flatMap((k, i) => (k.big ? [i] : []))]], ['>=', ['zoom'], 10]],
      layout: {
        'text-field': byKind(net, (k) => k.letter ?? ''),
        'text-font': ['Source Sans Pro Bold'],
        'text-size': 11,
        'text-allow-overlap': true,
      },
      paint: { 'text-color': dark() ? '#10162a' : '#fff' },
    });
}
/** Affiche ou retire un réseau ; un fichier en panne se redemande. */
async function show(net) {
  if (!map) return;
  const wanted = () => on.has(net.id);
  if (!wanted()) {
    for (const id of [`${net.id}-txt`, net.id]) if (map.getLayer(id)) map.removeLayer(id);
    if (map.getSource(net.id)) map.removeSource(net.id);
    return hint();
  }
  try {
    const data = net.raster ? null : await load(net);
    if (wanted()) draw(net, data);
    hint();
  } catch (e) {
    console.warn(net.id, e);
    say(
      `« ${net.label} » n’a pas pu être lu. `,
      h('button', { type: 'button', class: 'link', onclick: () => (say(''), show(net)) }, 'Réessayer'),
    );
  }
}
const hint = () => {
  const far = on.has('canalisations') && map.getZoom() < PIPE.raster.min;
  say(far ? 'Approchez la carte pour voir les canalisations.' : on.size ? '' : 'Cochez un réseau pour l’afficher.');
};

/* ---------- Ce qu'on touche ---------- */
let asked = 0;
async function touched(e) {
  const turn = ++asked,
    ids = NETS.filter((n) => !n.raster && map.getLayer(n.id)).map((n) => n.id),
    { x, y } = e.point,
    hits = ids.length ? map.queryRenderedFeatures([[x - 8, y - 8], [x + 8, y + 8]], { layers: ids }) : [], // prettier-ignore
    points = hits.filter((f) => f.geometry.type === 'Point'),
    hit = points[0] ?? hits[0];
  const open = (at, title, ...more) =>
    new Popup({ maxWidth: '280px', locale: LOCALE })
      .setLngLat(at)
      .setDOMContent(
        h(
          'div',
          {},
          h('b', {}, title),
          more.filter(Boolean).map((t) => h('p', {}, t)),
          h('p', {}, h('a', { href: `../#c=${at[1].toFixed(5)},${at[0].toFixed(5)},14` }, 'Prix et ventes à cet endroit')),
        ),
      )
      .addTo(map);
  if (hit) {
    const net = NETS.find((n) => n.id === hit.layer.id),
      kind = net.kinds[hit.properties.k],
      point = hit.geometry.type === 'Point';
    return open(
      point ? hit.geometry.coordinates : [e.lngLat.lng, e.lngLat.lat],
      net.title ?? kind.name,
      ...(net.title ? [kind.name, hit.properties.name] : [hit.properties.name]),
    );
  }
  if (!map.getLayer('canalisations') || map.getZoom() < PIPE.raster.min) return;
  const at = [e.lngLat.lng, e.lngLat.lat];
  try {
    const found = await pipesAt(at);
    if (turn === asked && found.length)
      open(at, 'Canalisation', ...found.map(([what, who]) => `Transport ${fluid(what)}${who ? `, exploitant : ${who}` : ''}`));
  } catch (err) {
    console.warn('Canalisations', err);
    if (turn === asked) say('Géorisques ne répond pas : touchez de nouveau la canalisation dans un instant.');
  }
}

/* ---------- Recherche d'un lieu ---------- */
$('aller').addEventListener('submit', async (e) => {
  e.preventDefault();
  const q = $('lieu').value.trim();
  if (q.length < 3 || !map) return;
  try {
    const r = await fetch(`https://data.geopf.fr/geocodage/search?index=address&limit=1&q=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(10000) }); // prettier-ignore
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const place = (await r.json()).features[0];
    if (!place) return say('Aucun lieu trouvé. Essayez le nom d’une commune.');
    say(`Carte centrée sur ${place.properties.label}.`);
    map.jumpTo({ center: place.geometry.coordinates, zoom: 11 });
  } catch (err) {
    console.warn('Recherche', err);
    say('La recherche ne répond pas. Réessayez dans un instant.');
  }
});

/* ---------- Carte ---------- */
const LOCALE = {
  'NavigationControl.ZoomIn': 'Zoomer',
  'NavigationControl.ZoomOut': 'Dézoomer',
  'GeolocateControl.FindMyLocation': 'Me localiser',
  'GeolocateControl.LocationNotAvailable': 'Position indisponible',
  'FullscreenControl.Enter': 'Plein écran',
  'FullscreenControl.Exit': 'Quitter le plein écran',
  'AttributionControl.ToggleAttribution': 'Sources de la carte',
  'Popup.Close': 'Fermer',
  'Map.Title': 'Carte des réseaux',
};
async function start() {
  let gl, style;
  try {
    [gl, style] = await Promise.all([import('../vendor/maplibre-gl.mjs'), basemap(dark(), restyle)]);
  } catch (e) {
    console.warn('Carte', e);
    return say('La carte n’a pas pu être chargée. Vérifiez votre connexion, puis rechargez la page.');
  }
  Popup = gl.Popup;
  try {
    map = new gl.Map({
      container: 'carte',
      style,
      ...(view.at ?? { bounds: FRANCE }),
      minZoom: 3,
      maxZoom: 16,
      locale: LOCALE,
      dragRotate: false,
      pitchWithRotate: false,
      attributionControl: false,
    });
  } catch (e) {
    console.warn('Carte', e);
    return say('La carte a besoin de WebGL. Activez l’accélération graphique de votre navigateur.');
  }
  window.__map = map;
  map.touchZoomRotate.disableRotation();
  map.addControl(new gl.NavigationControl({ showCompass: false }), 'top-right');
  map.addControl(new gl.GeolocateControl({ fitBoundsOptions: { maxZoom: 12 } }), 'top-right');
  map.addControl(new gl.FullscreenControl(), 'top-right');
  map.addControl(new gl.ScaleControl(), 'bottom-left');
  map.addControl(new gl.AttributionControl({ compact: true }), 'bottom-right');
  map.on('click', touched);
  map.on('moveend', remember);
  map.on('zoomend', () => on.has('canalisations') && hint());
  map.on('error', (e) => {
    if (!/404|AJAXError/.test(String(e.error?.message))) console.warn(e.error);
  });
  map.on('style.load', all);
}
const all = () => NETS.filter((n) => on.has(n.id)).forEach(show);
/** Autre fond : tout est redessiné, avec les couleurs du mode. */
async function restyle() {
  choices();
  for (const net of NETS)
    if (!net.line && files.has(net.id)) files.get(net.id).then((d) => ($(`n-${net.id}`).textContent = n0(d.features.length)));
  if (map) map.setStyle(await basemap(dark()), { diff: false });
}
choices();
system.addEventListener('change', restyle);
for (const net of NETS) if (on.has(net.id) && !net.raster) load(net).catch(() => {}); // l'échec sera dit par « show »
addEventListener('hashchange', () => {
  const next = readView(location.hash);
  on = next.on;
  choices();
  if (map && next.at) map.jumpTo(next.at);
  NETS.forEach(show);
});
start();
