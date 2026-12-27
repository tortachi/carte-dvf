// État partagé : filtres, position, adresse de la page, mémoire locale.
import { KINDS } from './core.js';
import { THEMES } from './indicators.js';
import { LAYERS } from './context.js';

export const LOCAL_ZOOM = 11.7, MAX_COMMUNES = 12;
export const EMPTY = { type: 'FeatureCollection', features: [] };

export const NUM_KEYS = ['from', 'to', 'priceMin', 'priceMax', 'areaMin', 'areaMax', 'roomsMin', 'roomsMax', 'landMin', 'landMax', 'ppmMin', 'ppmMax'];
export const state = {
  f: { type: 'logement' }, tab: 'marche', sort: 'date', shown: 40,
  zone: null, drawing: null, parcel: null, parcelInfo: null, est: { kind: 'appartement', area: '', rooms: '', land: '', point: null, label: '' }, estOut: null, picking: false, sat: false, theme: 'prix', layers: new Set(), parcelAt: null, place: null, hover: null,
};
export let map, locate;
export function setMap(m, l) { map = m; locate = l; }

export const dark = () => document.documentElement.dataset.theme === 'dark';
export const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
export const ramp = (v = 'r') => [0, 1, 2, 3, 4].map((i) => css(`--${v}${i}`));
export const isLocal = () => map.getZoom() >= LOCAL_ZOOM;
export const natMetric = () => ({ maison: 1, appartement: 2 })[state.f.type] ?? 0;

/* ---------- Adresse de la page ---------- */
export function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  const c = (p.get('c') || '').split(',').map(Number);
  if (KINDS[p.get('type')]) state.f.type = p.get('type');
  for (const k of NUM_KEYS) { const v = p.get(k); if (v && Number.isFinite(+v)) state.f[k] = +v; }
  if (/^[\dAB]{5}[\dA-Z]{9}$/.test(p.get('p') || '')) state.parcel = p.get('p');
  if (p.get('o') === 'estimer') state.tab = 'estimer';
  if (THEMES[p.get('t')]) state.theme = p.get('t');
  for (const id of (p.get('l') || '').split('.')) if (LAYERS.some((l) => l.id === id)) state.layers.add(id);
  return c.length === 3 && c.every(Number.isFinite) && Math.abs(c[0]) <= 85 && Math.abs(c[1]) <= 180 ? { center: [c[1], c[0]], zoom: c[2] } : null;
}
export function writeHash(push) {
  const p = new URLSearchParams(), c = map.getCenter();
  p.set('c', [c.lat.toFixed(5), c.lng.toFixed(5), map.getZoom().toFixed(2)].join(','));
  if (state.f.type !== 'logement') p.set('type', state.f.type);
  for (const k of NUM_KEYS) if (state.f[k] != null) p.set(k, state.f[k]);
  if (state.parcel) p.set('p', state.parcel);
  if (state.theme !== 'prix') p.set('t', state.theme);
  if (state.layers.size) p.set('l', [...state.layers].join('.'));
  const url = '#' + p.toString().replaceAll('%2C', ',');
  // Une fiche ouverte crée une étape : le bouton Retour du navigateur la referme.
  if (push) history.pushState({ fiche: true }, '', url); else history.replaceState(history.state, '', url);
}
/* ---------- Mémoire locale : biens enregistrés et recherches ---------- */
export const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)) || []; } catch { return []; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
};
export const isSaved = (id) => store.get('saved').some((x) => x.id === id);
