// Page « Remonter le temps » : deux cartes l'une sur l'autre, qu'une barre découvre.
import { basemap } from './basemap.js';
import { ERAS, PLACES, era, readView, sample, tiles, writeView } from './epoques.js';
import { around, points } from './passe.js';
import { depOf } from './pages.js';
import { h, n0, plural } from './ui.js';

const $ = (id) => document.getElementById(id),
  view = readView(location.hash),
  SIDES = ['avant', 'apres'],
  start = view.at ?? { center: [PLACES[0][3], PLACES[0][2]], zoom: PLACES[0][4] };
const maps = {}; // avant : au-dessus, coupée par la barre ; apres : dessous
let half = 50, // place de la barre, en % de la largeur
  names = null, // noms de rues et de lieux du Plan IGN
  labels = true;
const say = (...text) => $('etat').replaceChildren(...text);

/* ---------- Barre ---------- */
function split(to) {
  half = Math.max(0, Math.min(100, to));
  $('avant').style.clipPath = `inset(0 ${100 - half}% 0 0)`;
  $('barre').style.left = `${half}%`;
  $('barre').setAttribute('aria-valuenow', Math.round(half));
}
$('barre').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  $('barre').focus({ preventScroll: true });
  $('barre').setPointerCapture(e.pointerId);
});
$('barre').addEventListener('pointermove', (e) => {
  if (!$('barre').hasPointerCapture(e.pointerId)) return;
  const r = $('vues').getBoundingClientRect();
  split(((e.clientX - r.left) / r.width) * 100);
});
$('barre').addEventListener('keydown', (e) => {
  const to = { ArrowLeft: half - 5, ArrowRight: half + 5, Home: 0, End: 100 }[e.key];
  if (to === undefined) return;
  e.preventDefault();
  split(to);
});

/* ---------- Époques ---------- */
const absent = new Set(); // époques sans image à l'endroit montré
function choices() {
  for (const side of SIDES)
    $(`e-${side}`).replaceChildren(
      ...[...new Set(ERAS.map((e) => e.group))].map((g) =>
        h(
          'optgroup',
          { label: g },
          ERAS.filter((e) => e.group === g).map((e) =>
            h(
              'option',
              { value: e.id, selected: e.id === view[side], disabled: absent.has(e.id) && e.id !== view[side] },
              absent.has(e.id) ? `${e.label} : rien ici` : e.label,
            ),
          ),
        ),
      ),
    );
  for (const side of SIDES) $(`n-${side}`).textContent = era(view[side]).label;
}
const remember = () => maps.apres && history.replaceState(null, '', writeView(maps.apres.getCenter(), maps.apres.getZoom(), view));
/** Style d'un côté : l'image de l'époque, puis les noms d'aujourd'hui par-dessus. */
function style(side) {
  const e = era(view[side]);
  return {
    version: 8,
    ...(names && { glyphs: names.glyphs, sprite: names.sprite }),
    sources: {
      ...names?.sources,
      image: {
        type: 'raster',
        tiles: [tiles(e)],
        tileSize: 256,
        minzoom: e.min,
        maxzoom: e.max,
        attribution: e.id === 'cassini' ? 'IGN, BnF' : 'IGN',
      },
    },
    layers: [
      { id: 'fond', type: 'background', paint: { 'background-color': '#8b8f98' } },
      { id: 'image', type: 'raster', source: 'image', paint: { 'raster-fade-duration': 150 } },
      ...(names?.layers ?? []).map((l) => ({ ...l, layout: { ...l.layout, visibility: labels ? 'visible' : 'none' } })),
    ],
  };
}
function choose(side, id) {
  view[side] = id;
  choices();
  maps[side]?.setStyle(style(side));
  remember();
  tell();
}
for (const side of SIDES)
  $(`e-${side}`).addEventListener('change', (e) => {
    stop();
    choose(side, e.target.value);
  });
$('noms').addEventListener('change', (e) => {
  labels = e.target.checked;
  for (const side of SIDES) maps[side]?.setStyle(style(side));
});

