// Répartit un travail entre les cœurs de l'ordinateur : le fichier qui appelle « team » est relancé dans chaque équipier.
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';

export { isMainThread };
/** Équipier : traite chaque travail reçu et renvoie son résultat. */
export const serve = (fn) => parentPort.on('message', async ([i, job]) => {
  try { parentPort.postMessage([i, await fn(job)]); } catch (e) { parentPort.postMessage([i, null, e.stack || String(e)]); }
});
/** Fait traiter une liste par les équipiers, « each » à la fois chacun, et rend les résultats dans l'ordre. Une erreur arrête tout. */
export async function team(url, jobs, each = 1, size = Math.min(availableParallelism(), jobs.length)) {
  const out = [], crew = [];
  let next = 0, left = jobs.length;
  try {
    await new Promise((ok, ko) => {
      if (!left) return ok();
      for (let n = 0; n < size; n++) {
        const w = new Worker(url), give = () => { if (next < jobs.length) { w.postMessage([next, jobs[next]]); next++; } };
        crew.push(w);
        w.on('error', ko); w.on('exit', (c) => ko(new Error(`équipier arrêté (${c})`)));
        w.on('message', ([i, result, error]) => { if (error) return ko(new Error(error)); out[i] = result; if (!--left) ok(); else give(); });
        for (let k = 0; k < each; k++) give();
      }
    });
  } finally { await Promise.all(crew.map((w) => w.terminate())); }
  return out;
}
