// Page d'un département : son prix, sa place en France, l'évolution, les extrêmes, puis la liste de ses communes.
import { eurm2, n0, pct, plural } from '../js/ui.js';
import { PAGE_MIN } from '../js/pages.js';
import { cell, esc, table } from './html.mjs';
import { byYear, placing } from './situer.mjs';

const SOLID = 50, // ventes : en dessous, un prix extrême tient souvent à quelques biens
  SHOWN = 5;
/** Les communes les plus chères et les plus abordables ; rien si le département en compte trop peu. */
export function extremes(own) {
  const list = own.filter((c) => c.n >= SOLID).sort((a, b) => b.all - a.all);
  return list.length < 2 * SHOWN ? null : [list.slice(0, SHOWN), list.slice(-SHOWN).reverse()];
}
/** « own » : communes qui ont leur page, { name, file, all, n, lon, lat }. */
export function departmentBody({ code, name, all, n, recent, nRecent, last, evo, years, prices, own, span, since, min = 10 }) {
  const paris = code === '75',
    many = paris ? 'arrondissements' : 'communes',
    link = (c) => `<a href="${c.file}">${esc(c.name)}</a>`,
    row = (c) => `<li>${link(c)}<span>${eurm2(c.all)}</span></li>`;
  const placed = own.filter((c) => c.lon !== null),
    mean = (f) => placed.reduce((t, c) => t + f(c), 0) / placed.length,
    map = placed.length ? `../../#c=${mean((c) => c.lat).toFixed(4)},${mean((c) => c.lon).toFixed(4)},${paris ? 11 : 8.5}` : '../../';
  const lead =
    recent !== null
      ? `Prix médian des logements vendus sur un an, jusqu’en ${since(last)}, d’après ${plural(nRecent, 'vente')}.${evo?.net ? ` ${pct(evo.change)} en deux ans.` : ''} Sur toute la période, ${span}\u00a0: ${eurm2(all)}, d’après ${plural(n, 'vente')}.`
      : `Prix médian des logements vendus ${span}, d’après ${plural(n, 'vente')}.`;
  const place = placing(all, prices),
    ends = extremes(own);
  return `<h1>${esc(name)} <span>prix au m²</span></h1>
<p class="hero">${cell(recent ?? all, n0)}<small> €/m²</small></p>
<p>${lead}</p>${
    place &&
    `
<p class="place">${place} <small>D’après les ventes ${span}, parmi les ${prices.length} départements dont les ventes sont publiées.</small></p>`
  }
<p class="actions"><a class="btn main" href="${map}">Voir sur la carte</a><a class="btn" href="#communes">Trouver ${paris ? 'un arrondissement' : 'une commune'}</a><a class="btn" href="../../comparer/#ou=${code}">Comparer ses ${many}</a></p>
<h2>Évolution des prix</h2>${byYear(years, min)}
${
  ends
    ? `<h2>Du plus cher au plus abordable</h2><div class="duo">${[
        [paris ? 'Les plus chers' : 'Les plus chères', ends[0]],
        ['Les plus abordables', ends[1]],
      ]
        .map(([title, list]) => `<div><h3 class="minor">${title}</h3><ul class="near">${list.map(row).join('')}</ul></div>`)
        .join('')}</div><p class="note">Prix médian au m² des logements vendus ${span}, dans les ${many} d’au moins ${SOLID} ventes.</p>`
    : ''
}
<h2 id="communes">${paris ? 'Tous les arrondissements' : 'Toutes les communes'}</h2><div class="tools"></div>${table(
    [paris ? 'Arrondissement' : 'Commune', 'Prix médian', 'Ventes'],
    own.map((c) => [link(c), eurm2(c.all), n0(c.n)]),
    'list',
  )}<p class="note">Seules figurent les communes d’au moins ${PAGE_MIN} ventes. Les autres sont sur la <a href="../../">carte</a>.</p>`;
}