/** Noms du Plan IGN, en blanc cerclé de noir : lisibles sur une photo comme sur une carte. */
async function readNames() {
  const plan = await basemap(false);
  const layers = plan.layers
    .filter((l) => l.type === 'symbol' && l.layout?.['text-field'])
    .map((l) => {
      const layout = { ...l.layout };
      delete layout['icon-image']; // les pastilles cacheraient la photo
      return { ...l, layout, paint: { 'text-color': '#fff', 'text-halo-color': 'rgba(12,16,30,.85)', 'text-halo-width': 1.4 } };
    });
  names = layers.length ? { glyphs: plan.glyphs, sprite: plan.sprite, sources: plan.sources, layers } : null;
}

/* ---------- Ce qu'on sait du lieu ---------- */
const files = new Map(); // département → habitants par recensement
const past = (dep) => {
  if (!files.has(dep))
    files.set(
      dep,
      fetch(`../data/population/${dep}.json`)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => (files.delete(dep), null)),
    );
  return files.get(dep);
};
let town = null, // { name, list }
  turn = 0,
  timer;
/** Commune d'un point ; à Paris, Lyon et Marseille, l'arrondissement. */
async function townAt(lon, lat) {
  const ask = async (more = '') => {
    const r = await fetch(`https://geo.api.gouv.fr/communes?lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}&fields=nom,code${more}`, { signal: AbortSignal.timeout(8000) }); // prettier-ignore
    return r.ok ? (await r.json())[0] : null;
  };
  const c = await ask();
  return ['75056', '69123', '13055'].includes(c?.code) ? ((await ask('&type=arrondissement-municipal')) ?? c) : c;
}
/** Commune au centre, et époques qui existent là. */
async function look() {
  const mine = ++turn,
    { lng, lat } = maps.apres.getCenter(),
    zoom = Math.floor(maps.apres.getZoom());
  const found = ERAS.map((e) =>
    e.id === 'auj'
      ? null
      : fetch(sample(e, [lng, lat], Math.min(14, zoom)), { signal: AbortSignal.timeout(8000) }).then(
          (r) => (r.ok || r.status >= 500 || r.status === 429 ? null : e.id),
          () => null, // sans réponse, l'époque reste proposée
        ),
  );
  const place = townAt(lng, lat).catch(() => null);
  const gone = (await Promise.all(found)).filter(Boolean);
  if (mine !== turn) return;
  absent.clear();
  gone.forEach((id) => absent.add(id));
  choices();
  const c = await place,
    file = c && (await past(depOf(c.code)));
  if (mine !== turn) return;
  town = c ? { name: c.nom.replace(' Arrondissement', ' arrondissement'), list: points(file, c.code) } : null;
  tell();
}
function tell() {
  const lost = SIDES.find((s) => absent.has(view[s]));
  if (lost) return say(`Rien ici pour « ${era(view[lost]).label} ». Choisissez une autre époque.`);
  if (!town) return say('');
  const [a, b] = SIDES.map((s) => around(town.list, era(view[s]).year));
  const text =
    a && b && a[0] !== b[0]
      ? ` : ${plural(a[1], 'habitant')} en ${a[0]}, ${n0(b[1])} en ${b[0]}. `
      : a || b
        ? ` : ${plural((b ?? a)[1], 'habitant')} en ${(b ?? a)[0]}. `
        : '. ';
  const { lat, lng } = maps.apres.getCenter();
  say(h('b', {}, town.name), text, h('a', { href: `../#c=${lat.toFixed(4)},${lng.toFixed(4)},14` }, 'Prix et ventes ici'));
}

/* ---------- Défilé des époques ---------- */
let playing = 0;
function stop() {
  playing = 0;
  $('defiler').textContent = 'Faire défiler les époques';
}
/** Attend que l'image soit dessinée, sans s'y perdre si une tuile manque. */
const drawn = (m) => Promise.race([new Promise((ok) => m.once('idle', ok)), new Promise((ok) => setTimeout(ok, 6000))]);
$('defiler').addEventListener('click', async () => {
  if (playing) return stop();
  if (!maps.avant) return;
  const mine = (playing = Date.now());
  $('defiler').textContent = 'Arrêter';
  split(100);
  for (const e of ERAS.filter((x) => x.group === 'Photos aériennes' && !absent.has(x.id))) {
    choose('avant', e.id);
    await drawn(maps.avant);
    await new Promise((ok) => setTimeout(ok, 1100));
    if (playing !== mine) return;
  }
  stop();
});

