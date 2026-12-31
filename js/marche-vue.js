// Sous les prix du marché : ce que js/marche.js en tire, une rubrique repliée par question.
import { median, niceRound } from './core.js';
import { plots, resales, streets } from './marche.js';
import { eur, eurm2, h, m2, n0, pct, plural } from './ui.js';

const table = (heads, rows) =>
  h(
    'table',
    {},
    h('thead', {}, h('tr', {}, heads.map((t) => h('th', { scope: 'col' }, t)))), // prettier-ignore
    h('tbody', {}, rows.map((r) => h('tr', {}, r.map((v) => h('td', {}, v))))), // prettier-ignore
  );
const fold = (title, small, ...kids) => h('details', {}, h('summary', {}, title, h('small', {}, small)), ...kids);
const note = (t) => h('p', { class: 'note' }, t);

/** « ok » : ventes au prix exploitable, déjà filtrées. */
export function closer({ ok, type }) {
  const out = [],
    again = resales(ok),
    roads = type === 'terrain' ? [] : streets(ok);
  if (again.length >= 5)
    out.push(
      fold(
        'Les mêmes maisons, revendues',
        `${pct(median(again.map((r) => r.yearly)))} par an`,
        table(
          ['Adresse', 'Achat', 'Revente', 'Par an'],
          [...again]
            .sort((a, b) => (a.to.date < b.to.date ? 1 : -1))
            .slice(0, 10)
            .map((r) => [
              r.to.addr || 'Non précisée',
              `${eur(r.from.price)} en ${r.from.date.slice(0, 4)}`,
              `${eur(r.to.price)} en ${r.to.date.slice(0, 4)}`,
              pct(r.yearly),
            ]),
        ),
        note(
          `Médiane de ${plural(again.length, 'revente')} après au moins un an, à surface égale. Des travaux ont pu être faits entre les deux, et les frais d’achat ne sont pas comptés.`,
        ),
      ),
    );
  if (roads.length >= 2) {
    const shown = roads.length > 20 ? [...roads.slice(0, 10), ...roads.slice(-10)] : roads,
      towns = new Set(roads.map((r) => r.city)).size > 1;
    out.push(
      fold(
        'Rue par rue',
        plural(roads.length, 'rue'),
        table(
          ['Rue', 'Prix médian', 'Ventes'],
          shown.map((r) => [towns ? `${r.name}, ${r.city}` : r.name, eurm2(niceRound(r.med)), n0(r.n)]),
        ),
        note(
          `${roads.length > 20 ? 'Les dix plus chères et les dix moins chères. ' : ''}Rues d’au moins cinq ventes. Avec si peu de ventes, un écart peut venir des biens plus que de la rue.`,
        ),
      ),
    );
  }
  const lots = type === 'terrain' ? plots(ok) : [];
  if (lots.length >= 5)
    out.push(
      fold(
        'Terrains à bâtir seulement',
        eurm2(median(lots.map((s) => s.ppm2))),
        h(
          'p',
          {},
          `Prix médian ${eur(niceRound(median(lots.map((s) => s.price))))} pour ${m2(median(lots.map((s) => s.area)))}, d’après ${plural(lots.length, 'vente')}.`,
        ),
        note('Ventes déclarées « terrain à bâtir » dans l’acte. Certains terrains constructibles sont vendus sans cette mention.'),
      ),
    );
  return out.length ? h('div', { class: 'folds' }, h('h3', {}, 'Pour aller plus loin'), out) : null;
}
