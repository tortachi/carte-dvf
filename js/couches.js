// Couches publiques et leur menu.
import { $, h } from './ui.js';
import { LAYERS } from './context.js';
import { LOCAL_ZOOM } from './core.js';
import { css, dark, map, state, writeHash } from './etat.js';
import { frame, status } from './donnees.js';
import { setBase, syncTools } from './carte.js';
import { render } from './panneau.js';

/* ---------- Couches publiques ---------- */
const LIVE = LAYERS.filter((l) => l.live);
/** Ajoute les couches de fond choisies, à la carte ou à un style en préparation. */
export function addRasters(before, to = map) {
  for (const l of LAYERS)
    if (!l.live && state.layers.has(l.id) && !to.getLayer('ov-' + l.id)) {
      if (l.geo) {
        to.addSource('ov-' + l.id, { type: 'geojson', data: l.geo });
        to.addLayer(
          {
            id: 'ov-' + l.id,
            type: 'fill',
            source: 'ov-' + l.id,
            minzoom: l.min,
            paint: { 'fill-color': l.color, 'fill-opacity': 0.25, 'fill-outline-color': l.color },
          },
          before,
        );
        continue;
      }
      if (l.vector) {
        to.addSource('ov-' + l.id, { type: 'vector', tiles: [l.tiles], minzoom: l.min, maxzoom: l.max });
        to.addLayer(
          {
            id: 'ov-' + l.id,
            type: 'fill',
            source: 'ov-' + l.id,
            'source-layer': l.vector,
            minzoom: l.min,
            paint: { 'fill-color': l.color, 'fill-opacity': l.opacity, 'fill-antialias': false },
          },
          before,
        );
        continue;
      }
      to.addSource('ov-' + l.id, { type: 'raster', tiles: [l.tiles], tileSize: l.size || 256, minzoom: l.min, maxzoom: l.max });
      to.addLayer(
        { id: 'ov-' + l.id, type: 'raster', source: 'ov-' + l.id, minzoom: l.min, paint: { 'raster-opacity': l.opacity } },
        before,
      );
    }
}
/** Les couleurs de prix s'effacent quand une couche de fond est affichée par-dessus. */
export function shadePrices() {
  const k = LAYERS.some((l) => !l.live && state.layers.has(l.id)) ? 0.15 : 1;
  if (map.getLayer('dep-fill')) map.setPaintProperty('dep-fill', 'fill-opacity', 0.75 * k);
  for (const id of ['com', 'arr'])
    if (map.getLayer(id + '-fill'))
      map.setPaintProperty(id + '-fill', 'fill-opacity', ['interpolate', ['linear'], ['zoom'], 10.5, 0.68 * k, LOCAL_ZOOM, 0]);
}
function toggleLayer(id) {
  const l = LAYERS.find((x) => x.id === id),
    on = !state.layers.has(id);
  // Deux couches pleines superposées seraient illisibles : la nouvelle remplace l'ancienne.
  if (on && l.solid) for (const o of LAYERS) if (o.solid && state.layers.has(o.id)) toggleLayer(o.id);
  if (on) state.layers.add(id);
  else state.layers.delete(id);
  if (map.getLayer('sales')) map.setPaintProperty('sales', 'circle-opacity', state.layers.has('dpe') ? 0.3 : 0.92);
  if (map.getLayer('target')) {
    if (l.live) {
      for (const s of l.line ? [''] : ['', '-txt']) map.setLayoutProperty(`live-${id}${s}`, 'visibility', on ? 'visible' : 'none');
      loadLive();
    } else if (on) addRasters('pci-fill');
    else if (map.getLayer('ov-' + id)) {
      map.removeLayer('ov-' + id);
      map.removeSource('ov-' + id);
    }
  }
  shadePrices();
  layersPanel();
  writeHash();
  syncTools();
}
let liveRun = null;
/** Recharge les points visibles ; un déplacement annule la demande précédente. */
export async function loadLive() {
  liveRun?.abort();
  const run = (liveRun = new AbortController()),
    box = frame();
  await Promise.all(
    LIVE.filter((l) => state.layers.has(l.id) && map.getZoom() >= l.min).map(async (l) => {
      try {
        const { livePoints } = await import('./direct.js');
        const features = await livePoints(l.id, box, run.signal);
        if (!run.signal.aborted) map.getSource('live-' + l.id)?.setData({ type: 'FeatureCollection', features });
      } catch (e) {
        if (!run.signal.aborted) {
          console.warn(l.id, e);
          status(`« ${l.label} » ne répond pas.`, 'Réessayer', () => {
            status(null);
            loadLive();
          });
        }
      }
    }),
  );
}
export function liveAt(pt) {
  const layers = LIVE.filter((l) => state.layers.has(l.id)).map((l) => 'live-' + l.id);
  return layers.length
    ? map.queryRenderedFeatures(
        [
          [pt.x - 4, pt.y - 4],
          [pt.x + 4, pt.y + 4],
        ],
        { layers },
      )[0]
    : null;
}
const open = new Set(); // rubriques dépliées
const COMMON = ['plu', 'dpe', 'ecoles', 'gares', 'commerces', 'copro']; // proposées d'emblée
const legendKey = (l) =>
  l.image
    ? h('img', { src: l.image, alt: `Légende : ${l.label}`, loading: 'lazy', width: 240 })
    : h(
        'ul',
        { class: 'key' },
        l.key.map(([c, t]) => h('li', {}, h('i', { style: `background:${c}` }), t)),
      );
