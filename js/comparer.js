// Page « Comparer des données » : deux données croisées, puis les biens enregistrés côte à côte.
import { readPacked, salesUrl, unpackSales, usable } from './core.js';
import { department, failed, indicators, json, link, names, nice, once, picker, resume } from './communes.js';
import { store } from './memoire.js';
import { sayScore } from './grille.js';
import { drift } from './carnet.js';
import { EXTRA, PROFILE, THEMES } from './indicators.js';
import { depOf, pagePath } from './pages.js';
import { middle, outliers, relation, span, strength, ticks } from './relation.js';
import { day, eur, eurm2, h, m2, n0, pct, plural, s } from './ui.js';

const $ = (id) => document.getElementById(id);
const ROOT = new URL('../', location.href);
/** Prix : colonne de la commune dans acheter/communes.json, et du département dans data/stats.json. */
const PRICES = {
  prix: { label: 'Prix au m² des logements', f: eurm2, com: 5, dep: 0 },
  prixM: { label: 'Prix au m² des maisons', f: eurm2, com: 6, dep: 1 },
  prixA: { label: 'Prix au m² des appartements', f: eurm2, com: 7, dep: 2 },
};
const GROUPS = { Prix: Object.keys(PRICES), ...PROFILE };
const info = (k) => PRICES[k] || { ...EXTRA[k], ...THEMES[k] };
const KEYS = Object.values(GROUPS).flat();
const DEFAULTS = { x: 'rev', y: 'prix', ou: 'FR', c: '' };
const state = { ...DEFAULTS };
const DEPS = new Map(JSON.parse($('deps').textContent));
const departments = once(() => json('../data/stats.json'));

function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  Object.assign(state, DEFAULTS);
  for (const k of ['x', 'y']) if (KEYS.includes(p.get(k))) state[k] = p.get(k);
  if (DEPS.has(p.get('ou'))) state.ou = p.get('ou');
  if (/^[\dAB]{5}$/.test(p.get('c') || '')) state.c = p.get('c');
}
function writeHash() {
  const p = new URLSearchParams(Object.entries(state).filter(([k, v]) => v !== DEFAULTS[k]));
  history.replaceState(null, '', p.size ? `#${p}` : location.pathname);
}

/* ---------- Deux données ---------- */
const inFrance = (ind, k) => k in PRICES || !!ind.dep[k];
async function load() {
  if (state.ou === 'FR') {
    const [ind, stats] = await Promise.all([resume(), departments()]);
    return { ind, stats };
  }
  const [d, ind] = await Promise.all([department(state.ou), indicators([`${state.ou}000`])]);
  return { d, ind, own: d.communes };
}
/** Un point par commune du département, ou par département pour la France entière. */
function pointsOf({ d, ind, own, stats }) {
  const get = own
    ? (k, c) => (k in PRICES ? c[PRICES[k].com]?.[0] : [ind.value(k, c[1])].flat()[0])
    : (k, code) => (k in PRICES ? stats.dep[code][PRICES[k].dep] : ind.dep[k]?.[code]);
  const rows = own
    ? own.map((c) => ({ id: c[1], name: nice(c), href: `../${pagePath(c[1], c[0], d.deps[c[2]])}`, from: c }))
    : Object.keys(stats.dep).map((code) => ({ id: code, name: DEPS.get(code) ?? code, from: code }));
  return rows.map((o) => ({ ...o, x: get(state.x, o.from), y: get(state.y, o.from) })).filter((o) => [o.x, o.y].every(Number.isFinite));
}

