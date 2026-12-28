// Pages des communes et des départements : la courbe des prix, et la phrase qui situe le lieu parmi les autres.
import { eurm2, n0 } from '../js/ui.js';
import { cell, table } from './html.mjs';

/**
 * Prix médian de chaque année. La ligne s'étire avec la page, les chiffres gardent leur taille : ils sont écrits en HTML.
 * Une année qui a trop peu de ventes n'a pas de prix, et la ligne s'interrompt.
 */
export function trend(years) {
  const known = years.filter((y) => y.med !== null);
  if (known.length < 3) return '';
  const values = known.map((y) => y.med),
    middle = (Math.min(...values) + Math.max(...values)) / 2,
    // Au moins 12 % du prix de part et d'autre : un écart minime ne doit pas ressembler à une chute.
    half = Math.max((Math.max(...values) - Math.min(...values)) / 2, middle * 0.12),
    x = (i) => +(((i + 0.5) / years.length) * 100).toFixed(1),
    y = (v) => +(48 - ((v - middle) / half) * 22).toFixed(1),
    // Un creux porte son chiffre en dessous : au-dessus, la ligne passerait dessus.
    low = (i) => {
      const around = [years[i - 1]?.med, years[i + 1]?.med].filter((v) => v != null);
      return around.length > 0 && years[i].med < around.reduce((s, v) => s + v, 0) / around.length;
    };
  const path = years.map(({ med }, i) => (med === null ? '' : `${i && years[i - 1].med !== null ? 'L' : 'M'}${x(i)} ${y(med)}`)).join('');
  const [first, last] = [known[0], known.at(-1)];
  return `<div class="trend" role="img" aria-label="Prix médian au m² : ${eurm2(first.med)} en ${first.y}, ${eurm2(last.med)} en ${last.y}."><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="${path}"/></svg>${years
    .map((p, i) => (p.med === null ? '' : `<b${low(i) ? ' class="low"' : ''} style="left:${x(i)}%;top:${y(p.med)}%">${n0(p.med)}</b>`))
    .join('')}${years.map((p, i) => `<span style="left:${x(i)}%">${p.y}</span>`).join('')}</div>`;
}

/** La courbe, et le tableau replié dessous ; le tableau seul quand il manque des années. */
export function byYear(years, min) {
  const curve = trend(years),
    rows = table(
      ['Année', 'Prix médian au m²', 'Ventes'],
      years.map((y) => [y.y, cell(y.med, eurm2), y.n < min ? `moins de ${min}` : n0(y.n)]),
    );
  return curve ? `${curve}<details><summary>Prix et ventes de chaque année</summary>${rows}</details>` : rows;
}

const OTHERS = 10; // en dessous, « sur 10 » n'aurait pas de sens
/** « Plus chère que 8 communes sur 10 du département. » : « prices » sont les prix de toutes ses communes, celle-ci comprise. */
export function standing(price, prices, { paris = false, district = false } = {}) {
  const others = prices.length - 1;
  if (others < OTHERS) return '';
  const below = prices.filter((p) => p < price).length,
    above = prices.filter((p) => p > price).length,
    tenths = (n) => Math.min(9, Math.floor((n / others) * 10));
  const dear = district ? 'cher' : 'chère',
    many = paris ? 'arrondissements' : 'communes',
    where = paris ? 'de Paris' : 'du département',
    whole = district && !paris; // un arrondissement de Lyon ou de Marseille se compare à des communes entières
  if (below === others && !whole) return `${district ? 'L’arrondissement le' : 'La commune la'} plus ${dear} ${where}.`;
  if (above === others && !whole) return `${district ? 'L’arrondissement le' : 'La commune la'} moins ${dear} ${where}.`;
  if (tenths(below) >= 6) return `Plus ${dear} que ${tenths(below)} ${many} sur 10 ${paris ? 'à Paris' : 'dans le département'}.`;
  if (tenths(above) >= 6) return `Moins ${dear} que ${tenths(above)} ${many} sur 10 ${paris ? 'à Paris' : 'dans le département'}.`;
  return `Dans la moyenne des ${many} ${where}.`;
}
/** « Le 8e département le plus cher de France. » : « prices » sont les prix de tous les départements, celui-ci compris. */
export function placing(price, prices) {
  if (prices.length <= OTHERS) return '';
  const above = prices.filter((p) => p > price).length + 1,
    below = prices.filter((p) => p < price).length + 1,
    rank = (n) => (n === 1 ? 'Le département' : `Le ${n}e département`);
  return above <= below ? `${rank(above)} le plus cher de France.` : `${rank(below)} le moins cher de France.`;
}
