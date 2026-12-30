// Premier script exécuté : il demande les données de l'écran d'arrivée sans attendre que la carte soit prête.
import { sheet } from './avance.js';
import { frameOf, LOCAL_ZOOM, readPosition, SLOW } from './core.js';
import { trace } from './journal.js';

let worker = null;
/** Lecteur des ventes, hors du fil principal. S'il s'arrête ou ne se charge pas, « onlost » est appelé et la demande suivante en relance un. */
export const reader = {
  onanswer() {},
  onlost() {},
  ask(message) {
    worker ??= launch();
    worker.postMessage(message);
  },
};
function launch() {
  const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  w.onmessage = ({ data }) => reader.onanswer(data);
  w.onerror = (e) => {
    trace('Lecteur des ventes', e.message || 'non chargé');
    w.terminate();
    if (worker === w) worker = null;
    reader.onlost();
  };
  return w;
}
/** Réponses déjà demandées, à reprendre une seule fois. */
const early = new Map();
export function getJson(url) {
  const r = early.get(url) ?? fetch(url, { signal: AbortSignal.timeout(SLOW) });
  early.delete(url);
  return r
    .then((x) => {
      if (x.ok) return x.json();
      if (x.status !== 404) trace(url, `HTTP ${x.status}`);
      return null;
    })
    .catch((e) => (trace(url, e), null));
}

const p = new URLSearchParams(location.hash.slice(1)),
  at = readPosition(p.get('c'));
if (p.get('p')) sheet().catch(() => {}); // la fiche redemandera ce qui a manqué
if (at?.zoom >= LOCAL_ZOOM) {
  const { clientWidth, clientHeight } = document.getElementById('map');
  reader.ask({ box: frameOf(at.center, at.zoom, clientWidth, clientHeight), root: document.baseURI });
} else if (!p.get('p'))
  for (const u of ['data/stats.json', 'data/departements.json']) {
    const r = fetch(u, { signal: AbortSignal.timeout(SLOW) });
    r.catch(() => {}); // l'échec sera vu par celui qui lira la réponse
    early.set(u, r);
  }
