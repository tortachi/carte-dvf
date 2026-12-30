// Page « Où tape le soleil ? » : ombres des bâtiments heure par heure, heures de soleil d'une journée, soleil à un endroit.
import { basemap } from './basemap.js';
import { LOCALE, searchBox } from './lieu.js';
import { dayName, facadeReport, full, groundReport, surroundings } from './lumiere.js';
import { clock, dayOf, DAYS, horizon, inside, instant, plane, readView, shadow, STEP, sunAt, writeView, zoneOf } from './soleil.js';
import { h } from './ui.js';

const $ = (id) => document.getElementById(id);
const HALF = 450, // mètres dessinés de chaque côté du centre
  NEAR = 15.4, // en dessous, les bâtiments seraient trop nombreux
  SIZE = 1200; // côté du dessin, en pixels
const view = { time: 840, ...readView(location.hash) };
view.time ??= 840;
let map = null,
  gl = null,
  env = null, // bâtiments et relief autour du dernier centre
  marker = null,
  turn = 0,
  playing = 0;
const say = (...text) => $('etat').replaceChildren(...text),
  today = () => full(view.day),
  start = view.at ?? { center: [2.3376, 48.8606], zoom: 16.2 };
const remember = () => map && history.replaceState(null, '', writeView(map.getCenter(), map.getZoom(), view));

/* ---------- Dessin des ombres ---------- */
const canvas = h('canvas', { width: SIZE, height: SIZE }),
  pen = canvas.getContext('2d');
const contour = (ctx, l, k, size) => l.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](size / 2 + x * k, size / 2 - y * k));
/** Remplit d'un coup toutes les ombres : où elles se recouvrent, le sol n'est pas plus sombre. */
function shade(ctx, size, sun) {
  const k = size / (2 * HALF);
  ctx.clearRect(0, 0, size, size);
  if (sun.alt <= Math.max(0.5, horizon(env.line, sun.az))) return ctx.fillRect(0, 0, size, size);
  ctx.beginPath();
  for (const b of env.list) for (const l of shadow(b, sun)) contour(ctx, l, k, size);
  ctx.fill();
}
/** Le dessin est repris par la carte au prochain affichage. */
function refresh() {
  const src = map.getSource('ombres');
  if (!src) return;
  const { from } = env.plane;
  src.setCoordinates([from([-HALF, HALF]), from([HALF, HALF]), from([HALF, -HALF]), from([-HALF, -HALF])]);
  src.play();
  map.once('render', () => src.pause());
  map.triggerRepaint();
}
/** Durées de soleil : moins d'une heure, puis de plus en plus. */
const RAMP = [
  [0, '#3b4a78', 'Moins d’1 h'],
  [60, '#7f8bb0', '1 à 3 h'],
  [180, '#e8d28c', '3 à 5 h'],
  [300, '#f0ae3c', '5 à 8 h'],
  [480, '#d9731a', '8 h et plus'],
];
async function heat() {
  const mine = ++turn,
    size = 480,
    every = 2, // une position sur deux : 20 minutes
    small = h('canvas', { width: size, height: size }).getContext('2d', { willReadFrequently: true }),
    count = new Uint16Array(size * size),
    day = dayOf(today(), env.origin).filter((_, i) => i % every === 0);
  say('Calcul de la journée…');
  for (const [i, sun] of day.entries()) {
    shade(small, size, sun);
    const { data } = small.getImageData(0, 0, size, size);
    for (let p = 0; p < count.length; p++) if (data[p * 4 + 3] < 128) count[p] += STEP * every;
    if (i % 4 === 3) await new Promise((ok) => setTimeout(ok));
    if (mine !== turn) return;
  }
  const image = small.createImageData(size, size),
    colors = RAMP.map(([, c]) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)));
  for (let p = 0; p < count.length; p++) image.data.set([...colors[RAMP.findLastIndex(([m]) => count[p] >= m)], 255], p * 4);
  small.putImageData(image, 0, 0);
  pen.clearRect(0, 0, SIZE, SIZE);
  pen.drawImage(small.canvas, 0, 0, SIZE, SIZE);
  refresh();
  tell();
}
function hour() {
  turn++;
  const sun = sunAt(instant(today(), view.time, zoneOf(env.origin)), ...env.origin);
  pen.fillStyle = '#14203c';
  shade(pen, SIZE, sun);
  refresh();
  const up = Math.max(4, sun.alt);
  map.setLight({ anchor: 'map', position: [1.3, sun.az, 90 - up], intensity: sun.alt > 0 ? 0.45 : 0.15, color: '#fff' });
  tell(sun);
}
/** Redessine selon le jour, l'heure et le mode. */
function draw() {
  $('heure').textContent = clock(view.time);
  $('t').setAttribute('aria-valuetext', clock(view.time));
  $('a-heure').hidden = view.whole;
  $('cle').hidden = !view.whole;
  for (const [id, on] of [['m-heure', !view.whole], ['m-jour', view.whole]]) $(id).setAttribute('aria-pressed', on); // prettier-ignore
  if (!map?.getLayer('ombres') || !env) return;
  map.setPaintProperty('ombres', 'raster-opacity', view.whole ? 0.72 : 0.42);
  view.whole ? heat() : hour();
}
function tell(sun) {
  if (map.getZoom() < NEAR) return say('Approchez la carte pour voir les ombres.');
  if (view.whole) return say(`Heures de soleil au sol le ${dayName(today())}, par ciel dégagé.`);
  const { alt, az } = sun ?? {};
  if (alt === undefined) return;
  say(
    alt <= 0
      ? `Le ${dayName(today())} à ${clock(view.time)}, le soleil est couché.`
      : alt <= horizon(env.line, az)
        ? `Le ${dayName(today())} à ${clock(view.time)}, le relief cache le soleil.`
        : `Le ${dayName(today())} à ${clock(view.time)}, le soleil est à ${Math.round(alt)}° au-dessus de l’horizon.`,
  );
}

