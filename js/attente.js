// Carte d'attente : elle tient lieu de carte tant que le moteur n'est pas chargé, pour que le texte s'affiche sans lui.
// Elle connaît sa position et accepte les déplacements ; elle n'a rien à dessiner. La vraie carte reprend sa position.
import { frameOf } from './core.js';

export const FRANCE = [
  [-5.2, 41.3],
  [9.6, 51.1],
];
/** Marges autour de la France : sur grand écran, l'échelle et les sources, en bas à droite, ne couvrent pas la Corse. */
export const margins = (w) => ({ top: 0, bottom: 0, left: 0, right: w > 700 ? 120 : 0 });
export const ZOOMS = { minZoom: 4, maxZoom: 19.5 };
const clamp = (z, low = ZOOMS.minZoom, high = ZOOMS.maxZoom) => Math.min(high, Math.max(low, z));
const mercator = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)),
  back = (y) => (360 / Math.PI) * Math.atan(Math.exp(y)) - 90;

/** Position qui fait tenir un cadre dans une carte de w sur hh pixels. « padding » : un nombre, ou une marge par côté. */
export function fitted(box, w, hh, { padding = 0, minZoom, maxZoom } = {}) {
  const [west, south, east, north] = box.flat(),
    [lo, hi] = [mercator(south), mercator(north)],
    { top, bottom, left, right } = typeof padding === 'number' ? { top: padding, bottom: padding, left: padding, right: padding } : padding,
    wide = Math.max(1, w - left - right) / (((east - west) / 360) * 512),
    tall = Math.max(1, hh - top - bottom) / (((hi - lo) / (2 * Math.PI)) * 512),
    zoom = clamp(Math.log2(Math.min(wide, tall)), minZoom, maxZoom),
    world = 512 * 2 ** zoom;
  return {
    center: [(west + east) / 2 + (((right - left) / 2) * 360) / world, back((lo + hi) / 2 + (((top - bottom) / 2) * 2 * Math.PI) / world)],
    zoom,
  };
}

export class WaitingMap {
  /** « moved » : ce que la page fait après un déplacement. */
  constructor(container, at, moved) {
    this.box = container;
    this.onmove = moved;
    this.moved = false; // la vraie carte doit-elle reprendre cette position ?
    this.canvas = { style: {} };
    Object.assign(this, at ?? fitted(FRANCE, container.clientWidth, container.clientHeight, { padding: margins(container.clientWidth) }));
    this.zoom = clamp(this.zoom);
  }
  getZoom() {
    return this.zoom;
  }
  getCenter() {
    return { lng: this.center[0], lat: this.center[1] };
  }
  getContainer() {
    return this.box;
  }
  getCanvas() {
    return this.canvas;
  }
  getBounds() {
    const [w, s, e, n] = frameOf(this.center, this.zoom, this.box.clientWidth, this.box.clientHeight);
    return { getWest: () => w, getSouth: () => s, getEast: () => e, getNorth: () => n };
  }
  jumpTo({ center = this.center, zoom = this.zoom }) {
    this.center = Array.isArray(center) ? center : [center.lng, center.lat];
    this.zoom = clamp(zoom);
    this.moved = true;
    this.onmove();
  }
  easeTo(to) {
    this.jumpTo(to);
  }
  flyTo(to) {
    this.jumpTo(to);
  }
  fitBounds(box, options) {
    this.jumpTo(fitted(box, this.box.clientWidth, this.box.clientHeight, options));
  }
  queryRenderedFeatures() {
    return [];
  }
  // Rien n'est encore dessiné : ni source ni calque. Le style sera posé sur la vraie carte.
  getSource() {}
  getLayer() {}
  setStyle() {}
  once() {}
  doubleClickZoom = { enable() {}, disable() {} };
}
