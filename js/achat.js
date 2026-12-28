// Page « Préparer un achat » : prêt, communes à portée, comparaison.
import { h, n0, eur, eurm2, m2, plural } from './ui.js';
import { depOf, slug, pagePath } from './pages.js';
import { Indicators } from './indicators.js';
import { FEES, loan, maxPrice, reachable, TYPES } from './pret.js';

const $ = (id) => document.getElementById(id);
const DEFAULTS = {
  prix: 200000,
  apport: 20000,
  duree: 20,
  taux: 3.5,
  assurance: 0.3,
  bien: 'ancien',
  type: 'logement',
  surface: 60,
  autour: '',
  rayon: 30,
  tri: 'proche',
};
const CHOICES = {
  duree: [10, 15, 20, 25, 27],
  bien: ['ancien', 'neuf'],
  type: Object.keys(TYPES),
  rayon: [10, 30, 60, 100, 2000],
  tri: ['proche', 'surface', 'ventes'],
};
const LIMITS = { prix: [1000, 1e8], apport: [0, 1e8], taux: [0, 20], assurance: [0, 5], surface: [1, 1000] };
const state = { ...DEFAULTS },
  LAST = 3;
let compared = [],
  shown = 20;

/* L'adresse garde le projet, pour le partager. Les revenus n'y figurent jamais. */
function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  Object.assign(state, DEFAULTS);
  for (const k of Object.keys(DEFAULTS)) {
    const v = p.get(k);
    if (!v) continue;
    if (LIMITS[k]) {
      if (+v >= LIMITS[k][0] && +v <= LIMITS[k][1]) state[k] = +v;
    } else if (CHOICES[k]) {
      const c = CHOICES[k].find((x) => String(x) === v);
      if (c !== undefined) state[k] = c;
    } else if (/^[\dAB]{5}$/.test(v)) state[k] = v;
  }
  compared = [...new Set((p.get('c') || '').split(',').filter((c) => /^[\dAB]{5}$/.test(c)))].slice(0, LAST);
}
function writeHash() {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(state)) if (v !== DEFAULTS[k]) p.set(k, v);
  if (compared.length) p.set('c', compared.join(','));
  history.replaceState(null, '', p.size ? `#${p.toString().replaceAll('%2C', ',')}` : location.pathname);
}

const once = (fn) => {
  let p;
  return () =>
    (p ??= fn().catch((e) => {
      p = null;
      throw e;
    }));
};
const json = async (u) => {
  const r = await fetch(u);
  if (!r.ok) throw new Error(`${u} : HTTP ${r.status}`);
  return r.json();
};
const list = once(async () => {
  const d = await json('communes.json');
  d.by = new Map(d.communes.map((c) => [c[1], c]));
  return d;
});
const resume = once(async () => new Indicators(await json('../data/indicateurs/resume.json'), {})),
  slices = new Map();
/** Indicateurs des communes comparées : seuls leurs départements sont chargés. */
async function indicators(codes) {
  const ind = await resume();
  await Promise.all(
    [...new Set(codes.map((c) => `d-${depOf(c)}`))].map((d) => {
      if (!slices.has(d))
        slices.set(
          d,
          once(async () => ind.add(d, await json(`../data/indicateurs/${d}.json`))),
        );
      return slices.get(d)();
    }),
  );
  return ind;
}
const nice = (c) => c[0].replace(/ Arrondissement$/, ' arrondissement');
const link = (d, c) => h('a', { href: `../${pagePath(c[1], c[0], d.deps[c[2]])}` }, nice(c));
const failed = (retry) =>
  h(
    'p',
    { role: 'alert' },
    'Les données des communes ne répondent pas. ',
    h('button', { type: 'button', class: 'link', onclick: retry }, 'Réessayer'),
  );

