// Page « Vivre près du travail » : les communes à portée d'un ou deux lieux de travail, avec leurs prix.
import { basemap } from './basemap.js';
import { failed, link, list } from './communes.js';
import { LOCALE } from './lieu.js';
import { fifths, frame, KINDS, MODES, ORDERS, readPlan, steps, TIMES, within, writePlan, zoneUrl } from './navette.js';
import { eur, eurm2, h, m2, n0, plural } from './ui.js';

const $ = (id) => document.getElementById(id),
  root = document.documentElement,
  system = matchMedia('(prefers-color-scheme: dark)'),
  dark = () => (root.dataset.theme ? root.dataset.theme === 'dark' : system.matches);
const RAMP = ['#8fd0c4', '#58aebb', '#3585ab', '#345b93', '#2f2f6b'], // du moins cher au plus cher
  ZONE = ['#bd4560', '#b3761b'], // une couleur par lieu de travail
  STEP = 25;
const EXAMPLE = '#a=44.8378,-0.5792,45,voiture&na=Bordeaux&b=44.9152,-0.2439,30,voiture&nb=Libourne';
let plan = readPlan(location.hash),
  shown = STEP,
  turn = 0,
  map = null,
  gl = null,
  drawn = null, // dernier résultat : { zones, found, d }
  popup = null,
  ready = false; // fond de carte posé
const say = (...text) => $('etat').replaceChildren(...text);

/* ---------- Questions ---------- */
const option = (v, text, on) => h('option', { value: v, selected: on }, text);
function form() {
  $('travaux').replaceChildren(
    ...plan.works.map((w, i) =>
      h(
        'fieldset',
        {},
        h('legend', {}, i ? 'Un deuxième lieu de travail (facultatif)' : 'Où travaillez-vous ?'),
        h(
          'label',
          {},
          'Adresse ou commune',
          h('input', { type: 'search', id: `w${i}`, autocomplete: 'off', enterkeyhint: 'search', value: w?.name ?? '' }),
        ),
        h('label', {}, 'Trajet le plus long', h('select', { id: `min${i}` }, TIMES.map((t) => option(t, t < 60 ? `${t} minutes` : t === 60 ? '1 heure' : '1 h 30', t === (w?.min ?? 30))))), // prettier-ignore
        h('label', {}, 'Comment', h('select', { id: `mode${i}` }, Object.entries(MODES).map(([k, [t]]) => option(k, t, k === (w?.mode ?? 'voiture'))))), // prettier-ignore
      ),
    ),
    h(
      'fieldset',
      {},
      h('legend', {}, 'Et le logement ?'),
      h('label', {}, 'Type de bien', h('select', { id: 'type' }, Object.entries(KINDS).map(([k, t]) => option(k, t, k === plan.type)))), // prettier-ignore
      h('label', {}, 'Budget, hors frais (€), facultatif', h('input', { type: 'number', id: 'budget', inputmode: 'numeric', min: 10000, max: 1e7, step: 5000, value: plan.budget || '' })), // prettier-ignore
    ),
  );
}
async function locate(i) {
  const name = $(`w${i}`).value.trim(),
    had = plan.works[i],
    set = { min: +$(`min${i}`).value, mode: $(`mode${i}`).value };
  if (!name) return null;
  if (had?.name === name) return { ...had, ...set };
  const r = await fetch(`https://data.geopf.fr/geocodage/search?index=address&limit=1&q=${encodeURIComponent(name)}`, { signal: AbortSignal.timeout(10000) }); // prettier-ignore
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const place = (await r.json()).features[0];
  if (!place) throw Object.assign(new Error('introuvable'), { place: name });
  return { at: place.geometry.coordinates, name: place.properties.label, ...set };
}
$('demande').addEventListener('submit', async (e) => {
  e.preventDefault();
  const run = ++turn;
  if (!$('w0').value.trim()) {
    say('Donnez d’abord l’adresse ou la commune de votre travail.');
    return $('w0').focus();
  }
  say('Recherche…');
  try {
    const works = await Promise.all([locate(0), locate(1)]);
    if (run !== turn) return;
    plan = { ...plan, works, type: $('type').value, budget: $('budget').valueAsNumber || 0 };
  } catch (err) {
    console.warn('Adresse', err.message);
    if (run === turn) say(err.place ? `« ${err.place} » n’a pas été trouvé. Essayez avec le nom de la commune.` : 'La recherche d’adresses ne répond pas. Réessayez dans un instant.'); // prettier-ignore
    return;
  }
  plan.works.forEach((w, i) => w && ($(`w${i}`).value = w.name));
  history.replaceState(null, '', writePlan(plan));
  shown = STEP;
  look();
});