/* ---------- Lieux ---------- */
/** Message d'une recherche : une réponse en retard sur l'endroit précédent ne doit pas l'effacer. */
function warn(text) {
  clearTimeout(timer);
  turn++;
  say(text);
}
function go({ center, zoom }) {
  stop();
  maps.apres?.jumpTo({ center, zoom });
  $('vues').scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
$('lieux').replaceChildren(
  ...PLACES.map(([name, before, lat, lon, zoom]) =>
    h(
      'li',
      {},
      h(
        'button',
        {
          type: 'button',
          class: 'link',
          onclick: () => {
            if ((split(50), view.avant !== '1950')) choose('avant', '1950');
            if (view.apres !== 'auj') choose('apres', 'auj');
            go({ center: [lon, lat], zoom });
          },
        },
        name,
      ),
      h('small', {}, `Avant : ${before}`),
    ),
  ),
);
$('aller').addEventListener('submit', async (e) => {
  e.preventDefault();
  const q = $('lieu').value.trim();
  if (q.length < 3 || !maps.apres) return;
  try {
    const r = await fetch(`https://data.geopf.fr/geocodage/search?index=address&limit=1&q=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(10000) }); // prettier-ignore
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const place = (await r.json()).features[0];
    if (!place) return warn('Aucun lieu trouvé. Essayez le nom d’une commune.');
    go({ center: place.geometry.coordinates, zoom: place.properties.type === 'municipality' ? 14 : 16.5 });
  } catch (err) {
    console.warn('Recherche', err);
    warn('La recherche ne répond pas. Réessayez dans un instant.');
  }
});

/* ---------- Cartes ---------- */
const LOCALE = {
  'NavigationControl.ZoomIn': 'Zoomer',
  'NavigationControl.ZoomOut': 'Dézoomer',
  'GeolocateControl.FindMyLocation': 'Me localiser',
  'GeolocateControl.LocationNotAvailable': 'Position indisponible',
  'FullscreenControl.Enter': 'Plein écran',
  'FullscreenControl.Exit': 'Quitter le plein écran',
  'AttributionControl.ToggleAttribution': 'Sources de la carte',
};
async function open() {
  let gl;
  try {
    [gl] = await Promise.all([import('../vendor/maplibre-gl.mjs'), readNames()]);
    for (const [side, title] of [
      ['apres', 'À droite'],
      ['avant', 'À gauche'],
    ])
      // prettier-ignore
      maps[side] = new gl.Map({
        container: side,
        style: style(side),
        ...start,
        minZoom: 6,
        maxZoom: 18.5,
        locale: { ...LOCALE, 'Map.Title': `${title} de la barre` },
        dragRotate: false,
        pitchWithRotate: false,
        attributionControl: false,
      });
  } catch (e) {
    console.warn('Carte', e);
    return say('La carte n’a pas pu être chargée. Vérifiez votre connexion, puis rechargez la page.');
  }
  window.__map = maps.apres;
  window.__avant = maps.avant;
  let following = false;
  for (const [one, other] of [
    [maps.apres, maps.avant],
    [maps.avant, maps.apres],
  ]) {
    // prettier-ignore
    one.touchZoomRotate.disableRotation();
    one.on('move', () => {
      if (following) return;
      following = true;
      other.jumpTo({ center: one.getCenter(), zoom: one.getZoom() });
      following = false;
    });
    one.on('error', (e) => {
      if (!/404|400|AJAXError/.test(String(e.error?.message))) console.warn(e.error);
    });
  }
  const { apres } = maps;
  apres.addControl(new gl.NavigationControl({ showCompass: false }), 'top-right');
  apres.addControl(new gl.GeolocateControl({ fitBoundsOptions: { maxZoom: 16 } }), 'top-right');
  apres.addControl(new gl.FullscreenControl({ container: $('vues') }), 'top-right');
  apres.addControl(new gl.ScaleControl(), 'bottom-left');
  apres.addControl(new gl.AttributionControl({ compact: true }), 'bottom-right');
  apres.on('moveend', () => {
    remember();
    clearTimeout(timer);
    timer = setTimeout(look, 500);
  });
  look();
}
choices();
split(50);
addEventListener('hashchange', () => {
  const next = readView(location.hash);
  for (const side of SIDES) if (next[side] !== view[side]) choose(side, next[side]);
  if (next.at) maps.apres?.jumpTo(next.at);
});
open();