/* ---------- Champs ---------- */
const number = (key, label, attrs = {}) =>
  h(
    'label',
    {},
    label,
    h('input', {
      type: 'number',
      id: `f-${key}`,
      inputmode: 'decimal',
      min: LIMITS[key][0],
      max: LIMITS[key][1],
      value: state[key],
      ...attrs,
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
const choice = (key, label, names) =>
  h(
    'label',
    {},
    label,
    h(
      'select',
      {
        id: `f-${key}`,
        onchange: (e) => {
          state[key] = CHOICES[key].find((x) => String(x) === e.target.value);
          changed();
        },
      },
      CHOICES[key].map((v) => h('option', { value: v, selected: v === state[key] }, names(v))),
    ),
  );
/** Recherche d'une commune par son nom. */
function picker(id, label, value, pick) {
  const hits = h('ul', { class: 'near found', hidden: true }),
    input = h('input', { type: 'search', id, autocomplete: 'off', placeholder: 'Soulac-sur-Mer', value });
  input.addEventListener('input', async () => {
    const q = slug(input.value);
    if (q.length < 2) {
      hits.hidden = true;
      return;
    }
    let d;
    try {
      d = await list();
    } catch {
      hits.hidden = false;
      hits.replaceChildren(h('li', {}, 'Les communes ne répondent pas. Réessayez dans un instant.'));
      return;
    }
    if (q !== slug(input.value)) return;
    const rank = (k) => (k === q ? 0 : k.startsWith(q) ? 1 : k.includes(`-${q}`) ? 2 : 3);
    const found = d.communes
      .map((c) => [rank(slug(c[0])), c])
      .filter(([r]) => r < 3)
      .sort((a, b) => a[0] - b[0] || a[1][0].length - b[1][0].length)
      .slice(0, 6);
    hits.replaceChildren(
      ...(found.length
        ? found.map(([, c]) =>
            h(
              'li',
              {},
              h(
                'button',
                {
                  type: 'button',
                  class: 'link',
                  onclick: () => {
                    hits.hidden = true;
                    pick(c, input);
                  },
                },
                nice(c),
              ),
              h('span', {}, d.deps[c[2]]),
            ),
          )
        : [h('li', {}, 'Aucune commune de ce nom avec assez de ventes.')]),
    );
    hits.hidden = false;
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!hits.hidden) hits.querySelector('button')?.click();
    }
  });
  return [h('label', { class: 'wide' }, label, input), hits];
}

/* ---------- Prêt ---------- */
const terms = () => ({ down: state.apport, years: state.duree, rate: state.taux, insurance: state.assurance, fees: FEES[state.bien] });
const income = { income: '', debts: '' };
function loanForm() {
  const own = (key, label) =>
    h(
      'label',
      {},
      label,
      h('input', {
        type: 'number',
        min: 0,
        inputmode: 'numeric',
        value: income[key],
        oninput: (e) => {
          income[key] = e.target.value;
          showMax();
        },
      }),
    );
  $('pret-form').replaceChildren(
    number('prix', 'Prix du bien (€)', { step: 1000 }),
    number('apport', 'Apport (€)', { step: 1000 }),
    choice('bien', 'Logement', (v) => (v === 'neuf' ? 'Neuf' : 'Ancien')),
    choice('duree', 'Durée', (v) => `${v} ans`),
    number('taux', 'Taux du crédit (% par an)', { step: 0.05 }),
    number('assurance', 'Assurance (% par an)', { step: 0.01 }),
  );
  $('revenus').replaceChildren(
    h('summary', {}, 'Partir plutôt de vos revenus'),
    h('div', { class: 'form' }, own('income', 'Revenus nets du foyer (€ par mois)'), own('debts', 'Crédits en cours (€ par mois)')),
    h('div', { id: 'max', role: 'status' }),
    h('p', { class: 'note' }, 'Ces deux montants ne quittent pas votre appareil et ne sont pas gardés.'),
  );
}
function showMax() {
  const inc = +income.income;
  if (!(inc > 0)) return $('max').replaceChildren();
  const r = maxPrice({ income: inc, debts: Math.max(0, +income.debts || 0), ...terms() }),
    price = Math.floor(r.price / 1000) * 1000;
  $('max').replaceChildren(
    r.monthly > 0 && price >= LIMITS.prix[0]
      ? h(
          'p',
          {},
          'Prix maximal : ',
          h('b', {}, eur(price)),
          `, avec une mensualité de ${eur(r.monthly)}. `,
          h(
            'button',
            {
              type: 'button',
              class: 'link',
              onclick: () => {
                state.prix = Math.min(price, LIMITS.prix[1]);
                $('f-prix').value = state.prix;
                changed();
              },
            },
            'Utiliser ce prix',
          ),
        )
      : h('p', {}, 'Vos crédits en cours atteignent déjà 35 % de vos revenus.'),
  );
}
function showLoan() {
  const r = loan({ price: state.prix, ...terms() }),
    row = (a, b) => h('tr', {}, h('th', { scope: 'row' }, a), h('td', {}, b));
  $('pret').replaceChildren(
    ...(r.amount > 0
      ? [
          h('p', { class: 'hero' }, n0(r.monthly), h('small', {}, ' € par mois')),
          h(
            'p',
            {},
            `Assurance comprise, pendant ${state.duree} ans. Les banques demandent en général au moins ${eur(Math.ceil(r.income / 10) * 10)} de revenus nets par mois, sans autre crédit.`,
          ),
        ]
      : [h('p', { class: 'hero' }, 'Sans prêt'), h('p', {}, 'Votre apport couvre le prix et les frais.')]),
    h(
      'table',
      {},
      h(
        'tbody',
        {},
        row('Somme empruntée', eur(r.amount)),
        row(`Frais d’acquisition, environ ${n0(FEES[state.bien] * 100)} %`, eur(r.costs)),
        row('Intérêts', eur(r.interest)),
        row('Assurance', eur(r.cover)),
        row('Coût total de l’achat', h('b', {}, eur(r.total))),
      ),
    ),
    (state.duree > 25 &&
      h(
        'p',
        { class: 'note' },
        'Au-delà de 25 ans, les banques ne prêtent en général que pour un logement neuf ou avec de gros travaux.',
      )) ||
      '',
  );
}

/* ---------- Communes à portée ---------- */
const SORT = {
  proche: ['Distance', (a, b) => a.d - b.d],
  surface: ['Surface possible', (a, b) => b.surface - a.surface],
  ventes: ['Nombre de ventes', (a, b) => b.n - a.n],
};
function whereForm(name = '') {
  $('ou-form').replaceChildren(
    ...picker('f-autour', 'Autour de la commune', name, (c, input) => {
      state.autour = c[1];
      input.value = nice(c);
      changed();
    }),
    choice('rayon', 'Distance', (v) => (v > 1000 ? 'Toute la France' : `${v} km`)),
    choice('type', 'Type de bien', (v) => ({ logement: 'Tous', maison: 'Maison', appartement: 'Appartement' })[v]),
    number('surface', 'Surface minimale (m²)'),
    choice('tri', 'Trier', (v) => SORT[v][0]),
  );
}
let runWhere = 0;
async function showWhere() {
  const run = ++runWhere,
    box = $('ou');
  if (!state.autour) return box.replaceChildren(h('p', {}, `Indiquez une commune pour voir où ${eur(state.prix)} suffisent.`));
  let d;
  try {
    d = await list();
  } catch {
    if (run === runWhere) box.replaceChildren(failed(showWhere));
    return;
  }
  if (run !== runWhere) return;
  const from = d.by.get(state.autour);
  if (!from || from[3] === null)
    return box.replaceChildren(h('p', {}, 'Cette commune n’a pas assez de ventes. Choisissez-en une voisine.'));
  if (document.activeElement !== $('f-autour')) $('f-autour').value = nice(from);
  const all = reachable(d.communes, { price: state.prix, type: state.type, area: state.surface, from, km: state.rayon }).sort(
    SORT[state.tri][1],
  );
  if (!all.length)
    return box.replaceChildren(
      h(
        'p',
        {},
        `Aucune commune ne donne ${m2(state.surface)} pour ${eur(state.prix)} à cette distance. Élargissez la zone ou réduisez la surface.`,
      ),
    );
  box.replaceChildren(
    h('p', {}, h('b', {}, plural(all.length, 'commune')), ` où ${eur(state.prix)} donnent au moins ${m2(state.surface)}, au prix médian.`),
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
            ['Commune', 'Prix médian', 'Surface', ''].map((x) => h(x ? 'th' : 'td', x ? { scope: 'col' } : {}, x)),
          ),
        ),
        h(
          'tbody',
          {},
          all
            .slice(0, shown)
            .map((r) =>
              h(
                'tr',
                {},
                h('th', { scope: 'row' }, link(d, r.c), r.d < 1 ? '' : h('small', {}, `${n0(r.d)} km`)),
                h('td', {}, eurm2(r.ppm2), r.recent ? '' : ' *'),
                h('td', {}, m2(Math.floor(r.surface))),
                h(
                  'td',
                  {},
                  compared.includes(r.c[1])
                    ? 'Comparée'
                    : h(
                        'button',
                        {
                          type: 'button',
                          class: 'link',
                          disabled: compared.length >= LAST,
                          'aria-label': `Comparer ${nice(r.c)}`,
                          onclick: () => add(r.c[1]),
                        },
                        'Comparer',
                      ),
                ),
              ),
            ),
        ),
      ),
    ),
    all.length > shown
      ? h(
          'p',
          {},
          h(
            'button',
            {
              type: 'button',
              class: 'btn',
              onclick: () => {
                shown += 40;
                showWhere();
              },
            },
            'Voir plus de communes',
          ),
        )
      : '',
    h(
      'p',
      { class: 'note' },
      `La moitié des ventes se font sous le prix médian, l’autre au-dessus : des biens plus grands ou plus petits existent partout.${all.slice(0, shown).some((r) => !r.recent) ? ` * Prix ${d.span}, faute d’assez de ventes sur un an.` : ''}`,
    ),
  );
}

