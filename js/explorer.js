// Page « Explorer la France » : une ville au hasard, ce qu'un budget permet, des classements.
import { failed, indicators, json, nice, once } from './communes.js';
import {
  area,
  CHANGE,
  CODE,
  DEP,
  facts,
  GROWTH,
  KINDS,
  LAT,
  LON,
  NAME,
  ORDERS,
  PEOPLE,
  PEOPLES,
  PRICE,
  ranking,
  SALES,
  SIZES,
  sizeOf,
} from './decouvrir.js';
import { growth } from './indicators.js';
import { address, spot } from './image.js';
import { pagePath, slug } from './pages.js';
import { imageButton } from './partager.js';
import { eur, eurm2, h, m2, n0, pct, plural, s } from './ui.js';

const $ = (id) => document.getElementById(id);
const DEPS = JSON.parse($('deps').textContent), // [code, nom], dans l'ordre des communes
  NAMES = new Map(DEPS);
const DEFAULTS = { budget: 200000, type: 'tous', tri: 'hausse', ou: '', taille: '0', ville: '' };
const state = { ...DEFAULTS };
const data = once(() => json('communes.json')),
  towns = async () => (await data()).communes;
const SOURCE = async () => `Ventes publiées par l’administration fiscale, ${(await data()).span}`;
const STEP = 10;
let shown = STEP;

function readHash() {
  const p = new URLSearchParams(location.hash.slice(1)),
    b = +p.get('budget');
  Object.assign(state, DEFAULTS);
  if (b >= 50000 && b <= 1000000) state.budget = Math.round(b / 10000) * 10000;
  if (Object.hasOwn(KINDS, p.get('type') ?? '')) state.type = p.get('type');
  if (Object.hasOwn(ORDERS, p.get('tri') ?? '')) state.tri = p.get('tri');
  if (NAMES.has(p.get('ou'))) state.ou = p.get('ou');
  if (Object.hasOwn(PEOPLES, p.get('taille') ?? '')) state.taille = p.get('taille');
  if (/^[\dAB]{5}$/.test(p.get('ville') || '')) state.ville = p.get('ville');
}
function writeHash() {
  const p = new URLSearchParams(Object.entries(state).filter(([k, v]) => v !== DEFAULTS[k]));
  history.replaceState(null, '', p.size ? `#${p}` : location.pathname);
}
const field = (label, key, options, change) =>
  h(
    'label',
    {},
    label,
    h(
      'select',
      {
        id: `e-${key}`,
        onchange: (e) => {
          state[key] = e.target.value;
          writeHash();
          change();
        },
      },
      options.map(([v, t]) => h('option', { value: v, selected: v === state[key] }, t)),
    ),
  );
const townPage = (c) => `../${pagePath(c[CODE], c[NAME], DEPS[c[DEP]][1])}`;

/* ---------- Une ville au hasard ---------- */
let turn = 0;
async function town(pick) {
  const mine = ++turn,
    box = $('ville');
  let c;
  try {
    const l = await towns();
    if (mine !== turn) return;
    c = pick(l);
  } catch {
    if (mine === turn) box.replaceChildren(failed(() => town(pick)));
    return;
  }
  if (!c) return;
  state.ville = c[CODE];
  writeHash();
  let found = [];
  const [picture, said] = imageButton(async () => {
    const map = await json('carte.json');
    return [
      {
        title: nice(c),
        sub: DEPS[c[DEP]][1],
        big: eurm2(c[PRICE]),
        under: `prix médian, ${plural(c[SALES], 'vente')}`,
        map: c[LON] === null || c[CODE].startsWith('97') ? null : { ...map, ...spot(map, c[LON], c[LAT]) },
        rows: found.map((f) => ({ left: f.label, small: f.where, right: f.value })),
        link: address('explorer/'),
        foot: await SOURCE(),
      },
      nice(c),
    ];
  });
  const more = h('p', { class: 'note' }, 'Recherche de ce qui la distingue…');
  box.replaceChildren(
    h(
      'article',
      { class: 'town' },
      h('h3', { tabindex: -1 }, nice(c), h('small', {}, ` ${DEPS[c[DEP]][1]}`)),
      h(
        'p',
        {},
        h('b', {}, eurm2(c[PRICE])),
        `, prix médian d’après ${plural(c[SALES], 'vente')}`,
        c[CHANGE] ? `, ${pct(c[CHANGE] / 100)} en deux ans.` : '.',
      ),
      more,
      h(
        'p',
        { class: 'actions' },
        h('a', { class: 'btn', href: `../#c=${c[LAT]},${c[LON]},13.5` }, 'Voir sur la carte'),
        h('a', { class: 'btn', href: townPage(c) }, 'Ouvrir sa page'),
        picture,
      ),
      said,
    ),
  );
  found = await indicators([c[CODE]]).then(
    (ind) => facts(ind, c[CODE]),
    () => [],
  );
  if (mine !== turn) return;
  more.replaceWith(
    found.length
      ? h(
          'ul',
          { class: 'facts' },
          found.map((f) => h('li', {}, `${f.label} : `, h('b', {}, f.value), h('small', {}, f.where))),
        )
      : h('p', { class: 'note' }, 'Ses autres données ne sont pas disponibles pour le moment.'),
  );
}
const lucky = (l) => {
  const others = l.filter((c) => c[CODE] !== state.ville && c[LON] !== null);
  return others[Math.floor(Math.random() * others.length)];
};

