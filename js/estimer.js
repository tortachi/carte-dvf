// Calcul d'une estimation à partir des ventes voisines. Réglé et mesuré par scripts/mesure.mjs sur des ventes que le calcul n'a pas vues.
import { distance, usable } from './core.js';

const REACH = 4000, // rayon de recherche, en mètres
  STEPS = [250, 500, 1000, 2000, REACH],
  YEAR = 31557600000;
/** Effet habituel d'un écart de surface, de terrain et de date sur le prix au m² : point de départ, que les ventes locales corrigent. */
const USUAL = { maison: [-0.35, 0.1, 0], appartement: [-0.2, 0, 0] },
  TRUST = [4, 4, 20];
/** Demi-largeur maximale de la fourchette (en logarithme), fiabilité annoncée, et écart médian mesuré avec le prix réel, en %. */
const LEVELS = [
  [0.2, 'bonne', 7],
  [0.32, 'moyenne', 13],
  [Infinity, 'faible', 18],
];

/** Effet de la classe énergie sur le prix d'une maison, vérifié sur des communes qui n'ont pas servi à le calculer. Rien de tel, mesuré, pour les appartements. */
export const ENERGY = { A: 0.07, B: 0.05, C: 0.04, D: 0, E: -0.04, F: -0.08, G: -0.08 };

/** Valeur sous laquelle se trouve la part q du poids total. */
export function weightedQuantile(list, q) {
  const v = [...list].sort((a, b) => a.v - b.v);
  let left = v.reduce((a, x) => a + x.w, 0) * q;
  for (const x of v) if ((left -= x.w) <= 0) return x.v;
  return v.at(-1).v;
}
/** Résout un petit système linéaire par élimination. */
export function solve(A, b) {
  const n = b.length;
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const f = A[j][i] / A[i][i];
      for (let k = i; k < n; k++) A[j][k] -= f * A[i][k];
      b[j] -= f * b[i];
    }
  const x = [];
  for (let i = n - 1; i >= 0; i--) x[i] = (b[i] - A[i].reduce((s, a, k) => (k > i ? s + a * x[k] : s), 0)) / A[i][i];
  return x;
}
/** Ventes semblables au bien, avec leur écart de distance, de surface, de terrain et de date. */
function comparable(sales, t) {
  const last = Date.parse(sales.reduce((m, s) => (s.date > m ? s.date : m), ''));
  const pool = [];
  for (const s of sales) {
    if (s.kind !== t.kind || !usable(s) || s.lon === null) continue;
    const size = Math.log(s.area / t.area);
    if (Math.abs(size) > 0.7 || (t.rooms && s.rooms && Math.abs(s.rooms - t.rooms) > 2)) continue;
    const d = distance(t.lon, t.lat, s.lon, s.lat);
    if (d > REACH) continue;
    const land = t.kind === 'maison' && t.land && s.land ? Math.max(-2, Math.min(2, Math.log(s.land / t.land))) : 0;
    pool.push({ s, d, y: Math.log(s.ppm2), x: [size, land, (last - Date.parse(s.date)) / YEAR] });
  }
  return pool.sort((a, b) => a.d - b.d);
}
/** Effet de la surface, du terrain et de la date dans ce quartier. Les prix très à part comptent peu. */
function effects(pool, usual) {
  const base = weightedQuantile(
    pool.map((p) => ({ v: p.y, w: p.w })),
    0.5,
  );
  let beta = [0, ...usual];
  for (let turn = 0; turn < 2; turn++) {
    const A = beta.map(() => beta.map(() => 0)),
      b = beta.map(() => 0);
    for (const p of pool) {
      const x = [1, ...p.x],
        gap = p.y - base - x.reduce((s, v, i) => s + v * beta[i], 0),
        w = Math.sqrt(p.w) / (1 + (gap / 0.3) ** 2);
      x.forEach((v, i) => {
        b[i] += w * v * (p.y - base);
        x.forEach((u, j) => (A[i][j] += w * v * u));
      });
    }
    usual.forEach((v, i) => {
      A[i + 1][i + 1] += TRUST[i];
      b[i + 1] += TRUST[i] * v;
    });
    A[0][0] += 1e-6;
    beta = solve(A, b);
  }
  return beta.slice(1);
}
/** Estime un bien { kind, area, rooms, land, lon, lat, energy }. */
export function estimate(sales, t) {
  let pool = comparable(sales, t);
  if (pool.length < 5) return { ok: false, count: pool.length, radius: REACH };
  // L'étendue suit la densité des ventes : la rue en ville, la commune et ses voisines à la campagne.
  const span = Math.max(150, pool[Math.min(pool.length, 15) - 1].d);
  pool = pool.filter((p) => p.d <= span * 3);
  for (const p of pool) {
    const [size, land, age] = p.x;
    p.w = Math.exp(-p.d / span - age / 8 - Math.abs(size) / 0.35 - Math.abs(land) / 0.9) * (p.d < 12 ? 10 : 1); // même immeuble
  }
  const slope = effects(pool, USUAL[t.kind]);
  const top = pool.sort((a, b) => b.w - a.w).slice(0, 60);
  // Chaque vente est ramenée à la surface, au terrain et à la date du bien estimé.
  const list = top.map((p) => ({ v: p.y - p.x.reduce((s, v, i) => s + v * slope[i], 0), w: p.w }));
  const energy = (t.kind === 'maison' && ENERGY[t.energy]) || 0;
  for (const x of list) x.v += energy;
  const middle = weightedQuantile(list, 0.5);
  let mid = middle;
  for (let i = 0; i < 5; i++) {
    let sum = 0,
      weight = 0;
    for (const { v, w } of list) {
      const k = w / (1 + ((v - mid) / 0.25) ** 2);
      sum += k * v;
      weight += k;
    }
    mid = sum / weight;
  }
  const total = list.reduce((s, x) => s + x.w, 0),
    count = total ** 2 / list.reduce((s, x) => s + x.w ** 2, 0); // nombre de ventes qui comptent vraiment
  const side = (gap) => Math.hypot(1.1 * gap, 0.15 * (1 + 2 / count)),
    down = side(middle - weightedQuantile(list, 0.15)),
    up = side(weightedQuantile(list, 0.85) - middle);
  const far = Math.max(...top.map((p) => p.d)),
    price = Math.exp(mid) * t.area,
    [, confidence, error] = LEVELS.find(([max]) => (down + up) / 2 < max);
  return {
    ok: true,
    ppm2: Math.exp(mid),
    low: price * Math.exp(-down),
    mid: price,
    high: price * Math.exp(up),
    radius: STEPS.find((r) => r >= far),
    confidence,
    error,
    comps: top.map((p) => ({ sale: p.s, d: p.d })),
    prices: list.map(({ v, w }) => ({ price: Math.exp(v) * t.area, w })),
  };
}
/** Part des ventes semblables, ramenées à ce bien, qui se sont faites sous un prix. */
export const below = ({ prices }, price) =>
  prices.reduce((s, x) => s + (x.price < price ? x.w : 0), 0) / prices.reduce((s, x) => s + x.w, 0);
