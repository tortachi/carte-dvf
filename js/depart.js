// Premier script exécuté : il demande les données de l'écran d'arrivée sans attendre que la carte soit prête.
import { sheet } from './avance.js';
import { frameOf, LOCAL_ZOOM, readPosition, SLOW } from './core.js';

export const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
/** Réponses déjà demandées, à reprendre une seule fois. */
const early = new Map();
export function getJson(url) {
  const r = early.get(url) ?? fetch(url, { signal: AbortSignal.timeout(SLOW) });
  early.delete(url);
  return r.then((x) => (x.ok ? x.json() : null)).catch(() => null);
}

const p = new URLSearchParams(location.hash.slice(1)),
  at = readPosition(p.get('c'));
if (p.get('p')) sheet().catch(() => {}); // la fiche redemandera ce qui a manqué
if (at?.zoom >= LOCAL_ZOOM) {
  const { clientWidth, clientHeight } = document.getElementById('map');
  worker.postMessage({ box: frameOf(at.center, at.zoom, clientWidth, clientHeight), root: document.baseURI });
} else if (!p.get('p'))
  for (const u of ['data/stats.json', 'data/departements.json']) {
    const r = fetch(u, { signal: AbortSignal.timeout(SLOW) });
    r.catch(() => {}); // l'échec sera vu par celui qui lira la réponse
    early.set(u, r);
  }
