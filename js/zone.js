// Zone dessinée à la main, et choix d'un point sur la carte.
import { readZone, writeZone } from './core.js';
import { syncTools, tap, touch } from './carte.js';
import { loadVisible, status } from './donnees.js';
import { map, state, writeHash } from './etat.js';
import { openSheet, render } from './panneau.js';

export function drawZone() {
  const pts = state.drawing || [],
    ring = state.zone;
  const features = ring
    ? [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[...ring, ring[0]]] } }]
    : pts.map((p) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: p } }));
  if (!ring && pts.length > 1) features.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: pts } });
  map.getSource('zone')?.setData({ type: 'FeatureCollection', features });
}

/** Un coin de plus ; toucher le premier ferme la zone. */
export function addVertex(p, px) {
  const first = state.drawing[0] && map.project(state.drawing[0]);
  if (state.drawing.length >= 3 && Math.hypot(first.x - px.x, first.y - px.y) < 14) return closeZone();
  state.drawing.push(p);
  drawZone();
  drawHint();
}
export function drawHint() {
  if (state.drawing.length < 3) status(tap() + ' la carte pour placer les coins de la zone.', 'Annuler', stopDraw);
  else status((touch() ? 'Touchez à nouveau' : 'Recliquez sur') + ' le premier point pour fermer la zone.', 'Terminer', closeZone);
}
function closeZone() {
  state.zone = readZone(writeZone(state.drawing)) || state.drawing; // arrondie comme dans l'adresse : le lien partagé rend les mêmes ventes
  stopDraw();
  state.shown = 40;
  render(true);
  openSheet(true);
  writeHash();
  loadVisible();
}
export function eraseZone() {
  state.zone = null;
  drawZone();
  writeHash();
  loadVisible();
  render();
}
export function stopDraw() {
  state.drawing = null;
  map.doubleClickZoom.enable();
  map.getCanvas().style.cursor = '';
  drawZone();
  status(null);
  syncTools();
}
/** Fin du placement d'un bien sur la carte, choisi ou abandonné. */
export function stopPick() {
  if (!state.picking) return;
  state.picking = false;
  map.getCanvas().style.cursor = '';
  status(null);
}