function form() {
  const pick = (key, label) =>
    h(
      'label',
      {},
      label,
      h(
        'select',
        { id: `f-${key}`, onchange: (e) => change({ [key]: e.target.value }) },
        Object.entries(GROUPS).map(([g, keys]) =>
          h(
            'optgroup',
            { label: g },
            keys.map((k) => h('option', { value: k }, info(k).label)),
          ),
        ),
      ),
    );
  $('choix').replaceChildren(
    pick('x', 'Première donnée'),
    pick('y', 'Deuxième donnée'),
    h(
      'label',
      {},
      'Où',
      h(
        'select',
        { id: 'f-ou', onchange: (e) => change({ ou: e.target.value, c: '' }) },
        h('option', { value: 'FR' }, 'France, par département'),
        [...DEPS].sort((a, b) => a[1].localeCompare(b[1], 'fr')).map(([code, name]) => h('option', { value: code }, `${name} (${code})`)),
      ),
    ),
    ...picker('f-c', 'Repérer une commune (facultatif)', '', (c) => change({ c: c[1], ou: depOf(c[1]) }), names),
  );
  fill();
}
/** Met le formulaire au diapason, sans le redessiner : ce qu'on y tape pendant le chargement reste. */
function fill({ d, ind } = {}) {
  for (const k of ['x', 'y', 'ou']) $(`f-${k}`).value = state[k];
  if (!ind) return;
  for (const o of document.querySelectorAll('#f-x option, #f-y option'))
    o.disabled = o.value in PRICES ? false : state.ou === 'FR' ? !inFrance(ind, o.value) : !ind.has(o.value);
  const input = $('f-c');
  if (document.activeElement !== input || state.c) input.value = d?.by.has(state.c) ? nice(d.by.get(state.c)) : '';
}
function change(next) {
  Object.assign(state, next);
  writeHash();
  show();
}

const value = (k, v) => info(k).f(v);
const quoted = (k) => `«\u00a0${info(k).label}\u00a0»`;
function cloud(points, trend, chosen, choose) {
  const box = $('nuage'),
    W = Math.max(300, Math.min(720, box.clientWidth)),
    H = Math.round(Math.min(420, W * 0.8)),
    L = 58,
    B = 28,
    X = span(points.map((p) => p.x)),
    Y = span(points.map((p) => p.y)),
    clamp = (v, [lo, hi]) => (Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo),
    px = (v) => L + clamp(v, X) * (W - L - 8),
    py = (v) => H - B - clamp(v, Y) * (H - B - 8),
    short = (v) => (n0(v) === '0' && v ? String(v).replace('.', ',') : Number.isInteger(v) ? n0(v) : String(v).replace('.', ','));
  const svg = s('svg', {
    viewBox: `0 0 ${W} ${H}`,
    role: 'img',
    'aria-label': `${quoted(state.y)} selon ${quoted(state.x)}`,
    class: 'cloud',
  });
  for (const v of ticks(Y))
    svg.append(s('line', { x1: L, x2: W, y1: py(v), y2: py(v) }), s('text', { x: L - 8, y: py(v) + 4, 'text-anchor': 'end' }, short(v)));
  for (const v of ticks(X, W < 500 ? 4 : 6)) svg.append(s('text', { x: px(v), y: H - 6, 'text-anchor': 'middle' }, short(v)));
  const path = (trend ? middle(points) : []).map(([x, y]) => `${px(x)},${py(y)}`);
  svg.append(...points.map((p) => s('circle', { cx: px(p.x), cy: py(p.y), r: points.length > 250 ? 3.5 : 4.5 })));
  if (path.length) svg.append(s('polyline', { points: path.join(' ') }));
  const mark = s('g', { class: 'mark' }),
    bubble = h('div', { class: 'tip', hidden: true });
  svg.append(mark);
  const place = (p) => {
    if (!p) return mark.replaceChildren();
    const left = px(p.x) + 20 + p.name.length * 9 > W;
    mark.replaceChildren(
      s('circle', { cx: px(p.x), cy: py(p.y), r: 6.5 }),
      s('text', { x: px(p.x) + (left ? -12 : 12), y: py(p.y) + 5, 'text-anchor': left ? 'end' : 'start' }, p.name),
    );
  };
  place(chosen);
  const nearest = (e) => {
    const r = svg.getBoundingClientRect(),
      x = ((e.clientX - r.left) / r.width) * W,
      y = ((e.clientY - r.top) / r.height) * H;
    let best = null,
      d = 24 ** 2;
    for (const p of points) {
      const q = (px(p.x) - x) ** 2 + (py(p.y) - y) ** 2;
      if (q < d) [best, d] = [p, q];
    }
    return best;
  };
  svg.addEventListener('pointermove', (e) => {
    const p = nearest(e);
    bubble.hidden = !p;
    if (!p) return;
    bubble.replaceChildren(h('b', {}, p.name), h('span', {}, value(state.x, p.x)), h('span', {}, value(state.y, p.y)));
    bubble.style.left = `${(px(p.x) / W) * 100}%`;
    bubble.style.top = `${(py(p.y) / H) * 100}%`;
    bubble.classList.toggle('left', px(p.x) > W * 0.6);
  });
  svg.addEventListener('pointerleave', () => (bubble.hidden = true));
  svg.addEventListener('click', (e) => {
    const p = nearest(e);
    if (p) {
      place(p);
      choose(p);
    }
  });
  return h(
    'div',
    { class: 'cloud-box' },
    h('p', { class: 'axis' }, info(state.y).label),
    h('div', { class: 'plot' }, svg, bubble),
    h('p', { class: 'axis x' }, info(state.x).label),
  );
}
let run = 0,
  last = null;