/* ---------- Ce qu'il y a à un endroit ---------- */
function report() {
  const box = $('ici');
  marker?.remove();
  if (!view.spot || !env) return box.replaceChildren(h('p', { class: 'note' }, 'Touchez un bâtiment, un jardin ou une terrasse pour savoir combien de soleil il reçoit.')); // prettier-ignore
  const xy = env.plane.to(view.spot);
  if (Math.max(...xy.map(Math.abs)) > HALF) return box.replaceChildren(h('p', { class: 'note' }, 'L’endroit choisi est hors de la carte. Touchez-en un autre.')); // prettier-ignore
  marker = new gl.Marker({ color: '#bd4560' }).setLngLat(view.spot).addTo(map);
  const b = env.list.find((x) => inside(xy, x));
  box.replaceChildren(
    h('h2', {}, b ? 'Ce bâtiment' : 'Ici, au sol'),
    b ? facadeReport(env, b, today()).el : groundReport(env, xy, today()),
    h('p', {}, h('a', { href: `../#c=${view.spot[1].toFixed(5)},${view.spot[0].toFixed(5)},17` }, 'Prix et ventes à cet endroit')),
  );
}
function touched(e) {
  if (!env || map.getZoom() < NEAR) return;
  // Sur la carte inclinée, on touche un toit ou un mur : c'est le bâtiment qui compte, pas le sol derrière lui.
  const hit = map.getLayer('batiments') && map.queryRenderedFeatures(e.point, { layers: ['batiments'] })[0],
    b = hit && env.list[hit.properties.i];
  view.spot = b ? env.plane.from(heart(b)) : [e.lngLat.lng, e.lngLat.lat];
  remember();
  report();
}
/** Un point dans le bâtiment : son milieu, ou à défaut le premier qui convient le long de sa largeur. */
function heart(b) {
  if (inside([b.cx, b.cy], b)) return [b.cx, b.cy];
  const n = 15;
  for (let i = 1; i < n * n; i++) {
    const p = [b.cx + (((i % n) / n) * 2 - 1) * b.r, b.cy + ((Math.floor(i / n) / n) * 2 - 1) * b.r];
    if (inside(p, b)) return p;
  }
  return [b.cx, b.cy];
}

/* ---------- Lecture des alentours ---------- */
let asked = 0;
async function load(force = false) {
  const { lng, lat } = map.getCenter();
  if (map.getZoom() < NEAR) return tell();
  if (!force && env && Math.max(...plane(env.origin).to([lng, lat]).map(Math.abs)) < 120) return tell_();
  const mine = ++asked;
  say('Lecture des bâtiments…');
  try {
    const next = await surroundings([lng, lat], HALF + 100);
    if (mine !== asked) return;
    env = next;
  } catch (e) {
    console.warn('Bâtiments', e);
    if (mine === asked)
      say('L’IGN ne répond pas. ', h('button', { type: 'button', class: 'link', onclick: () => load(true) }, 'Réessayer'));
    return;
  }
  paint();
  draw();
  report();
}
const tell_ = () => (view.whole ? tell() : draw());
/** Bâtiments en volume, et le dessin des ombres dessous. */
function paint() {
  const { from } = env.plane,
    data = {
      type: 'FeatureCollection',
      features: env.list.map((b, i) => ({
        type: 'Feature',
        properties: { i, tall: b.tall },
        geometry: { type: 'Polygon', coordinates: b.rings.map((r) => r.map(from)) },
      })),
    };
  if (map.getSource('batiments')) return map.getSource('batiments').setData(data);
  // Au-dessus de tout le dessin du plan (rues, parcelles), sous les derniers noms.
  const layers = map.getStyle().layers,
    label = layers[layers.findLastIndex((l) => l.type !== 'symbol') + 1]?.id;
  map.addSource('ombres', { type: 'canvas', canvas, animate: false, coordinates: [from([-HALF, HALF]), from([HALF, HALF]), from([HALF, -HALF]), from([-HALF, -HALF])] }); // prettier-ignore
  map.addLayer({ id: 'ombres', type: 'raster', source: 'ombres', minzoom: NEAR, paint: { 'raster-fade-duration': 0 } }, label);
  map.addSource('batiments', { type: 'geojson', data, attribution: 'IGN' });
  map.addLayer(
    {
      id: 'batiments',
      type: 'fill-extrusion',
      source: 'batiments',
      minzoom: NEAR,
      paint: {
        'fill-extrusion-color': '#f1ece2',
        'fill-extrusion-height': ['get', 'tall'],
        'fill-extrusion-opacity': 0.94,
      },
    },
    label,
  );
}

