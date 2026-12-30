// Ce qui entoure une parcelle : règles de calcul, sans accès au réseau.
import { distance, inPolygon } from './base.js';

/** Types de lieux rangés par carreaux dans data/lieux/. */
export const LIEUX = {
  fs: { label: 'France services (aide aux démarches)', text: 'F', color: '#1d5fd1' },
  dechet: { label: 'Déchèterie', text: 'T', color: '#5c6b1a' },
  friche: { label: 'Friche', text: 'F', color: '#8a4b14' },
};
export const GRAVITY = ['Accident avec blessé léger', 'Accident avec blessé hospitalisé', 'Accident mortel'];
export const LANES = { 1: 'Piste cyclable ou voie verte', 2: 'Bande cyclable ou couloir de bus' };

/** Accidents [longitude, latitude, année, gravité de 0 à 2] à moins de « max » mètres : nombre par gravité. */
export function crashes(list, at, max = 200) {
  const n = [0, 0, 0];
  for (const [lon, lat, , g] of list) if (distance(...at, lon, lat) <= max) n[g]++;
  return n;
}
/** Distance en mètres d'un point à un tracé [lon, lat, lon, lat, …]. */
export function toLine([x, y], line) {
  const kx = 111320 * Math.cos((y * Math.PI) / 180), ky = 110540; let best = Infinity;
  for (let i = 0; i + 3 < line.length; i += 2) {
    const ax = (line[i] - x) * kx, ay = (line[i + 1] - y) * ky, dx = (line[i + 2] - x) * kx - ax, dy = (line[i + 3] - y) * ky - ay;
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}
/** Points à interroger pour la pente : ouest, est, sud, nord, à « d » mètres. */
export const around = ([x, y], d = 15) => { const a = d / (111320 * Math.cos((y * Math.PI) / 180)), b = d / 110540; return [[x - a, y], [x + a, y], [x, y - b], [x, y + b]]; };
/** Pente en %, d'après les quatre altitudes rendues par « around ». */
export const slope = ([w, e, s, n], d = 15) => ([w, e, s, n].every((z) => z > -1000) ? Math.hypot(e - w, n - s) / (2 * d) * 100 : null);
export const slopeText = (p) => (p < 3 ? 'Terrain presque plat' : p < 10 ? 'Pente légère' : p < 20 ? 'Pente marquée' : 'Forte pente');

/** Un point est-il dans une surface GeoJSON, hors de ses trous ? */
export const covers = (at, g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).some((r) => inPolygon(at[0], at[1], r[0]) && !r.slice(1).some((h) => inPolygon(at[0], at[1], h)));
/** Zones à faibles émissions en vigueur au jour dit, qui contiennent le point. */
export const lowEmission = (features, at, day) => features.filter((f) => (!f.properties.fin || f.properties.fin >= day) && f.properties.debut <= day && covers(at, f.geometry));

// Groupes de cultures du registre parcellaire graphique.
const CROPS = { 1: 'blé', 2: 'maïs', 3: 'orge', 4: 'céréales', 5: 'colza', 6: 'tournesol', 7: 'oléagineux', 8: 'protéagineux', 9: 'plantes à fibres', 11: 'jachère', 14: 'riz', 15: 'légumes secs', 16: 'fourrage', 17: 'landes et estives', 18: 'prairie', 19: 'prairie', 20: 'verger', 21: 'vigne', 22: 'fruits à coque', 23: 'oliviers', 24: 'cultures industrielles', 25: 'légumes ou fleurs', 26: 'canne à sucre' };
/** Cultures déclarées, de la plus étendue à la moins étendue. */
export function crops(props) {
  const area = new Map();
  for (const p of props) { const k = CROPS[+p.code_group] || 'autres cultures'; area.set(k, (area.get(k) || 0) + (+p.surf_parc || 0)); }
  return [...area].sort((a, b) => b[1] - a[1]).map(([k]) => k);
}
/** Surface en km² d'une zone, contour extérieur seulement. */
export function surface(g) {
  let s = 0;
  for (const [ring] of g.type === 'Polygon' ? [g.coordinates] : g.coordinates) {
    const k = 111.32 * 110.54 * Math.cos((ring[0][1] * Math.PI) / 180); let a = 0;
    for (let i = 1; i < ring.length; i++) a += (ring[i - 1][0] - ring[0][0]) * (ring[i][1] - ring[0][1]) - (ring[i][0] - ring[0][0]) * (ring[i - 1][1] - ring[0][1]);
    s += Math.abs(a / 2) * k;
  }
  return s;
}