const plain = (s) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
/** Tous les mots cherchés figurent dans le nom de la couche, sa rubrique ou sa légende. */
const found = (words) =>
  LAYERS.filter((l) => {
    const text = plain([l.label, l.group, ...(l.key || []).map((k) => k[1])].join(' '));
    return words.every((w) => text.includes(w));
  });
let find, clear, body; // le champ de recherche reste en place quand la liste est redessinée
export function layersPanel() {
  const box = $('layers'),
    focused = document.activeElement?.id;
  if (box.hidden) return;
  if (!body) {
    find = h('input', {
      type: 'search',
      id: 'ly-find',
      placeholder: 'Chercher : bruit, écoles, risques…',
      'aria-label': 'Chercher ce que la carte peut afficher',
      autocomplete: 'off',
      oninput: layersPanel,
    });
    clear = h(
      'button',
      {
        class: 'link',
        onclick: () => {
          [...state.layers].forEach(toggleLayer);
          find.focus();
        },
      },
      'Tout retirer',
    );
    body = h('div', {});
    box.replaceChildren(
      h(
        'div',
        { class: 'head' },
        h('h2', {}, 'Afficher sur la carte'),
        h('span', {}, clear, h('button', { class: 'link', onclick: closeLayers }, 'Fermer')),
      ),
      find,
      body,
    );
  }
  const top = box.scrollTop,
    words = plain(find.value).split(/\s+/).filter(Boolean);
  clear.hidden = !state.layers.size;
  body.replaceChildren(...(words.length ? searchList(found(words)) : fullList()));
  box.scrollTop = top;
  if (focused && focused !== 'ly-find') $(focused)?.focus({ preventScroll: true });
}
const option = (id, label, on, fn, extra) =>
  h('div', { class: 'opt' }, h('label', {}, h('input', { type: 'checkbox', id, checked: on, onchange: fn }), label), extra);
function layerOption(l) {
  const on = state.layers.has(l.id);
  return option(
    'ly-' + l.id,
    l.label,
    on,
    () => toggleLayer(l.id),
    on &&
      h(
        'div',
        { class: 'more' },
        map.getZoom() < l.min && h('button', { class: 'link', onclick: () => map.easeTo({ zoom: l.min + 0.2 }) }, 'Zoomer pour l’afficher'),
        legendKey(l),
        l.hint && h('p', { class: 'note' }, l.hint),
      ),
  );
}
const searchList = (list) => [
  list.length
    ? h('fieldset', { 'aria-label': 'Résultats' }, list.map(layerOption))
    : h('p', { class: 'note', role: 'status' }, 'Rien à ce nom.'),
];
function fullList() {
  const rest = LAYERS.filter((l) => !COMMON.includes(l.id)),
    groups = [...new Set(rest.map((l) => l.group))].map((g) => [g, rest.filter((l) => l.group === g)]);
  return [
    h(
      'fieldset',
      {},
      h('legend', {}, 'Fond'),
      option('bg-sat', 'Vue aérienne', state.sat, toggleSat),
      option('bg-dark', 'Mode sombre', dark(), toggleTheme),
    ),
    h(
      'fieldset',
      {},
      h('legend', {}, 'Les plus utiles'),
      COMMON.map((id) => layerOption(LAYERS.find((l) => l.id === id))),
    ),
    h('p', { class: 'more-layers' }, 'Toutes les autres'),
    ...groups.map(([g, list]) =>
      h(
        'details',
        {
          open: open.has(g) || list.some((l) => state.layers.has(l.id)),
          ontoggle: (e) => {
            if (e.target.open) open.add(g);
            else open.delete(g);
          },
        },
        h('summary', {}, g, h('small', {}, ` ${list.length}`)),
        h('fieldset', { 'aria-label': g }, list.map(layerOption)),
      ),
    ),
    h(
      'p',
      { class: 'note' },
      'Sources : IGN, INSEE, ADEME, Éducation nationale, ministère de la Culture, DGAC, Météo-France, INPN, ONF, Anah, Arcep, SNCF, Cerema, ANCT, INAO, ministère de l’Intérieur, Geovelo et OpenStreetMap, transport.data.gouv.fr, BRGM (Géorisques).',
    ),
  ];
}
export function closeLayers() {
  $('layers').hidden = true;
  $('t-layers').setAttribute('aria-expanded', 'false');
  $('t-layers').focus();
}
function toggleSat() {
  state.sat = !state.sat;
  if (map.getLayer('ortho')) {
    map.setLayoutProperty('ortho', 'visibility', state.sat ? 'visible' : 'none');
    map.setPaintProperty('pci-line', 'line-color', state.sat ? '#ffffff' : css('--ink'));
  }
  syncTools();
  writeHash();
}
function toggleTheme() {
  const v = dark() ? 'light' : 'dark';
  document.documentElement.dataset.theme = v;
  try {
    localStorage.setItem('theme', v);
  } catch {}
  setBase();
  render();
}