/* ---------- Réglages ---------- */
function controls() {
  const months = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'].map((m) => `${m}-21`);
  $('j').replaceChildren(
    ...['', ...months].map((d) => h('option', { value: d, selected: d === view.day }, d ? `21 ${dayName(d).slice(3)}${DAYS[d] ? `, ${DAYS[d]}` : ''}` : `Aujourd’hui, ${dayName(full(''))}`)), // prettier-ignore
  );
  $('t').value = view.time;
  $('cle').replaceChildren(...RAMP.map(([, c, t]) => h('li', {}, h('i', { style: `background:${c}` }), t)));
}
function stop() {
  playing = 0;
  $('jouer').textContent = 'Faire passer la journée';
}
$('j').addEventListener('change', (e) => {
  stop();
  view.day = e.target.value;
  remember();
  draw();
  report();
});
$('t').addEventListener('input', (e) => {
  stop();
  view.time = +e.target.value;
  draw();
});
$('t').addEventListener('change', remember);
for (const [id, whole] of [
  ['m-heure', false],
  ['m-jour', true],
])
  // prettier-ignore
  $(id).addEventListener('click', () => {
    stop();
    view.whole = whole;
    remember();
    draw();
  });
$('jouer').addEventListener('click', async () => {
  if (playing) return stop();
  if (!env) return;
  const mine = (playing = Date.now()),
    day = dayOf(today(), env.origin);
  $('jouer').textContent = 'Arrêter';
  for (const { t } of day.filter((s) => s.t >= 300 && s.t <= 1320)) {
    $('t').value = view.time = t;
    draw();
    await new Promise((ok) => setTimeout(ok, 110));
    if (playing !== mine) return;
  }
  stop();
  remember();
});
$('pente').addEventListener('click', () => map?.easeTo({ pitch: map.getPitch() > 10 ? 0 : 50, bearing: 0 }));

/* ---------- Carte ---------- */
// Le plan reste clair même en mode sombre : une ombre ne se voit pas sur un fond noir.
async function open() {
  let style;
  try {
    [gl, style] = await Promise.all([import('../vendor/maplibre-gl.mjs'), basemap(false, restyle)]);
    map = new gl.Map({
      container: 'carte',
      style,
      ...start,
      pitch: 45,
      maxPitch: 65,
      minZoom: 5,
      maxZoom: 19,
      locale: { ...LOCALE, 'Map.Title': 'Carte des ombres' },
      attributionControl: false,
    });
  } catch (e) {
    console.warn('Carte', e);
    return say('La carte n’a pas pu être chargée. Vérifiez votre connexion, puis rechargez la page.');
  }
  window.__map = map;
  map.addControl(new gl.NavigationControl(), 'top-right');
  map.addControl(new gl.GeolocateControl({ fitBoundsOptions: { maxZoom: 17 } }), 'top-right');
  map.addControl(new gl.FullscreenControl(), 'top-right');
  map.addControl(new gl.ScaleControl(), 'bottom-left');
  map.addControl(new gl.AttributionControl({ compact: true }), 'bottom-right');
  map.on('error', (e) => {
    if (!/404|AJAXError/.test(String(e.error?.message))) console.warn(e.error);
  });
  map.on('click', touched);
  map.on('pitchend', () => ($('pente').textContent = map.getPitch() > 10 ? 'Voir à plat' : 'Voir en volume'));
  map.on('moveend', () => {
    remember();
    load();
  });
  map.on('style.load', () => {
    if (!env) return load();
    paint();
    draw();
  });
}
async function restyle() {
  if (map) map.setStyle(await basemap(false), { diff: false });
}
searchBox(
  ({ center, town }) => {
    view.spot = town ? null : center;
    report();
    map?.jumpTo({ center, zoom: town ? 16 : 17.3 });
  },
  (t) => say(t),
);
addEventListener('hashchange', () => {
  const next = readView(location.hash);
  Object.assign(view, next, { time: next.time ?? view.time });
  controls();
  if (next.at) map?.jumpTo(next.at);
  draw();
  report();
});
controls();
draw();
report();
open();
