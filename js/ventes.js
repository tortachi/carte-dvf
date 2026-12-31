// Vues « Marché » et « Ventes » : ce que montre le cadre de la carte ou la zone dessinée.
import { boxOf, evolution, inPolygon, KIND_LABEL, KINDS, matches, median, niceRound, toCsv, usable } from './core.js';
import { $, day, eur, eurm2, h, m2, n0, pct, plural, priceScale, trendCharts } from './ui.js';
import { map, NUM_KEYS, state } from './etat.js';
import { uncovered } from './couverture.js';
import { all, filtered, frame, loadVisible, scale, stats, unreadable, waiting, YEARS } from './donnees.js';
import { closer } from './marche-vue.js';
import { hidden, highlight, selectParcel } from './carte.js';
import { changed } from './commandes.js';
import { openSheet, render } from './panneau.js';

/** Ventes dans la zone dessinée, sinon dans le cadre de la carte. */
export function inScope(list) {
  if (state.zone) return list.filter((s) => s.lon !== null && inPolygon(s.lon, s.lat, state.zone));
  const [w, s, e, n] = frame();
  return list.filter((x) => x.lon !== null && x.lon >= w && x.lon <= e && x.lat >= s && x.lat <= n);
}
const period = () => {
  if (!stats) return '';
  const a = state.f.from || YEARS[0],
    b = state.f.to || YEARS.at(-1);
  return !a ? '' : a === b ? ` de ${a}` : ` de ${Math.min(a, b)} à\u00a0${Math.max(a, b)}`;
};
const placeName = () => (state.zone ? 'Zone dessinée' : state.place?.name || 'Secteur affiché');
const where = () => (state.zone ? 'dans la zone dessinée' : 'dans le cadre de la carte');
/** La carte s'est éloignée de la zone dessinée : les chiffres restent ceux de la zone, on propose d'y revenir. */
function backToZone() {
  if (!state.zone) return null;
  const [w, s, e, n] = frame(),
    z = boxOf(state.zone);
  if (z[0] < e && z[2] > w && z[1] < n && z[3] > s) return null;
  return h(
    'p',
    {},
    h(
      'button',
      {
        class: 'btn',
        onclick: () => {
          openSheet(false);
          map.fitBounds(
            [
              [z[0], z[1]],
              [z[2], z[3]],
            ],
            { padding: 40, maxZoom: 17, maxDuration: 1500 },
          );
        },
      },
      'Revenir à la zone',
    ),
  );
}
export function marketView() {
  const base = inScope(state.base || []),
    list = inScope(filtered),
    ok = list.filter(usable);
  const kind = KINDS[state.f.type];
  if (!list.length && !base.length && state.place?.unsold)
    return h(
      'div',
      {},
      h('h2', {}, state.place.name),
      h('p', {}, uncovered('ventes', state.place.code)),
      h('p', { class: 'sub' }, 'L’onglet Commune montre le reste : loyers, impôts, services, vie sur place.'),
      backToZone(),
    );
  if (!list.length && !base.length && !waiting() && unreadable())
    return h(
      'div',
      {},
      h('h2', {}, 'Ventes non chargées'),
      h(
        'p',
        { class: 'sub' },
        'Le fichier des ventes n’a pas pu être lu : on ne sait pas s’il y en a ici. Vérifiez votre connexion, puis réessayez.',
      ),
      backToZone(),
      h('p', {}, h('button', { class: 'btn', onclick: () => loadVisible() }, 'Réessayer')),
    );
  if (!list.length && !base.length)
    return h(
      'div',
      {},
      h('h2', {}, waiting() ? 'Les ventes arrivent' : state.zone ? 'Aucune vente dans cette zone' : 'Aucune vente ici'),
      !waiting() &&
        h(
          'p',
          { class: 'sub' },
          `${state.zone ? 'Dessinez une zone plus grande' : 'Déplacez la carte'}, élargissez les filtres ou choisissez un autre type de bien.`,
        ),
      backToZone(),
      !waiting() &&
        NUM_KEYS.some((k) => state.f[k] != null) &&
        h('p', {}, h('button', { class: 'btn', onclick: () => $('freset').onclick() }, 'Effacer les filtres')),
    );
  const out = [h('h2', {}, placeName()), h('p', { class: 'sub' }, `${kind.label} ${where()}`), backToZone()];
  if (ok.length) {
    const med = median(ok.map((s) => s.ppm2)),
      evo = !['from', 'to', 'priceMin', 'priceMax', 'ppmMin', 'ppmMax'].some((k) => state.f[k] != null) && evolution(ok); // un filtre de prix fausserait l'évolution
    out.push(
      h('p', { class: 'hero' }, n0(med), h('small', {}, ' €/m²')),
      h(
        'p',
        { class: 'sub' },
        `Prix médian de ${plural(ok.length, 'vente')}${period()}`,
        evo?.net ? `, ${pct(evo.change)} en deux ans.` : '.',
      ),
      h(
        'dl',
        { class: 'facts' },
        ...[
          ['Prix médian', eur(niceRound(median(ok.map((s) => s.price))))],
          [state.f.type === 'terrain' ? 'Surface' : 'Surface médiane', m2(median(ok.map((s) => s.area)))],
          ['Moitié des ventes entre', `${n0(quant(ok, 0.25))} à ${n0(quant(ok, 0.75))} €/m²`],
        ].map(([a, b]) => h('div', {}, h('dt', {}, a), h('dd', {}, b))),
      ),
    );
    if (state.f.type === 'terrain')
      out.push(
        h('p', { class: 'note' }, 'Terrains de toute nature, à bâtir comme agricoles : le prix au m² varie énormément de l’un à l’autre.'),
      );
  } else out.push(h('p', { class: 'sub' }, `${plural(list.length, 'vente')}, sans prix au m² exploitable.`));
  const vals = base.filter(usable).map((s) => s.ppm2);
  const hist =
    vals.length >= 10 &&
    priceScale(vals, scale, [state.f.ppmMin, state.f.ppmMax], ([lo, hi]) => {
      state.f.ppmMin = lo;
      state.f.ppmMax = hi;
      changed();
    });
  if (hist) out.push(h('h3', {}, 'Échelle des prix au m²'), hist);
  const t = ok.length >= 20 && trendCharts(ok);
  if (t) out.push(t);
  if (KINDS[state.f.type].area === 'habitable' && ok.length >= 20) {
    const rows = [1, 2, 3, 4, 5]
      .map((r) => [r, ok.filter((s) => (r === 5 ? s.rooms >= 5 : s.rooms === r))])
      .filter(([, l]) => l.length >= 5);
    if (rows.length)
      out.push(
        h('h3', {}, 'Selon le nombre de pièces'),
        h(
          'table',
          {},
          h(
            'thead',
            {},
            h(
              'tr',
              {},
              ['Pièces', 'Prix médian', '€/m²', 'Ventes'].map((x) => h('th', {}, x)),
            ),
          ),
          h(
            'tbody',
            {},
            rows.map(([r, l]) =>
              h(
                'tr',
                {},
                h('td', {}, r === 5 ? '5 et plus' : r),
                h('td', {}, eur(niceRound(median(l.map((s) => s.price))))),
                h('td', {}, n0(median(l.map((s) => s.ppm2)))),
                h('td', {}, n0(l.length)),
              ),
            ),
          ),
        ),
      );
  }
  const f = state.f,
    near = inScope(all).filter((s) => matches(s, { type: f.type === 'terrain' ? 'terrain' : 'autre', from: f.from, to: f.to }));
  if (ok.length) out.push(closer({ ok, near, type: f.type, whole: !NUM_KEYS.some((k) => f[k] != null) }));
  out.push(
    h(
      'p',
      { class: 'note' },
      'Les médianes écartent les ventes groupées, les échanges, les adjudications et les prix manifestement atypiques. Ces ventes restent sur la carte, en gris.',
    ),
  );
  return h('div', {}, out);
}
const quant = (list, q) => {
  const v = list.map((s) => s.ppm2).sort((a, b) => a - b);
  return v[Math.round((v.length - 1) * q)];
};
export const SORTS = {
  date: ['Plus récentes', (a, b) => (a.date === b.date ? 0 : a.date < b.date ? 1 : -1)],
  cher: ['Prix décroissant', (a, b) => b.price - a.price],
  bas: ['Prix croissant', (a, b) => a.price - b.price],
  m2: ['€/m² décroissant', (a, b) => (b.ppm2 ?? -1) - (a.ppm2 ?? -1)],
  m2bas: ['€/m² croissant', (a, b) => (a.ppm2 ?? 1e12) - (b.ppm2 ?? 1e12)],
};
export function salesView() {
  const list = inScope(filtered).sort(SORTS[state.sort][1]);
  if (!list.length && state.place?.unsold) return marketView();
  return h(
    'div',
    {},
    h('h2', {}, placeName()),
    h('p', { class: 'sub' }, !list.length && waiting() ? 'Les ventes arrivent' : `${plural(list.length, 'vente')} ${where()}`),
    backToZone(),
    h(
      'div',
      { class: 'bar-row' },
      h(
        'select',
        {
          'aria-label': 'Trier les ventes',
          value: null,
          onchange: (e) => {
            state.sort = e.target.value;
            render();
          },
        },
        Object.entries(SORTS).map(([k, [l]]) => h('option', { value: k, selected: k === state.sort }, l)),
      ),
      list.length > 0 && h('button', { class: 'btn', onclick: () => download(list) }, 'Télécharger la liste'),
    ),
    h(
      'ul',
      { class: 'sales' },
      list.slice(0, state.shown).map((s) => h('li', {}, saleRow(s))),
    ),
    list.length > state.shown &&
      h(
        'p',
        {},
        h(
          'button',
          {
            class: 'btn',
            onclick: () => {
              state.shown += 100;
              render();
            },
          },
          'Afficher plus de ventes',
        ),
      ),
  );
}
export const describe = (s) =>
  [KIND_LABEL[s.kind], s.area ? m2(s.area) : '', s.rooms ? plural(s.rooms, 'pièce') : ''].filter(Boolean).join(', ');
export function saleRow(s, extra) {
  return h(
    'button',
    {
      onpointerenter: () => highlight(s.parcel),
      onpointerleave: () => highlight(null),
      onfocus: () => highlight(s.parcel),
      onblur: () => highlight(null),
      'data-parcel': s.parcel,
      onclick: () => {
        const from = { center: map.getCenter(), zoom: map.getZoom() },
          at = s.lon !== null ? [s.lon, s.lat] : null;
        selectParcel(s.parcel, null, at);
        if (at) {
          state.origin = from;
          map.easeTo({ center: at, zoom: Math.max(from.zoom, 17), offset: [0, -hidden() / 2] });
        }
      },
    },
    h('b', {}, s.addr || 'Adresse non précisée'),
    h('b', {}, eur(s.price)),
    h('span', {}, describe(s)),
    h('span', {}, s.ppm2 ? eurm2(s.ppm2) : ''),
    h('span', {}, extra || day(s.date)),
    h('span', {}, s.city),
  );
}
function download(list) {
  const url = URL.createObjectURL(new Blob([toCsv(list)], { type: 'text/csv;charset=utf-8' }));
  h('a', { href: url, download: 'ventes-dvf.csv' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
