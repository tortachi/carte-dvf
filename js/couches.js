// Couches publiques et leur menu.
import { $, h } from './ui.js';
import { LAYERS, livePoints } from './context.js';
import { LOCAL_ZOOM } from './core.js';
import { css, dark, map, state, writeHash } from './etat.js';
import { status } from './donnees.js';
import { setBase, syncTools } from './carte.js';
import { render } from './panneau.js';

/* ---------- Couches publiques ---------- */
const LIVE = LAYERS.filter((l) => l.live);
/** Ajoute les couches de fond choisies, à la carte ou à un style en préparation. */
export function addRasters(before, to = map) {
  for (const l of LAYERS) if (!l.live && state.layers.has(l.id) && !to.getLayer('ov-' + l.id)) {
    if (l.geo) {
      to.addSource('ov-' + l.id, { type: 'geojson', data: l.geo });
      to.addLayer({ id: 'ov-' + l.id, type: 'fill', source: 'ov-' + l.id, minzoom: l.min, paint: { 'fill-color': l.color, 'fill-opacity': 0.25, 'fill-outline-color': l.color } }, before);
      continue;
    }
    to.addSource('ov-' + l.id, { type: 'raster', tiles: [l.tiles], tileSize: l.size || 256, minzoom: l.min, maxzoom: l.max });
    to.addLayer({ id: 'ov-' + l.id, type: 'raster', source: 'ov-' + l.id, minzoom: l.min, paint: { 'raster-opacity': l.opacity } }, before);
  }
}
/** Les couleurs de prix s'effacent quand une couche de fond est affichée par-dessus. */
export function shadePrices() {
  const k = LAYERS.some((l) => !l.live && state.layers.has(l.id)) ? 0.15 : 1;
  if (map.getLayer('dep-fill')) map.setPaintProperty('dep-fill', 'fill-opacity', 0.75 * k);
  for (const id of ['com', 'arr']) if (map.getLayer(id + '-fill')) map.setPaintProperty(id + '-fill', 'fill-opacity', ['interpolate', ['linear'], ['zoom'], 10.5, 0.68 * k, LOCAL_ZOOM, 0]);
}
function toggleLayer(id) {
  const l = LAYERS.find((x) => x.id === id), on = !state.layers.has(id);
  // Deux couches pleines superposées seraient illisibles : la nouvelle remplace l'ancienne.
  if (on && l.solid) for (const o of LAYERS) if (o.solid && state.layers.has(o.id)) toggleLayer(o.id);
  if (on) state.layers.add(id); else state.layers.delete(id);
  if (map.getLayer('sales')) map.setPaintProperty('sales', 'circle-opacity', state.layers.has('dpe') ? 0.3 : 0.92);
  if (map.getLayer('target')) {
    if (l.live) { for (const s of l.line ? [''] : ['', '-txt']) map.setLayoutProperty(`live-${id}${s}`, 'visibility', on ? 'visible' : 'none'); loadLive(); }
    else if (on) addRasters('pci-fill');
    else if (map.getLayer('ov-' + id)) { map.removeLayer('ov-' + id); map.removeSource('ov-' + id); }
  }
  shadePrices(); layersPanel(); writeHash(); syncTools();
}
let liveRun = null;
/** Recharge les points visibles ; un déplacement annule la demande précédente. */
export async function loadLive() {
  liveRun?.abort();
  const run = (liveRun = new AbortController()), b = map.getBounds(), box = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
  await Promise.all(LIVE.filter((l) => state.layers.has(l.id) && map.getZoom() >= l.min).map(async (l) => {
    try { const features = await livePoints(l.id, box, run.signal); if (!run.signal.aborted) map.getSource('live-' + l.id)?.setData({ type: 'FeatureCollection', features }); }
    catch (e) { if (!run.signal.aborted) { console.warn(l.id, e); status(`La couche « ${l.label} » ne répond pas.`, 'Réessayer', () => { status(null); loadLive(); }); } }
  }));
}
export function liveAt(pt) {
  const layers = LIVE.filter((l) => state.layers.has(l.id)).map((l) => 'live-' + l.id);
  return layers.length ? map.queryRenderedFeatures([[pt.x - 4, pt.y - 4], [pt.x + 4, pt.y + 4]], { layers })[0] : null;
}
const open = new Set(['Logement et énergie']); // rubriques dépliées
const legendKey = (l) => (l.image ? h('img', { src: l.image, alt: `Légende : ${l.label}`, loading: 'lazy', width: 240 }) : h('ul', { class: 'key' }, l.key.map(([c, t]) => h('li', {}, h('i', { style: `background:${c}` }), t))));
export function layersPanel() {
  const box = $('layers'), z = map.getZoom(), focused = document.activeElement?.id;
  if (box.hidden) return;
  const top = box.scrollTop, groups = Object.groupBy ? Object.groupBy(LAYERS, (l) => l.group) : LAYERS.reduce((a, l) => ((a[l.group] ??= []).push(l), a), {});
  const toggle = (id, label, on, fn, extra) => h('div', { class: 'opt' }, h('label', {}, h('input', { type: 'checkbox', id, checked: on, onchange: fn }), label), extra);
  box.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'Couches de la carte'), h('span', {}, state.layers.size > 0 && h('button', { class: 'link', onclick: () => [...state.layers].forEach(toggleLayer) }, 'Tout retirer'), h('button', { class: 'link', onclick: closeLayers }, 'Fermer'))),
    h('fieldset', {}, h('legend', {}, 'Fond'), toggle('bg-sat', 'Vue aérienne', state.sat, toggleSat), toggle('bg-dark', 'Mode sombre', dark(), toggleTheme)),
    ...Object.entries(groups).map(([g, list]) => h('details', { open: open.has(g) || list.some((l) => state.layers.has(l.id)), ontoggle: (e) => { if (e.target.open) open.add(g); else open.delete(g); } }, h('summary', {}, g, h('small', {}, ` ${list.length}`)), h('fieldset', { 'aria-label': g }, list.map((l) => {
      const on = state.layers.has(l.id);
      return toggle('ly-' + l.id, l.label, on, () => toggleLayer(l.id), on && h('div', { class: 'more' }, z < l.min ? h('button', { class: 'link', onclick: () => map.easeTo({ zoom: l.min + 0.2 }) }, 'Zoomer pour l’afficher') : null, legendKey(l), l.hint && h('p', { class: 'note' }, l.hint)));
    })))),
    h('p', { class: 'note' }, 'Sources : IGN, INSEE, ADEME, Éducation nationale, ministère de la Culture, DGAC, Météo-France, INPN, ONF, Anah, Arcep, SNCF, Cerema, ANCT, INAO, ministère de l’Intérieur, Geovelo et OpenStreetMap, transport.data.gouv.fr.'));
  box.scrollTop = top;
  if (focused) $(focused)?.focus({ preventScroll: true });
}
export function closeLayers() { $('layers').hidden = true; $('t-layers').setAttribute('aria-expanded', 'false'); $('t-layers').focus(); }
function toggleSat() { state.sat = !state.sat; if (map.getLayer('ortho')) { map.setLayoutProperty('ortho', 'visibility', state.sat ? 'visible' : 'none'); map.setPaintProperty('pci-line', 'line-color', state.sat ? '#ffffff' : css('--ink')); } syncTools(); }
function toggleTheme() { const v = dark() ? 'light' : 'dark'; document.documentElement.dataset.theme = v; try { localStorage.setItem('theme', v); } catch {} setBase(); render(); }