/* ---------- Calcul ---------- */
const asked = new Map();
/** Une zone déjà demandée n'est pas recalculée. */
function zone(work, min) {
  const url = zoneUrl(work, min);
  if (!asked.has(url))
    asked.set(
      url,
      fetch(url, { signal: AbortSignal.timeout(25000) })
        .then(async (r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return (await r.json()).geometry;
        })
        .catch((e) => {
          asked.delete(url);
          throw e;
        }),
    );
  return asked.get(url);
}
async function look() {
  const works = plan.works.filter(Boolean),
    run = ++turn;
  if (!works.length) return;
  say('Calcul des trajets…');
  $('resultat').replaceChildren();
  let zones, d;
  try {
    [d, zones] = await Promise.all([
      list().catch(() => null),
      Promise.all(works.map((w) => Promise.all(steps(w.min).map(async (min) => [min, await zone(w, min)])))),
    ]);
  } catch (e) {
    console.warn('Trajets', e);
    if (run === turn) say('Le calcul de trajets de l’IGN ne répond pas. ', h('button', { type: 'button', class: 'link', onclick: look }, 'Réessayer')); // prettier-ignore
    return;
  }
  if (run !== turn) return;
  if (!d) {
    say('');
    return $('resultat').replaceChildren(failed(look));
  }
  drawn = { works, zones, d, found: within(d.communes, zones, plan) };
  results();
  paint(true);
}

/* ---------- Réponses ---------- */
const trip = (t) => `moins de ${t} min`;
const journeys = ({ times }) =>
  drawn.works.length > 1 ? `moins de ${times.map((t, i) => `${t} min pour ${short(i)}`).join(', ')}` : trip(times[0]);
/** « 12 Rue X 33000 Bordeaux » → « Bordeaux ». */
const short = (i) => drawn.works[i].name.replace(/^.*\b\d{5}\s+/, '');
function results() {
  const { found, d } = drawn;
  found.sort(ORDERS[plan.order][1]);
  if (!found.length) {
    say(drawn.works.length > 1 ? 'Aucune commune n’est à portée des deux lieux de travail. Allongez l’un des trajets.' : 'Aucune commune à portée n’a assez de ventes pour afficher un prix. Allongez le trajet.'); // prettier-ignore
    return $('resultat').replaceChildren();
  }
  const mid = [...found].sort((a, b) => a.ppm2 - b.ppm2)[Math.floor(found.length / 2)];
  say(h('b', {}, `${plural(found.length, 'commune')} à portée`), found.length > 2 ? ` : la moitié sous ${eurm2(mid.ppm2)}.` : '.');
  const first = found.slice(0, shown),
    starred = first.some((r) => !r.recent);
  $('resultat').replaceChildren(
    h('div', { class: 'tools' }, h('label', {}, 'Trier par', h('select', { id: 'tri', onchange: (e) => { plan.order = e.target.value; shown = STEP; history.replaceState(null, '', writePlan(plan)); results(); $('tri').focus(); } }, Object.entries(ORDERS).map(([k, [t]]) => option(k, t, k === plan.order))))), // prettier-ignore
    h(
      'div',
      { class: 'scroll' },
      h(
        'table',
        { class: 'reach' },
        h(
          'thead',
          {},
          h(
            'tr',
            {},
            ['Commune', 'Prix médian', plan.budget && 'Surface'].filter(Boolean).map((t) => h('th', { scope: 'col' }, t)),
          ),
        ),
        h(
          'tbody',
          {},
          first.map((r) =>
            h(
              'tr',
              {},
              h('th', { scope: 'row' }, link(d, r.c), h('small', {}, journeys(r))),
              h('td', {}, eurm2(r.ppm2), r.recent ? '' : ' *'),
              plan.budget ? h('td', {}, m2(Math.floor(r.surface))) : null,
            ),
          ),
        ),
      ),
    ),
    h(
      'p',
      { class: 'actions' },
      found.length > shown && h('button', { type: 'button', class: 'btn', onclick: () => ((shown += 50), results()) }, 'Voir plus de communes'), // prettier-ignore
      found.length > 1 && h('a', { class: 'btn', href: `../acheter/#${plan.budget ? `prix=${plan.budget}&` : ''}c=${found.slice(0, 3).map((r) => r.c[1]).join()}` }, `Comparer les ${found.length > 2 ? 'trois' : 'deux'} premières`), // prettier-ignore
    ),
    h(
      'p',
      { class: 'note' },
      plan.budget ? `Surface : ce que ${eur(plan.budget)} permettent au prix médian. ` : '',
      `Une commune compte si son centre est à portée et si elle a eu assez de ventes.${starred ? ` * Prix ${d.span}, faute d’assez de ventes sur un an.` : ''}`,
    ),
  );
}

