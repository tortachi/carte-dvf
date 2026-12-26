import { unpackSales } from './core.js';

// Téléchargement et lecture hors du fil principal : la carte reste fluide.
self.onmessage = async ({ data: { key, url } }) => {
  try {
    const r = await fetch(url);
    if (r.status === 404) return self.postMessage({ key, sales: [] }); // commune sans vente publiée
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    let blob = await r.blob();
    // Certains serveurs décompressent eux-mêmes : on se fie à la signature gzip.
    const [a, b] = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
    const text = a === 0x1f && b === 0x8b ? await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).text() : await blob.text();
    self.postMessage({ key, sales: unpackSales(JSON.parse(text)) });
  } catch (e) {
    self.postMessage({ key, error: String(e.message || e) });
  }
};
