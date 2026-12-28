// Accueil : prix par département et biens enregistrés.
import { KINDS } from './core.js';
import { $, h, n0 } from './ui.js';
import { THEMES } from './indicators.js';
import { locate, map, natMetric, state, store, writeHash } from './etat.js';
import { deps, indic, stats, themed } from './donnees.js';
import { areaClass, areaValue, drawTarget, family, paintNational, selectParcel } from './carte.js';
import { openSheet, render } from './panneau.js';
import { toggleSaved } from './parcelle.js';

function setThemeKey(k) {
  state.theme = k;
  paintNational();
  render();
  writeHash();
}
export function nationalView() {
  const m = natMetric(),
    label = KINDS[['logement', 'maison', 'appartement'][m]].label.toLowerCase(),
    th = themed() && THEMES[state.theme];
  const out = [
    h('h2', {}, 'Combien se vendent vraiment les biens, rue par rue'),
    h(
      'p',
      { class: 'sub' },
      'Cherchez une adresse, ou zoomez jusqu’aux parcelles pour lire chaque vente publiée par l’administration fiscale.',
    ),
    h(
      'p',
      { class: 'actions' },
      h(
        'button',
        {
          class: 'btn main',
          onclick: () => {
            openSheet(false);
            locate.trigger();
          },
        },
        'Voir autour de moi',
      ),
      h(
        'button',
        {
          class: 'btn',
          onclick: () => {
            state.tab = 'estimer';
            drawTarget();
            render(true);
            openSheet(true);
          },
        },
        'Estimer un bien ou vérifier un prix',
      ),
      h('a', { class: 'btn', href: 'acheter/' }, 'Préparer un achat'),
    ),
    savedView(),
  ];
  if (stats) {
    out.push(
      h(
        'label',
        { class: 'theme' },
        'Colorer la carte selon',
        h(
          'select',
          {
            id: 'theme-select',
            onchange: (e) => {
              setThemeKey(e.target.value);
              $('theme-select')?.focus();
            },
          },
          Object.entries(THEMES)
            .filter(([k]) => k === 'prix' || k === 'tend' || !indic || indic.has(k))
            .map(([k, x]) => h('option', { value: k, selected: k === state.theme }, x.label)),
        ),
      ),
    );
    if (th) out.push(h('p', { class: 'note' }, `${th.note} Source : ${th.src}.`));
    else if (!['logement', 'maison', 'appartement'].includes(state.f.type))
      out.push(
        h(
          'p',
          { class: 'flag' },
          `À cette échelle, la carte montre les logements. Zoomez pour voir : ${KINDS[state.f.type].label.toLowerCase()}.`,
        ),
      );
    const rows = Object.keys(family() === 'b' ? indic.departments(state.theme) : stats.dep)
      .map((c) => [c, areaValue('dep', c)])
      .filter(([c, v]) => v !== null && deps?.[c])
      .sort((a, b) => b[1] - a[1]);
    out.push(
      h('h3', {}, th ? `${th.label} par département` : `Prix médian des ${label} par département`),
      h(
        'table',
        {},
        h(
          'thead',
          {},
          h(
            'tr',
            {},
            ['Département', family() === 'e' ? 'Variation' : th ? 'Moyenne' : '€/m²', ...(th ? [] : ['Ventes'])].map((x) => h('th', {}, x)),
          ),
        ),
        h(
          'tbody',
          {},
          rows.map(([c, v]) =>
            h(
              'tr',
              {},
              h(
                'td',
                {},
                h('i', { class: 'swatch', style: `background:var(--${family()}${areaClass('dep', c, v)})` }),
                h('button', { onclick: () => goDep(c) }, deps[c].name),
              ),
              h('td', {}, th ? th.f(v) : n0(v)),
              th ? null : h('td', {}, n0(stats.dep[c][m + 3])),
            ),
          ),
        ),
      ),
      family() === 'e'
        ? null
        : h(
            'p',
            { class: 'note' },
            th ? 'Moyenne des communes, pondérée par leur population.' : `Ventes de ${stats.years[0]} à ${stats.years.at(-1)}.`,
          ),
    );
  }
  out.push(
    h('h3', {}, 'Outre-mer'),
    h(
      'p',
      { class: 'links' },
      ['971', '972', '973', '974'].map((c) =>
        h(
          'button',
          { class: 'link', onclick: () => goDep(c) },
          { 971: 'Guadeloupe', 972: 'Martinique', 973: 'Guyane', 974: 'La Réunion' }[c],
        ),
      ),
    ),
  );
  return out;
}
function savedView() {
  const list = store.get('saved');
  return list.length
    ? h(
        'div',
        {},
        h('h3', {}, 'Vos biens enregistrés'),
        h(
          'ul',
          { class: 'saved' },
          list.map((x) =>
            h(
              'li',
              {},
              h(
                'button',
                {
                  class: 'link',
                  onclick: () => {
                    map.jumpTo({ center: x.at, zoom: 17.5 });
                    selectParcel(x.id, null, x.at);
                  },
                },
                x.label,
              ),
              h('button', { class: 'link quiet', 'aria-label': `Retirer ${x.label}`, onclick: () => toggleSaved(x.id) }, 'Retirer'),
            ),
          ),
        ),
        list.length > 1 && h('p', {}, h('a', { href: 'comparer/#biens' }, 'Comparer ces biens')),
        h('p', { class: 'note' }, 'Gardés sur cet appareil seulement.'),
      )
    : null;
}
function goDep(c) {
  const d = deps?.[c];
  if (d) {
    state.tab = 'marche';
    map.fitBounds(d.box, { padding: 30, minZoom: 8 });
    openSheet(false);
  }
}
