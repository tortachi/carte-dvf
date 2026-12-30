// Règles de la page « Explorer » : surface pour un budget, classements, faits marquants d'une commune.
import { EXTRA, THEMES } from './indicators.js';

/** Surfaces repères : elles ne bougent pas avec le budget, la carte change donc de couleur quand on le déplace. */
export const SIZES = [
  { from: 0, label: 'Moins de 30 m²', like: 'un studio' },
  { from: 30, label: '30 à 50 m²', like: 'un deux-pièces' },
  { from: 50, label: '50 à 80 m²', like: 'un trois-pièces' },
  { from: 80, label: '80 à 120 m²', like: 'un quatre-pièces ou une maison' },
  { from: 120, label: '120 m² et plus', like: 'une grande maison' },
];
export const KINDS = { tous: ['Tous les logements', 0], maison: ['Maisons', 1], appartement: ['Appartements', 2] };
/** Surface au prix médian du département : null s'il y a trop peu de ventes de ce type. « row » : ligne de data/stats.json. */
export function area(row, budget, kind) {
  const i = KINDS[kind][1];
  return row?.[i] > 0 && row[i + 3] >= 100 ? Math.round(budget / row[i]) : null;
}
export const sizeOf = (m) => SIZES.findLastIndex((s) => m >= s.from);

/** Communes de explorer/communes.json : [nom, code, rang du département, prix au m², ventes, évolution nette, habitants, longitude, latitude, population depuis 1968 en %]. */
export const NAME = 0,
  CODE = 1,
  DEP = 2,
  PRICE = 3,
  SALES = 4,
  CHANGE = 5,
  PEOPLE = 6,
  LON = 7,
  LAT = 8,
  GROWTH = 9;
export const ORDERS = {
  hausse: { label: 'Les prix montent le plus', by: CHANGE, down: true, keep: (c) => c[CHANGE] > 0 },
  baisse: { label: 'Les prix baissent le plus', by: CHANGE, down: false, keep: (c) => c[CHANGE] < 0 },
  cher: { label: 'Les plus chères au m²', by: PRICE, down: true, keep: () => true },
  abordable: { label: 'Les moins chères au m²', by: PRICE, down: false, keep: () => true },
  essor: { label: 'La population a le plus grandi depuis 1968', by: GROWTH, down: true, keep: (c) => c[GROWTH] > 0 && c[PEOPLE] >= 2000 },
  declin: { label: 'La population a le plus baissé depuis 1968', by: GROWTH, down: false, keep: (c) => c[GROWTH] < 0 && c[PEOPLE] >= 2000 },
};
export const PEOPLES = { 0: 'Toutes', 10000: 'Plus de 10 000 habitants', 50000: 'Plus de 50 000 habitants' };
export function ranking(rows, { tri, dep = null, min = 0 }) {
  const { by, down, keep } = ORDERS[tri];
  return rows
    .filter((c) => c[by] !== null && c[by] !== undefined && keep(c) && (dep === null || c[DEP] === dep) && (!min || c[PEOPLE] >= min))
    .sort((a, b) => (down ? b[by] - a[by] : a[by] - b[by]) || a[NAME].localeCompare(b[NAME], 'fr'));
}

/** Ce qui peut distinguer une commune. La pauvreté, le chômage, les logements sociaux ou la sécurité n'y sont pas : ce n'est pas un jeu. */
const NOTABLE = ['sec', 'anc', 'mais', 'constr', 'evol', 'p68', 'dens', 'tfb', 'fibre', 'med', 'temp', 'chaud', 'pluie', 'loyA', 'conso'];
/** Position d'une valeur : part des autres au-dessous et au-dessus ; les égalités ne comptent d'aucun côté. */
export function place(v, others) {
  const n = others.length;
  return { below: others.filter((x) => x < v).length / n, above: others.filter((x) => x > v).length / n };
}
export function ranked({ below, above }) {
  const high = below >= above,
    part = Math.max(below, above);
  if (part === 1) return high ? 'la valeur la plus élevée du département' : 'la valeur la plus basse du département';
  return `valeur ${high ? 'plus élevée' : 'plus basse'} que dans ${Math.min(99, Math.floor(part * 100))}\u00a0% des communes du département`;
}
/** Les traits les plus marqués d'une commune face à celles de son département : [libellé, valeur, position]. */
export function facts(ind, code, count = 3) {
  const dep = code.slice(0, code.startsWith('97') ? 3 : 2),
    peers = Object.keys(ind.com).filter((c) => c.startsWith(dep) && c !== code);
  return NOTABLE.filter((k) => ind.has(k))
    .flatMap((k) => {
      const v = ind.value(k, code),
        others = peers.map((c) => ind.value(k, c)).filter((x) => x !== null);
      if (v === null || others.length < 20) return [];
      const t = THEMES[k] || EXTRA[k],
        p = place(v, others);
      return [{ label: t.label, value: t.f(v), where: ranked(p), force: Math.max(p.below, p.above) }];
    })
    .sort((a, b) => b.force - a.force)
    .slice(0, count);
}
