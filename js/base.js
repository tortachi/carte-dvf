// Briques communes au navigateur et à la fabrication des données : les modifier refait toutes les données à la publication.

// Bornes de plausibilité du prix au m² : au-delà, la vente reste visible mais sort des médianes.
export const BOUNDS = { maison: [100, 50000], appartement: [100, 50000], local: [20, 50000], terrain: [0.1, 10000] };
export const KIND_IDS = ['maison', 'appartement', 'dependance', 'local', 'terrain', 'mixte', 'plan'];

/** Carreau de 0,2° d'un point. */
export const tileOf = (lon, lat) => `${Math.floor(lon * 5)}_${Math.floor(lat * 5)}`;
/** Carreaux de 0,2° touchés par un cadre [ouest, sud, est, nord]. */
export function tilesIn([w, s, e, n]) {
  const out = [];
  for (let x = Math.floor(w * 5); x <= Math.floor(e * 5); x++) for (let y = Math.floor(s * 5); y <= Math.floor(n * 5); y++) out.push(`${x}_${y}`);
  return out;
}

export const usable = (s) => s.ppm2 !== null && !s.note;

export function quantile(sorted, q) {
  if (!sorted.length) return null;
  const p = (sorted.length - 1) * q, i = Math.floor(p);
  return sorted[i] + ((sorted[i + 1] ?? sorted[i]) - sorted[i]) * (p - i);
}
export const median = (values) => quantile([...values].sort((a, b) => a - b), 0.5);

export function distance(lon1, lat1, lon2, lat2) {
  const r = Math.PI / 180, x = (lon2 - lon1) * r * Math.cos(((lat1 + lat2) / 2) * r), y = (lat2 - lat1) * r;
  return Math.hypot(x, y) * 6371008;
}

export function inPolygon(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
