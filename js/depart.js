// Premier script exécuté : il demande les données de l'écran d'arrivée sans attendre que la carte soit prête.
import { frameOf, LOCAL_ZOOM } from './core.js';

export const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
/** Réponses déjà demandées, à reprendre une seule fois. */
const early = new Map();
export function getJson(url) {
  const r = early.get(url) ?? fetch(url);
  early.delete(url);
  return r.then((x) => (x.ok ? x.json() : null)).catch(() => null);
}

const p = new URLSearchParams(location.hash.slice(1)), [lat, lon, zoom] = (p.get('c') || '').split(',').map(Number);
if (Math.abs(lat) <= 85 && Math.abs(lon) <= 180 && zoom >= LOCAL_ZOOM) {
  const { clientWidth, clientHeight } = document.getElementById('map');
  worker.postMessage({ box: frameOf([lon, lat], zoom, clientWidth, clientHeight), root: document.baseURI });
} else if (!p.get('p')) for (const u of ['data/stats.json', 'data/departements.json']) {
  const r = fetch(u);
  r.catch(() => {}); // l'échec sera vu par celui qui lira la réponse
  early.set(u, r);
}
