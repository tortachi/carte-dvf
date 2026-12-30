// Indicateurs déjà en ligne : ils remplacent une source en panne, et font voir un fichier tronqué.
/**
 * Rend { data, lost }. « data » est null quand rien n'est encore publié (404), ou quand la lecture échoue malgré plusieurs essais :
 * « lost » le dit alors, car on ne peut plus remplacer une source en panne.
 */
export async function published(url, { tries = 3, wait = 5000, limit = 120000 } = {}) {
  for (let i = 1; ; i++)
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(limit) });
      if (r.status === 404) return { data: null, lost: false };
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = await r.json();
      if (!Array.isArray(data?.fields) || !data.com) throw new Error('format inattendu');
      return { data, lost: false };
    } catch (e) {
      if (i === tries) {
        console.warn(`Indicateurs en ligne illisibles : ${e.message}`);
        return { data: null, lost: true };
      }
      await new Promise((ok) => setTimeout(ok, wait * i));
    }
}
/** Mieux vaut garder l'ancien site que publier des communes privées d'indicateurs sans que personne ne le voie. */
export function replaceable(failed, lost) {
  if (lost && failed.length) throw new Error(`Sources en panne sans copie en ligne pour les remplacer : ${failed.join(', ')}`);
}