async function show() {
  const mine = ++run;
  let data;
  try {
    data = await load();
  } catch {
    if (mine === run) $('nuage').replaceChildren(failed(show));
    return;
  }
  if (mine !== run) return;
  if (state.ou === 'FR') for (const k of ['x', 'y']) if (!inFrance(data.ind, state[k])) state[k] = DEFAULTS[k];
  fill(data);
  draw(data);
}
function draw(data) {
  last = data;
  const { ind, own } = data,
    points = pointsOf(data),
    where = own ? 'commune' : 'département';
  if (state.x === state.y) return $('nuage').replaceChildren(h('p', {}, 'Choisissez deux données différentes.'));
  if (points.length < 8)
    return $('nuage').replaceChildren(
      h('p', {}, 'Trop peu de communes ont ces deux données ici. Choisissez un autre lieu ou une autre donnée.'),
    );
  const link = relation(points),
    force = strength(link.r, points.length),
    [low, high] = force && Math.abs(link.r) >= 0.3 ? outliers(points, link) : [[], []],
    about = h('p', { role: 'status', class: 'about' }),
    chosen = points.find((p) => p.id === state.c);
  const describe = (p) =>
    about.replaceChildren(
      ...(p
        ? [
            h('b', {}, p.name),
            ` : ${info(state.x).label.toLowerCase()}, ${value(state.x, p.x)} ; ${info(state.y).label.toLowerCase()}, ${value(state.y, p.y)}. `,
            p.href ? h('a', { href: p.href }, 'Ouvrir sa page') : h('button', { type: 'button', class: 'link', onclick: () => change({ ou: p.id, c: '' }) }, 'Voir ses communes'), // prettier-ignore
          ]
        : [state.c ? 'Cette commune n’a pas ces deux données.' : `Touchez un point pour lire ${own ? 'la commune' : 'le département'}.`]),
    );
  describe(chosen);
  const names = (title, l) =>
    l.length > 0 &&
    h(
      'div',
      {},
      h('h2', { class: 'minor' }, title),
      h(
        'ul',
        { class: 'near' },
        l.map((p) => h('li', {}, p.href ? h('a', { href: p.href }, p.name) : p.name, h('span', {}, value(state.y, p.y)))),
      ),
    );
  const year = (k) => ind.years[k === 'rendement' ? 'loyA' : k];
  $('nuage').replaceChildren(
    h(
      'p',
      { class: 'verdict' },
      ...(force
        ? [
            `Plus ${quoted(state.x)} est élevé, plus ${quoted(state.y)} l’est `,
            h('b', {}, link.r > 0 ? 'aussi' : 'moins'),
            `. Le lien est ${force}, sur ${plural(points.length, where)}.`,
          ]
        : [`Pas de lien visible entre ces deux données, sur ${plural(points.length, where)}.`]),
    ),
    cloud(points, !!force, chosen, (p) => {
      if (own) {
        state.c = p.id;
        writeHash();
        $('f-c').value = p.name;
      }
      describe(p);
    }),
    about,
    names(`${info(state.y).label} : plus bas qu’attendu`, low) || '',
    names(`${info(state.y).label} : plus haut qu’attendu`, high) || '',
    h(
      'details',
      { ontoggle: (e) => e.target.open && e.target.childElementCount < 2 && e.target.append(table(points, where)) },
      h('summary', {}, 'Voir tous les chiffres'),
    ),
    h(
      'p',
      { class: 'note' },
      own ? 'Seules les communes d’au moins 20 ventes figurent ici. ' : 'Un chiffre par département. ',
      force ? 'La ligne suit la valeur du milieu. Deux données liées ne sont pas forcément cause l’une de l’autre.' : '',
      ...[state.x, state.y].map((k) => {
        const t = info(k);
        return t.src || year(k)
          ? ` ${t.label} : ${[t.src || 'source dans la liste des données', year(k)].filter(Boolean).join(', ')}.`
          : '';
      }),
    ),
  );
}
const table = (points, where) =>
  h(
    'div',
    { class: 'scroll' },
    h(
      'table',
      {},
      h('thead', {}, h('tr', {}, [where === 'commune' ? 'Commune' : 'Département', info(state.x).label, info(state.y).label].map((t) => h('th', { scope: 'col' }, t)))), // prettier-ignore
      h(
        'tbody',
        {},
        [...points]
          .sort((a, b) => b.y - a.y)
          .map((p) => h('tr', {}, h('th', { scope: 'row' }, p.name), h('td', {}, value(state.x, p.x)), h('td', {}, value(state.y, p.y)))),
      ),
    ),
  );

