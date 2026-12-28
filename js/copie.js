// Copie locale de services publics, présente seulement sur une installation privée (docs/serveur.md).
// La page annonce ce qu'elle contient : <meta name="copie" content="ecoles=2026-12-28 permis=2026-11">. Vide sur le site public.
let held = null;
const missed = new Set();
/** Date de la copie d'une source, ou null s'il n'y en a pas. */
export function copyOf(k) {
  held ??= new Map(
    (globalThis.document?.querySelector?.('meta[name="copie"]')?.getAttribute('content') || '')
      .split(' ')
      .filter(Boolean)
      .map((x) => x.split('=')),
  );
  return held.get(k) ?? null;
}
/** Lit la copie si elle existe ; sinon, ou si elle ne répond pas, interroge le service public. */
export async function first(k, local, live) {
  if (copyOf(k))
    try {
      const r = await local();
      missed.delete(k);
      return r;
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      console.warn(`copie « ${k} » illisible, service en direct`, e);
      missed.add(k);
    }
  return live();
}
/** Retient la date annoncée par une base du serveur avec sa réponse. */
export const dated = (k, date) => copyOf(k) && date && held.set(k, date);
/** Date de la copie qui a servi à la dernière lecture, ou null si le service a répondu en direct. */
export const servedBy = (k) => (missed.has(k) ? null : copyOf(k));
