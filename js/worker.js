import { communesIn, MAX_COMMUNES, partsIn, salesUrl, tilesIn } from './core.js';

const asked = new Set(),
  early = new Map();
async function read(url, part) {
  const r = await fetch(url);
  if (r.status === 404) return part ? null : { none: true }; // quartier d'un découpage remplacé, ou commune sans vente publiée
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const blob = await r.blob();
  // Certains serveurs décompressent eux-mêmes : on se fie à la signature gzip.
  const [a, b] = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  // Le contenu part tel quel : déplié ici, il coûterait trois fois plus cher à transmettre.
  return JSON.parse(
    a === 0x1f && b === 0x8b ? await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).text() : await blob.text(),
  );
}
/** À l'arrivée, prend de l'avance sur la carte : les communes du cadre sont lues avant qu'elle les demande. */
async function ahead(box, root) {
  const tiles = await Promise.all(
    tilesIn(box).map((k) => fetch(new URL(`data/index/${k}.json`, root)).then((r) => (r.ok ? r.json() : {}))),
  );
  for (const { code, cut } of communesIn(tiles, box).slice(0, MAX_COMMUNES))
    for (const part of partsIn(code, cut, box)) {
      const url = salesUrl(code, part, root);
      if (asked.has(url)) continue;
      const sales = read(url, part);
      sales.catch(() => {}); // la carte la redemandera
      early.set(url, sales);
    }
}
// Téléchargement et lecture hors du fil principal : la carte reste fluide.
self.onmessage = async ({ data: { key, part, url, box, root } }) => {
  if (box) return ahead(box, root).catch(() => {});
  asked.add(url);
  const ready = early.get(url);
  early.delete(url);
  try {
    self.postMessage({ key, part, pack: ready ? await ready.catch(() => read(url, part)) : await read(url, part) });
  } catch (e) {
    self.postMessage({ key, part, error: String(e.message || e) });
  }
};