/* ---------- Ce qu'un budget permet ---------- */
let atlas = null;
async function budget() {
  try {
    const [map, stats] = await Promise.all([json('carte.json'), json('../data/stats.json')]);
    atlas = draw(map, stats);
    $('france').replaceChildren(atlas.el);
    atlas.paint();
  } catch (e) {
    console.warn('Carte', e);
    $('france').replaceChildren(failed(budget));
  }
}
function draw(map, stats) {
  const surface = (code) => area(stats.dep[code], state.budget, state.type),
    about = h('p', { class: 'about', role: 'status' }),
    tip = h('div', { class: 'tip', hidden: true }),
    far = h('p', { class: 'overseas' }),
    rows = h('tbody', {}),
    middle = h('p', { class: 'verdict' });
  const svg = s('svg', {
      viewBox: `0 0 ${map.w} ${map.h}`,
      class: 'france',
      role: 'img',
      'aria-label': 'Surface accessible par département',
    }),
    shapes = Object.entries(map.deps).map(([code, [name, d, x, y]]) => {
      const el = s('path', { d });
      el.addEventListener('pointermove', () => {
        tip.hidden = false;
        tip.replaceChildren(h('b', {}, name), h('span', {}, said(code)));
        tip.style.left = `${(x / map.w) * 100}%`;
        tip.style.top = `${(y / map.h) * 100}%`;
        tip.classList.toggle('left', x > map.w * 0.6);
      });
      el.addEventListener('click', () => describe(code, name));
      svg.append(el);
      return [code, el];
    });
  svg.addEventListener('pointerleave', () => (tip.hidden = true));
  const said = (code) => {
    const v = surface(code);
    return v === null ? 'pas assez de ventes publiées' : `environ ${m2(v)}`;
  };
  let open = null;
  function describe(code, name) {
    open = [code, name];
    const v = surface(code);
    about.replaceChildren(
      h('b', {}, name),
      ` : ${said(code)}${v === null ? '' : `, ${SIZES[sizeOf(v)].like}`}. `,
      ...(NAMES.has(code) ? [h('a', { href: `../prix/${slug(name)}/` }, 'Voir ses communes')] : []),
    );
  }
  function paint() {
    const list = DEPS.map(([code, name]) => [name, surface(code), code])
      .filter(([, v]) => v !== null)
      .sort((a, b) => b[1] - a[1]);
    for (const [code, el] of shapes) {
      const v = surface(code);
      el.setAttribute('class', v === null ? 'empty' : `s${sizeOf(v)}`);
    }
    middle.replaceChildren(
      ...(list.length > 1
        ? [
            `Avec ${eur(state.budget)} : de `,
            h('b', {}, m2(list.at(-1)[1])),
            ` (${list.at(-1)[0]}) à `,
            h('b', {}, m2(list[0][1])),
            ` (${list[0][0]}).`,
          ]
        : [`Avec ${eur(state.budget)}${list.length ? ` : ${m2(list[0][1])} (${list[0][0]}).` : ' : pas assez de ventes publiées.'}`]),
    );
    const away = list.filter(([, , code]) => code.startsWith('97'));
    far.textContent = away.length ? `Outre-mer : ${away.map(([name, v]) => `${name}, ${m2(v)}`).join(' ; ')}.` : '';
    rows.replaceChildren(...list.map(([name, v]) => h('tr', {}, h('th', { scope: 'row' }, name), h('td', {}, m2(v)))));
    if (open) describe(...open);
    else about.textContent = 'Touchez un département pour lire sa surface.';
  }
  return {
    paint,
    el: h(
      'div',
      {},
      middle,
      h(
        'ul',
        { class: 'key' },
        SIZES.map((x, i) => h('li', {}, h('i', { class: `s${i}` }), x.label)),
      ),
      h('div', { class: 'plot' }, svg, tip),
      about,
      far,
      h(
        'details',
        {},
        h('summary', {}, 'Voir tous les départements'),
        h(
          'div',
          { class: 'scroll' },
          h('table', {}, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Département'), h('th', { scope: 'col' }, 'Surface'))), rows),
        ),
      ),
      h(
        'p',
        { class: 'note' },
        `Budget divisé par le prix médian au m² du département, de ${stats.years[0]} à ${stats.years.at(-1)}, hors frais de notaire. Un petit logement coûte souvent plus cher au m² : la surface réelle peut être moindre. En gris, les ventes ne sont pas publiées.`,
      ),
    ),
  };
}
function budgetForm() {
  const out = h('output', { for: 'e-budget' }, eur(state.budget));
  return [
    h(
      'label',
      { class: 'wide' },
      'Votre budget : ',
      out,
      h('input', {
        id: 'e-budget',
        type: 'range',
        min: 50000,
        max: 1000000,
        step: 10000,
        value: state.budget,
        'aria-valuetext': eur(state.budget),
        oninput: (e) => {
          state.budget = +e.target.value;
          out.textContent = eur(state.budget);
          e.target.setAttribute('aria-valuetext', eur(state.budget));
          atlas?.paint();
        },
        onchange: writeHash,
      }),
    ),
    field('Type de bien', 'type', Object.entries(KINDS).map(([k, [t]]) => [k, t]), () => atlas?.paint()), // prettier-ignore
  ];
}

/* ---------- Classements ---------- */
async function ranks() {
  let l;
  try {
    l = await towns();
  } catch {
    return $('classement').replaceChildren(failed(ranks));
  }
  const dep = state.ou ? DEPS.findIndex(([c]) => c === state.ou) : null,
    all = ranking(l, { tri: state.tri, dep, min: +state.taille }),
    { by } = ORDERS[state.tri],
    moves = by === CHANGE,
    grows = by === GROWTH;
  const main = (c) => (grows ? growth(c[by]) : moves ? pct(c[by] / 100) : eurm2(c[PRICE])),
    second = (c) => (grows ? plural(c[PEOPLE], 'habitant') : moves ? eurm2(c[PRICE]) : plural(c[SALES], 'vente'));
  const [picture, said] = imageButton(async () => [
    {
      title: ORDERS[state.tri].label,
      sub: [
        state.ou ? NAMES.get(state.ou) : 'Toute la France',
        +state.taille && PEOPLES[state.taille].toLowerCase(),
        moves && 'évolution en deux ans',
      ]
        .filter(Boolean)
        .join(', '),
      rows: all.slice(0, 10).map((c, i) => ({
        left: `${i + 1}. ${nice(c)}`,
        small: dep === null ? DEPS[c[DEP]][1] : '',
        right: main(c),
        rightSmall: second(c),
      })),
      link: address('explorer/'),
      foot: grows ? 'INSEE, recensements' : await SOURCE(),
    },
    `${ORDERS[state.tri].label} ${NAMES.get(state.ou) ?? ''}`,
  ]);
  $('classement').replaceChildren(
    all.length
      ? h(
          'ol',
          { class: 'ranks' },
          all
            .slice(0, shown)
            .map((c) =>
              h(
                'li',
                {},
                h('span', {}, h('a', { href: townPage(c) }, nice(c)), dep === null && h('small', {}, DEPS[c[DEP]][1])),
                h('span', {}, h('b', {}, main(c)), h('small', {}, second(c))),
              ),
            ),
        )
      : h('p', {}, 'Aucune commune ne répond à ces choix. Élargissez le lieu ou la taille.'),
    h(
      'p',
      { class: 'actions' },
      all.length > shown
        ? h(
            'button',
            {
              type: 'button',
              class: 'btn',
              onclick: async () => {
                const from = shown;
                shown += 2 * STEP;
                await ranks();
                $('classement').querySelectorAll('.ranks a')[from]?.focus();
              },
            },
            `Voir la suite, sur ${n0(all.length)}`,
          )
        : false,
      all.length > 0 && picture,
    ),
    said,
    h(
      'p',
      { class: 'note' },
      'Communes d’au moins 100 ventes en cinq ans. ',
      grows
        ? 'Ici, celles de plus de 2 000 habitants. Population du dernier recensement comparée à celle de 1968, dans les limites actuelles de la commune.'
        : moves
          ? 'Prix des deux dernières années publiées comparés aux deux précédentes, à type de bien égal. Seules figurent les communes où l’écart dépasse le hasard. Un programme neuf ou quelques biens d’exception peuvent suffire à déplacer un prix.'
          : 'Prix médian des logements vendus, sur un an quand les ventes suffisent.',
    ),
  );
}
const again = () => {
  shown = STEP;
  ranks();
};

readHash();
$('hasard').append(h('button', { type: 'button', class: 'btn main', onclick: () => town(lucky) }, 'Emmenez-moi quelque part'));
$('budget-form').append(...budgetForm());
$('rang-form').append(
  field('Classer', 'tri', Object.entries(ORDERS).map(([k, x]) => [k, x.label]), again), // prettier-ignore
  field('Où', 'ou', [['', 'Toute la France'], ...DEPS.map(([c, n]) => [c, `${n} (${c})`])], again),
  field('Taille', 'taille', Object.entries(PEOPLES), again),
);
addEventListener('hashchange', () => location.reload()); // autre lien ouvert dans le même onglet
budget();
ranks();
if (state.ville) town((l) => l.find((c) => c[CODE] === state.ville));