/* ---------- Comparaison ---------- */
function add(code) {
  if (!compared.includes(code) && compared.length < LAST) {
    compared.push(code);
    writeHash();
    showCompare();
    showWhere();
  }
}
function drop(code) {
  compared = compared.filter((c) => c !== code);
  writeHash();
  showCompare();
  showWhere();
  $('f-ajout')?.focus();
}
let runCompare = 0;
async function showCompare() {
  const run = ++runCompare,
    box = $('comparer');
  $('ajout').replaceChildren(
    ...(compared.length < LAST
      ? picker('f-ajout', compared.length ? 'Ajouter une commune' : 'Première commune', '', (c, input) => {
          input.value = '';
          add(c[1]);
          $('f-ajout')?.focus();
        })
      : [h('p', { class: 'note' }, 'Trois communes au plus. Retirez-en une pour en ajouter une autre.')]),
  );
  if (!compared.length) return box.replaceChildren();
  let d, ind;
  try {
    d = await list();
    ind = await indicators(compared.filter((c) => d.by.has(c)));
  } catch {
    if (run === runCompare) box.replaceChildren(failed(showCompare));
    return;
  }
  if (run !== runCompare) return;
  const cs = compared.map((c) => d.by.get(c)).filter(Boolean);
  if (!cs.length) return box.replaceChildren(h('p', {}, 'Ces communes n’ont pas assez de ventes pour être comparées.'));
  const none = () => h('span', { class: 'none' }, 'non publié'),
    few = () => h('span', { class: 'none' }, 'trop peu de ventes'),
    price = (k) =>
      cs.map((c) => {
        const v = c[TYPES[k]];
        return v ? `${eurm2(v[0])}${v[1] ? '' : ' *'}` : few();
      });
  const profiles = cs.map((c) => ind.profile(c[1]).rows),
    labels = new Map();
  for (const p of profiles) for (const r of p) if (!labels.has(r.label)) labels.set(r.label, r.year);
  const order = Object.keys(Object.fromEntries(profiles.flat().map((r) => [r.label, 1])));
  const rows = [
    ['Prix des maisons', price('maison')],
    ['Prix des appartements', price('appartement')],
    [
      `Surface pour ${eur(state.prix)}`,
      cs.map((c) => {
        const v = c[TYPES[state.type]];
        return v ? m2(Math.floor(state.prix / v[0])) : few();
      }),
    ],
    ...order
      .filter((l) => labels.has(l))
      .map((l) => [
        [l, labels.get(l) ? h('small', {}, ` ${labels.get(l)}`) : ''],
        profiles.map((p) => p.find((r) => r.label === l)?.value ?? none()),
      ]),
  ];
  box.replaceChildren(
    h(
      'div',
      { class: 'scroll' },
      h(
        'table',
        { class: 'versus' },
        h(
          'thead',
          {},
          h(
            'tr',
            {},
            h('th', { scope: 'col' }, 'Indicateur'),
            cs.map((c) =>
              h(
                'th',
                { scope: 'col' },
                link(d, c),
                h('button', { type: 'button', class: 'link', 'aria-label': `Retirer ${nice(c)}`, onclick: () => drop(c[1]) }, 'Retirer'),
              ),
            ),
          ),
        ),
        h(
          'tbody',
          {},
          rows.map(([l, vs]) =>
            h(
              'tr',
              {},
              h('th', { scope: 'row' }, l),
              vs.map((v) => h('td', {}, v)),
            ),
          ),
        ),
      ),
    ),
    h(
      'p',
      { class: 'note' },
      'Prix médians des ventes des douze derniers mois publiés.',
      cs.some((c) => ['maison', 'appartement'].some((k) => c[TYPES[k]] && !c[TYPES[k]][1]))
        ? ` * Prix ${d.span}, faute d’assez de ventes sur un an.`
        : '',
    ),
  );
}

let timer;
function changed() {
  shown = 20;
  showLoan();
  showMax();
  clearTimeout(timer);
  timer = setTimeout(() => {
    writeHash();
    showWhere();
    if (compared.length) showCompare();
  }, 200);
}
function draw() {
  readHash();
  loanForm();
  whereForm();
  showLoan();
  showWhere();
  showCompare();
}
addEventListener('hashchange', draw);
draw();
