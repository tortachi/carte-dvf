// Lien entre deux données, sans affichage. Tout se calcule sur les rangs : quelques communes hors norme ne changent rien.
import { quantile } from './core.js';

/** Rang de chaque valeur, de 0 à 1 ; les ex aequo partagent le même. */
export function ranks(values) {
  const order = values.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]),
    out = [];
  for (let i = 0; i < order.length;) {
    let j = i;
    while (j < order.length && order[j][0] === order[i][0]) j++;
    for (let k = i; k < j; k++) out[order[k][1]] = (i + j - 1) / 2 / Math.max(1, order.length - 1);
    i = j;
  }
  return out;
}
/** Corrélation des rangs (Spearman), de −1 à 1. */
export function relation(points) {
  const a = ranks(points.map((p) => p.x)),
    b = ranks(points.map((p) => p.y));
  let ab = 0,
    aa = 0,
    bb = 0;
  a.forEach((u, i) => {
    ab += (u - 0.5) * (b[i] - 0.5);
    aa += (u - 0.5) ** 2;
    bb += (b[i] - 0.5) ** 2;
  });
  return { r: aa && bb ? ab / Math.sqrt(aa * bb) : 0, a, b };
}
/** Force du lien, en mots ; null s'il est trop faible pour en parler. */
export const strength = (r, n) =>
  Math.abs(r) < Math.max(0.2, 2.6 / Math.sqrt(n)) ? null : Math.abs(r) < 0.4 ? 'faible' : Math.abs(r) < 0.65 ? 'net' : 'fort';
/** Points les plus loin de ce que la tendance laisse attendre : [au-dessous, au-dessus]. */
export function outliers(points, { r, a, b }, n = 5) {
  const gap = points.map((p, i) => [b[i] - 0.5 - r * (a[i] - 0.5), p]).sort((u, v) => u[0] - v[0]);
  return [gap.slice(0, n), gap.slice(-n).reverse()].map((l) => l.filter(([g]) => Math.abs(g) > 0.2).map(([, p]) => p));
}
/** Tendance : valeur médiane de y par tranches égales de x. */
export function middle(points, bins = 6) {
  const l = [...points].sort((p, q) => p.x - q.x),
    size = l.length / bins,
    med = (part, k) => quantile(part.map((p) => p[k]).sort((u, v) => u - v), 0.5); // prettier-ignore
  return size < 5
    ? []
    : Array.from({ length: bins }, (_, i) => l.slice(Math.round(i * size), Math.round((i + 1) * size))).map((part) => [
        med(part, 'x'),
        med(part, 'y'),
      ]);
}
/** Étendue d'un axe, sans les 1 % de valeurs extrêmes, qui sont ramenées au bord. */
export function span(values) {
  const l = [...values].sort((a, b) => a - b),
    q = l.length > 100 ? 0.01 : 0,
    lo = quantile(l, q),
    hi = quantile(l, 1 - q),
    pad = (hi - lo || Math.abs(hi) || 1) * 0.04;
  return [lo - pad, hi + pad];
}
/** Quelques repères ronds dans une étendue. */
export function ticks([lo, hi], count = 5) {
  const raw = (hi - lo) / count,
    p = 10 ** Math.floor(Math.log10(raw)),
    step = [1, 2, 5, 10].map((k) => k * p).find((k) => k >= raw),
    out = [];
  for (let i = Math.ceil(lo / step); i * step <= hi; i++) out.push(+(i * step).toPrecision(12));
  return out;
}
