// Page « Trouver ma commune » : des critères à cocher, la liste et la carte des communes qui les remplissent.
import { failed, json, link, list, nice, once, picker } from './communes.js';
import { CHECKS, PEOPLE, SEA, search, SORTS } from './criteres.js';
import { spot } from './image.js';
import { eur, eurm2, h, m2, n0, plural, s } from './ui.js';

const $ = (id) => document.getElementById(id);
const DEFAULTS = { budget: 200000, surface: 60, type: 'logement', autour: '', rayon: 50, mer: '', gens: '', tri: 'gens' };
const LIMITS = { budget: [10000, 1e7], surface: [9, 1000] };
const TYPE = { logement: 'Tous', maison: 'Maison', appartement: 'Appartement' };
const CHOICES = {
  type: Object.keys(TYPE),
  rayon: ['20', '50', '100', '200'],
  mer: Object.keys(SEA),
  gens: Object.keys(PEOPLE),
  tri: Object.keys(SORTS),
};
const state = { ...DEFAULTS, avec: [] },
  STEP = 20;
let shown = STEP;
const criteria = once(() => json('criteres.json')),
  france = once(() => json('../explorer/carte.json'));

/* L'adresse garde la recherche, pour la partager. */
function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  Object.assign(state, DEFAULTS);
  for (const [k, [min, max]] of Object.entries(LIMITS)) {
    const v = +p.get(k);
    if (p.get(k) && v >= min && v <= max) state[k] = v;
  }
  for (const [k, all] of Object.entries(CHOICES)) if (all.includes(p.get(k))) state[k] = k === 'rayon' ? +p.get(k) : p.get(k);
  if (/^[\dAB]{5}$/.test(p.get('autour') ?? '')) state.autour = p.get('autour');
  state.avec = (p.get('avec') ?? '').split(',').filter((k) => Object.hasOwn(CHECKS, k));
}
function writeHash() {
  const p = new URLSearchParams(Object.keys(DEFAULTS).flatMap((k) => (state[k] === DEFAULTS[k] ? [] : [[k, state[k]]])));
  if (state.avec.length) p.set('avec', state.avec.join(','));
  history.replaceState(null, '', p.size ? `#${p.toString().replaceAll('%2C', ',')}` : location.pathname);
}

const select = (key, label, options) =>
  h(
    'label',
    {},
    label,
    h(
      'select',
      {
        id: `t-${key}`,
        onchange: (e) => {
          state[key] = key === 'rayon' ? +e.target.value : e.target.value;
          changed();
        },
      },
      options.map(([v, t]) => h('option', { value: v, selected: v === String(state[key]) }, t)),
    ),
  );
const number = (key, label, step) =>
  h(
    'label',
    {},
    label,
    h('input', {
      type: 'number',
      id: `t-${key}`,
      inputmode: 'numeric',
      min: LIMITS[key][0],
      max: LIMITS[key][1],
      step,
      value: state[key],
      oninput: (e) => {
        const v = e.target.valueAsNumber,
          ok = v >= LIMITS[key][0] && v <= LIMITS[key][1];
        e.target.setAttribute('aria-invalid', String(!ok));
        if (ok) {
          state[key] = v;
          changed();
        }
      },
    }),
  );