/* ---------- Biens enregistrés ---------- */
const LAST = 3;
let chosen = null;
const salesOf = new Map();
/** Ventes d'une parcelle, de la plus récente à la plus ancienne. */
async function salesAt(id) {
  const code = id.slice(0, 5);
  if (!salesOf.has(code))
    salesOf.set(
      code,
      once(async () => {
        const r = await fetch(salesUrl(code, '', ROOT), { signal: AbortSignal.timeout(30000) });
        if (r.status === 404) return [];
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return unpackSales(await readPacked(r));
      }),
    );
  return (await salesOf.get(code)()).filter((x) => x.parcels.includes(id)).sort((a, b) => (a.date < b.date ? 1 : -1));
}
async function homes() {
  const saved = store.get('saved'),
    box = $('biens');
  if (!saved.length)
    return box.replaceChildren(
      h(
        'p',
        {},
        'Aucun bien enregistré sur cet appareil. ',
        h('a', { href: '../' }, 'Ouvrez une vente sur la carte'),
        ', puis « Enregistrer ».',
      ),
    );
  chosen = (chosen ?? saved.slice(0, LAST).map((x) => x.id)).filter((id) => saved.some((x) => x.id === id));
  const out = h('div', {}, h('p', { class: 'note' }, 'Chargement…'));
  box.replaceChildren(
    saved.length > LAST
      ? h(
          'fieldset',
          { class: 'checks' },
          h('legend', {}, 'Trois biens au plus'),
          saved.map((x) =>
            h(
              'label',
              {},
              h('input', {
                type: 'checkbox',
                checked: chosen.includes(x.id),
                disabled: !chosen.includes(x.id) && chosen.length >= LAST,
                onchange: (e) => {
                  chosen = e.target.checked ? [...chosen, x.id] : chosen.filter((id) => id !== x.id);
                  homes();
                },
              }),
              x.label,
            ),
          ),
        )
      : '',
    out,
  );
  const items = saved.filter((x) => chosen.includes(x.id));
  if (!items.length) return out.replaceChildren(h('p', {}, 'Cochez un bien.'));
  try {
    const codes = items.map((x) => x.id.slice(0, 5)),
      [towns, sales, ind] = await Promise.all([
        Promise.all(codes.map(async (c) => (DEPS.has(depOf(c)) ? department(depOf(c)) : null))),
        Promise.all(items.map((x) => salesAt(x.id))),
        indicators(codes),
      ]);
    out.replaceChildren(sideBySide(towns, ind, items, sales));
  } catch (e) {
    console.warn('Biens enregistrés', e);
    out.replaceChildren(failed(homes));
  }
}
function sideBySide(towns, ind, items, sales) {
  const none = () => h('span', { class: 'none' }, 'inconnu'),
    last = sales.map((l) => l.find(usable) ?? l[0]),
    town = items.map((x, i) => towns[i]?.by.get(x.id.slice(0, 5))),
    middle = items.map((_, i) => town[i]?.[{ maison: 6, appartement: 7 }[last[i]?.kind]]?.[0]),
    profiles = items.map((x) => ind.profile(x.id.slice(0, 5)).rows.filter((r) => r.key >= 0));
  const each = (f) => items.map((_, i) => f(last[i], i) || none());
  const labels = [...new Map(profiles.flat().sort((a, b) => a.key - b.key).map((r) => [r.label, r.year]))]; // prettier-ignore
  // Ce que l'acheteur a noté lui-même ; une ligne vide pour tous n'apprend rien.
  const mine = [
    ['Étape', (x) => x.stage],
    ['Avis', (x) => x.view],
    ['Note de visite', (x) => sayScore(x.grades)],
    ['Prix demandé', (x) => x.asked > 0 && eur(x.asked)],
    ['Évolution du prix demandé', (x) => drift(x)],
    ['Notes', (x) => x.note && h('span', { class: 'said' }, x.note)],
  ]
    .filter(([, f]) => items.some(f))
    .map(([l, f]) => [l, items.map((x) => f(x) || h('span', { class: 'none' }, 'à noter'))]);
  const rows = [
    ...mine,
    ['Dernière vente', each((v) => v && day(v.date))],
    ['Prix', each((v) => v && eur(v.price))],
    ['Surface', each((v) => v?.area > 0 && m2(v.area))],
    ['Pièces', each((v) => v?.rooms > 0 && n0(v.rooms))],
    ['Prix au m²', each((v) => v && usable(v) && eurm2(v.ppm2))],
    ['Écart avec le prix médian de la commune', each((v, i) => v && usable(v) && middle[i] && pct(v.ppm2 / middle[i] - 1))],
    ['Commune', each((v, i) => town[i] && link(towns[i], town[i]))],
    ...labels.map(([l, year]) => [
      [l, year ? h('small', {}, ` ${year}`) : ''],
      profiles.map((p) => p.find((r) => r.label === l)?.value ?? none()),
    ]),
  ];
  return h(
    'div',
    {},
    h(
      'div',
      { class: 'scroll' },
      h(
        'table',
        { class: 'versus' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Donnée'), items.map((x) => h('th', { scope: 'col' }, h('a', { href: `../#c=${x.at[1]},${x.at[0]},17.5&p=${x.id}` }, x.label))))), // prettier-ignore
        h('tbody', {}, rows.map(([l, vs]) => h('tr', {}, h('th', { scope: 'row' }, l), vs.map((v) => h('td', {}, v))))), // prettier-ignore
      ),
    ),
    h('p', { class: 'note' }, 'L’écart compare une vente, parfois ancienne, aux prix d’aujourd’hui.'),
  );
}

let width = innerWidth;
addEventListener('resize', () => {
  if (innerWidth === width || !last) return;
  width = innerWidth;
  draw(last);
});
addEventListener('hashchange', () => {
  readHash();
  show();
});
const toHomes = location.hash === '#biens';
readHash();
form();
show().then(() => toHomes && $('biens').scrollIntoView());
homes();