/* ---------- Carte ---------- */
const dots = ({ found }) => {
  const cuts = fifths(found);
  return {
    type: 'FeatureCollection',
    features: found.map((r, i) => ({
      type: 'Feature',
      properties: { i, color: RAMP[Math.round((cuts.filter((c) => r.ppm2 >= c).length / Math.max(1, cuts.length)) * 4)] },
      geometry: { type: 'Point', coordinates: [r.c[3], r.c[4]] },
    })),
  };
};
function paint(move) {
  if (!ready || !drawn) return;
  const zones = {
      type: 'FeatureCollection',
      features: drawn.zones.map((l, i) => ({ type: 'Feature', properties: { color: ZONE[i] }, geometry: l.at(-1)[1] })),
    },
    works = {
      type: 'FeatureCollection',
      features: drawn.works.map((w, i) => ({
        type: 'Feature',
        properties: { color: ZONE[i] },
        geometry: { type: 'Point', coordinates: w.at },
      })),
    },
    towns = dots(drawn);
  popup?.remove();
  if (map.getSource('zones')) for (const [k, v] of Object.entries({ zones, works, towns })) map.getSource(k).setData(v);
  else {
    for (const [k, data] of Object.entries({ zones, works, towns })) map.addSource(k, { type: 'geojson', data });
    const ring = '#fff',
      size = (a, b) => ['interpolate', ['linear'], ['zoom'], 7, a, 12, b];
    map.addLayer({ id: 'zone', type: 'fill', source: 'zones', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.13 } });
    map.addLayer({ id: 'bord', type: 'line', source: 'zones', paint: { 'line-color': ['get', 'color'], 'line-width': 2 } });
    map.addLayer({ id: 'towns', type: 'circle', source: 'towns', paint: { 'circle-color': ['get', 'color'], 'circle-radius': size(3.5, 10), 'circle-stroke-color': ring, 'circle-stroke-width': size(0.7, 2) } }); // prettier-ignore
    map.addLayer({ id: 'works', type: 'circle', source: 'works', paint: { 'circle-color': ring, 'circle-radius': 7, 'circle-stroke-color': ['get', 'color'], 'circle-stroke-width': 5 } }); // prettier-ignore
  }
  legend();
  if (!move) return;
  map.resize();
  const [w, s, e, n] = drawn.zones.map((l) => frame(l.at(-1)[1])).reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]); // prettier-ignore
  map.fitBounds([w, s, e, n], { padding: 30, animate: false });
}
function legend() {
  const l = drawn.found.map((r) => r.ppm2),
    show = l.length > 4;
  $('cle').hidden = !show;
  if (show) $('cle').replaceChildren(h('span', {}, `${n0(Math.min(...l))} €/m²`), ...RAMP.map((c) => h('i', { style: `background:${c}` })), h('span', {}, `${n0(Math.max(...l))} €/m²`)); // prettier-ignore
}
function touched(e) {
  const p = e.point,
    hit = map.getLayer('towns') && map.queryRenderedFeatures([[p.x - 8, p.y - 8], [p.x + 8, p.y + 8]], { layers: ['towns'] })[0]; // prettier-ignore
  if (!hit) return;
  const r = drawn.found[hit.properties.i];
  popup?.remove();
  popup = new gl.Popup({ maxWidth: '260px', locale: LOCALE })
    .setLngLat([r.c[3], r.c[4]])
    .setDOMContent(h('div', {}, h('b', {}, link(drawn.d, r.c)), h('p', {}, `${eurm2(r.ppm2)}, ${journeys(r)}`)))
    .addTo(map);
}
async function open() {
  let style;
  try {
    [gl, style] = await Promise.all([import('../vendor/maplibre-gl.mjs'), basemap(dark(), restyle)]);
    map = new gl.Map({
      container: 'carte',
      style,
      bounds: [-5.2, 41.3, 9.7, 51.2],
      maxZoom: 15,
      locale: { ...LOCALE, 'Map.Title': 'Carte des communes à portée' },
      dragRotate: false,
      attributionControl: false,
    });
  } catch (e) {
    console.warn('Carte', e);
    return $('carte').replaceChildren(h('p', { class: 'note' }, 'La carte n’a pas pu être chargée. La liste fonctionne sans elle.'));
  }
  window.__map = map;
  map.touchZoomRotate.disableRotation();
  map.addControl(new gl.NavigationControl({ showCompass: false }), 'top-right');
  map.addControl(new gl.FullscreenControl(), 'top-right');
  map.addControl(new gl.ScaleControl(), 'bottom-left');
  map.addControl(new gl.AttributionControl({ compact: true }), 'bottom-right');
  map.on('error', (e) => {
    if (!/404|AJAXError/.test(String(e.error?.message))) console.warn(e.error);
  });
  map.on('click', touched);
  map.on('style.load', () => {
    const first = !ready;
    ready = true;
    paint(first);
  });
}
async function restyle() {
  if (map) map.setStyle(await basemap(dark()), { diff: false });
}
system.addEventListener('change', restyle);
function start() {
  plan = readPlan(location.hash);
  form();
  if (plan.works.some(Boolean)) return look();
  say('Par exemple : ', h('a', { href: EXAMPLE }, 'à 45 minutes de Bordeaux et à 30 minutes de Libourne'), '.');
}
addEventListener('hashchange', start);
start();
open();