function form() {
  $('criteres').replaceChildren(
    number('budget', 'Budget, hors frais (€)', 5000),
    number('surface', 'Surface minimale (m²)', 5),
    select('type', 'Type de bien', Object.entries(TYPE)),
    select(
      'mer',
      'La mer',
      Object.entries(SEA)
        .map(([v, [t]]) => [v, t])
        .sort((a, b) => (a[0] === '' ? -1 : b[0] === '' ? 1 : a[0] - b[0])),
    ),
    select(
      'gens',
      'Taille de la commune',
      Object.entries(PEOPLE).map(([v, [t]]) => [v, t]),
    ),
    ...picker('t-autour', 'Autour d’une commune (facultatif)', '', (c, input) => {
      state.autour = c[1];
      state.tri = 'proche';
      $('t-tri').value = 'proche';
      input.value = nice(c);
      changed();
    }),
    select(
      'rayon',
      'Distance à cette commune',
      CHOICES.rayon.map((v) => [v, `${v} km`]),
    ),
    select(
      'tri',
      'Trier par',
      Object.entries(SORTS).map(([v, [t]]) => [v, t]),
    ),
  );
  $('t-autour').addEventListener('input', (e) => {
    if (e.target.value || !state.autour) return;
    state.autour = ''; // champ vidé : toute la France
    if (state.tri === 'proche') $('t-tri').value = state.tri = DEFAULTS.tri;
    changed();
  });
  $('cases').replaceChildren(
    h('legend', {}, 'Je veux aussi'),
    ...Object.entries(CHECKS).map(([k, [, label]]) =>
      h(
        'label',
        { class: 'check' },
        h('input', {
          type: 'checkbox',
          value: k,
          checked: state.avec.includes(k),
          onchange: (e) => {
            state.avec = Object.keys(CHECKS).filter((x) => (x === k ? e.target.checked : state.avec.includes(x)));
            changed();
          },
        }),
        label,
      ),
    ),
  );
}
/** Les communes trouvées, en points sur la France. Un seul tracé : des milliers de points n'alourdissent rien. */
function map(shape, found) {
  const dots = found.filter(({ c }) => c[3] !== null && !c[1].startsWith('97')).map(({ c }) => spot(shape, c[3], c[4]));
  const svg = s('svg', { viewBox: `0 0 ${shape.w} ${shape.h}`, class: 'found-map', role: 'img', 'aria-label': 'Où sont ces communes' });
  svg.append(
    s('path', { class: 'land', d: Object.values(shape.deps).map(([, d]) => d).join('') }), // prettier-ignore
    s('path', {
      class: dots.length > 3000 ? 'dots many' : 'dots',
      d: dots.map(({ x, y }) => `M${Math.round(x)} ${Math.round(y)}h0`).join(''),
    }),
  );
  return svg;
}
/** La distance n'a de sens qu'autour d'une commune. */
const showDistance = () => ($('t-rayon').closest('label').hidden = !state.autour);
let turn = 0;
async function show() {
  const run = ++turn,
    box = $('trouvees');
  let d, data, shape;
  try {
    [d, data, shape] = await Promise.all([list(), criteria(), france()]);
  } catch {
    if (run === turn) {
      $('combien').replaceChildren();
      box.replaceChildren(failed(show));
    }
    return;
  }
  if (run !== turn) return;
  const from = d.by.get(state.autour) ?? null;
  if (from && document.activeElement !== $('t-autour')) $('t-autour').value = nice(from);
  const { found, without } = search(d.communes, data, state, from),
    order = SORTS[state.tri === 'proche' && !from ? 'gens' : state.tri][1];
  found.sort(order);
  $('combien').replaceChildren(
    ...(found.length
      ? [h('b', {}, plural(found.length, 'commune')), found.length > 1 ? ' vous conviennent.' : ' vous convient.']
      : [h('b', {}, 'Aucune commune ne remplit tous ces critères.')]),
  );
  // Sans autre critère que le budget, la phrase n'apprendrait rien.
  const hint =
    without.length && (without.length > 1 || !found.length)
      ? h(
          'p',
          { class: 'note' },
          `Le critère qui écarte le plus : ${without[0][1]}. Sans lui, ${plural(found.length + without[0][2], 'commune conviendrait', 'communes conviendraient')}.`,
        )
      : '';
  if (!found.length) return box.replaceChildren(hint || h('p', {}, 'Retirez-en au moins deux, ou augmentez le budget.'));
  const first = found.slice(0, shown);
  box.replaceChildren(
    hint,
    map(shape, found),
    h(
      'div',
      { class: 'scroll' },
      h(
        'table',
        { class: 'reach' },
        h(
          'thead',
          {},
          h(
            'tr',
            {},
            ['Commune', 'Prix médian', 'Surface'].map((t) => h('th', { scope: 'col' }, t)),
          ),
        ),
        h(
          'tbody',
          {},
          first.map((r) =>
            h(
              'tr',
              {},
              h(
                'th',
                { scope: 'row' },
                link(d, r.c),
                h('small', {}, [d.deps[r.c[2]], from && r.d >= 1 ? `${n0(r.d)} km` : ''].filter(Boolean).join(', ')),
              ),
              h('td', {}, eurm2(r.ppm2), r.recent ? '' : ' *'),
              h('td', {}, m2(Math.floor(r.surface))),
            ),
          ),
        ),
      ),
    ),
    h(
      'p',
      { class: 'actions' },
      found.length > shown &&
        h(
          'button',
          {
            type: 'button',
            class: 'btn',
            onclick: () => {
              shown += 40;
              show();
            },
          },
          'Voir plus de communes',
        ),
      found.length > 1 &&
        h(
          'a',
          {
            class: 'btn',
            href: `../acheter/#prix=${state.budget}&c=${found
              .slice(0, 3)
              .map(({ c }) => c[1])
              .join(',')}`,
          },
          `Comparer les ${found.length > 2 ? 'trois' : 'deux'} premières`,
        ),
    ),
    h(
      'p',
      { class: 'note' },
      `Surface : ce que ${eur(state.budget)} permettent au prix médian. Une commune dont la valeur n’est pas publiée est écartée du critère.${first.some((r) => !r.recent) ? ` * Prix ${d.span}, faute d’assez de ventes sur un an.` : ''}`,
    ),
  );
}
let timer;
function changed() {
  shown = STEP;
  showDistance();
  clearTimeout(timer);
  timer = setTimeout(() => {
    writeHash();
    show();
  }, 200);
}
function draw() {
  readHash();
  form();
  showDistance();
  show();
}
addEventListener('hashchange', draw);
draw();
