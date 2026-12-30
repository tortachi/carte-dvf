// Population d'une commune depuis 1876 : points, phrases et courbe, pour la carte comme pour les pages écrites d'avance.
import { n0, plural } from './ui.js';

/** Points [année, habitants] d'une commune dans un fichier data/population/, sans les années inconnues. */
export const points = (file, code) => (file?.com[code] ?? []).flatMap((n, i) => (n === null ? [] : [[file.years[i], n]]));
/** Habitants au recensement le plus proche d'une année ; null s'il est à plus de dix ans. */
export function around(list, year) {
  const last = list.at(-1);
  if (!last || year === null) return null;
  const y = Math.min(year, last[0]),
    best = list.reduce((a, b) => (Math.abs(b[0] - y) < Math.abs(a[0] - y) ? b : a));
  return Math.abs(best[0] - y) <= 10 ? best : null;
}
const high = (l) => l.reduce((a, b) => (b[1] >= a[1] ? b : a)),
  low = (l) => l.reduce((a, b) => (b[1] < a[1] ? b : a));
/** Ce que la courbe raconte, en une à trois phrases. */
export function tale(list) {
  const [first, last] = [list[0], list.at(-1)],
    top = high(list),
    out = [`${plural(first[1], 'habitant')} en ${first[0]}, ${n0(last[1])} en ${last[0]}.`];
  if (top === last) out.push(`Jamais autant d’habitants qu’en ${last[0]}.`);
  else if (top !== first && top[1] >= last[1] * 1.05) out.push(`Le plus haut : ${n0(top[1])}, en ${top[0]}.`);
  else if (top === first && last[1] <= first[1] * 0.5) out.push('C’est moins de la moitié d’autrefois.');
  const end = list.slice(list.indexOf(top)),
    bottom = low(top === last ? list : end);
  if (bottom !== last && bottom !== first && last[1] >= bottom[1] * 1.2 && bottom[1] < first[1])
    out.push(`Le plus bas : ${n0(bottom[1])}, en ${bottom[0]}.`);
  return out;
}
/** Assez de recensements pour une courbe, et assez d'habitants pour qu'elle dise quelque chose. */
export const drawable = (list) => list.length >= 8 && high(list)[1] >= 20;

const W = 400,
  H = 190,
  X = [6, W - 6],
  Y = [26, H - 24];
/** La courbe, en arbre [balise, attributs, enfants] : « markup » l'écrit dans une page, « grown » la dessine à l'écran. */
export function curve(list) {
  const [from, to] = [list[0][0], list.at(-1)[0]],
    top = high(list),
    x = (y) => Math.round(X[0] + ((y - from) / (to - from)) * (X[1] - X[0])),
    y = (n) => Math.round(Y[1] - (n / top[1]) * (Y[1] - Y[0])),
    line = list.map(([a, n]) => `${x(a)},${y(n)}`).join(' ');
  const side = (px) => (px < 60 ? 'start' : px > W - 60 ? 'end' : 'middle');
  const years = [from, 1900, 1950, 2000, to].filter((a, i, l) => a >= from && a <= to && (i === 0 || i === 4 || (x(a) - x(from) > 52 && x(to) - x(a) > 52)) && l.indexOf(a) === i); // prettier-ignore
  // Le plus haut n'est nommé que s'il est loin des deux bouts : leurs nombres se toucheraient.
  const named = [list[0], list.at(-1), ...(x(top[0]) > 95 && x(top[0]) < W - 95 ? [top] : [])];
  return [
    'svg',
    { class: 'pop', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Habitants de ${from} à ${to}` },
    [
      ['path', { d: `M${X[0]} ${Y[1]}L${line.replaceAll(' ', 'L').replaceAll(',', ' ')}L${X[1]} ${Y[1]}Z` }, []],
      ['polyline', { points: line }, []],
      ...named.map(([a, n]) => ['circle', { cx: x(a), cy: y(n), r: 4 }, []]),
      ...named.map(([a, n]) => ['text', { x: x(a), y: y(n) - 10, 'text-anchor': side(x(a)), class: 'n' }, [n0(n)]]),
      ...years.map((a) => ['text', { x: x(a), y: H - 6, 'text-anchor': side(x(a)) }, [String(a)]]),
    ],
  ];
}
export const every = (list) => list.map(([a, n]) => `${a}\u00a0: ${n0(n)}`).join(', ');
export const NOTE = 'Dans les limites actuelles de la commune. Source : INSEE, recensements.';
