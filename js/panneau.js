// Panneau : marché, ventes, commune, fiche de parcelle.
import { boxOf, evolution, inPolygon, KIND_LABEL, KINDS, median, niceRound, toCsv, usable } from './core.js';
import { $, day, eur, eurm2, h, m2, n0, pct, plural, priceScale, trendCharts } from './ui.js';
import { grouped, THEMES } from './indicators.js';
import { depOf, pagePath } from './pages.js';
import { parcelPoint } from './acces.js';
import { isLocal, isSaved, locate, map, natMetric, NUM_KEYS, state, store, writeHash } from './etat.js';
import {
  all,
  communes,
  deps,
  filtered,
  frame,
  indic,
  national,
  portrait,
  scale,
  stats,
  status,
  themed,
  waiting,
  YEARS,
} from './donnees.js';
import {
  areaClass,
  areaValue,
  family,
  drawSales,
  drawTarget,
  hidden,
  highlight,
  natScale,
  paintNational,
  phone,
  selectParcel,
  syncTools,
} from './carte.js';
import { estimateFrom, estimateView } from './estimation.js';
import { changed, controls } from './commandes.js';

/* ---------- Panneau ---------- */
export function setSheet(s) {
  const p = $('panel');
  p.dataset.snap = s;
  p.style.height = '';
  $('grip').setAttribute('aria-expanded', String(s !== 'peek'));
  $('grip').setAttribute('aria-label', s === 'full' ? 'Réduire le panneau' : 'Agrandir le panneau');
}
export const openSheet = (on) => setSheet(on ? ($('panel').dataset.snap === 'full' ? 'full' : 'half') : 'peek');
export function sheetDrag() {
  const grip = $('grip'),
    panel = $('panel');
  let y0 = 0,
    h0 = 0,
    moved = false;
  grip.addEventListener('pointerdown', (e) => {
    y0 = e.clientY;
    h0 = panel.offsetHeight;
    moved = false;
    grip.setPointerCapture(e.pointerId);
  });
  grip.addEventListener('pointermove', (e) => {
    if (!grip.hasPointerCapture(e.pointerId)) return;
    const d = y0 - e.clientY;
    if (Math.abs(d) > 5) moved = true;
    if (moved) {
      panel.classList.add('drag');
      panel.style.height = Math.max(110, Math.min(innerHeight * 0.92, h0 + d)) + 'px';
    }
  });
  const end = () => {
    panel.classList.remove('drag');
    if (!moved) return;
    const f = panel.offsetHeight / innerHeight;
    setSheet(f < 0.33 ? 'peek' : f < 0.7 ? 'half' : 'full');
  };
  grip.addEventListener('pointerup', end);
  grip.addEventListener('pointercancel', end);
  grip.onclick = () => {
    if (moved) {
      moved = false;
      return;
    }
    setSheet({ peek: 'half', half: 'full', full: 'peek' }[panel.dataset.snap]);
  };
}

/** Ventes dans la zone dessinée, sinon dans le cadre de la carte. */
function inScope(list) {
  if (state.zone) return list.filter((s) => s.lon !== null && inPolygon(s.lon, s.lat, state.zone));
  const [w, s, e, n] = frame();
  return list.filter((x) => x.lon !== null && x.lon >= w && x.lon <= e && x.lat >= s && x.lat <= n);
}
const TITLE = document.title;
export function render(top) {
  const view = $('view');
  view.classList.toggle('stale', waiting() && !state.parcel);
  let kids;
  tabs();
  if (state.parcel) kids = parcelView();
  else if (state.tab === 'estimer') kids = [estimateView()];
  else if (!isLocal()) kids = nationalView();
  else kids = [state.tab === 'ventes' ? salesView() : state.tab === 'commune' ? communeView() : marketView()];
  view.replaceChildren(...[kids].flat().filter(Boolean));
  if (top === true) $('panel').scrollTop = 0;
  $('panel').classList.toggle('fiche', !!state.parcel);
  $('controls').hidden = !!state.parcel || state.tab === 'estimer' || (state.tab === 'commune' && isLocal());
  document.title = state.parcel ? `${view.querySelector('h2')?.textContent || 'Parcelle'} | Au m²` : TITLE;
  if (state.restore && !state.parcel && !waiting()) {
    const { at, id } = state.restore;
    state.restore = null;
    $('panel').scrollTop = at;
    view.querySelector(`[data-parcel="${id}"]`)?.focus({ preventScroll: true });
  }
  legend();
  syncTools();
  summary();
  chips();
  highlight(null);
}
/** Sur mobile, l'essentiel reste lisible quand le panneau est replié. */
function summary() {
  const el = $('summary'),
    ok = isLocal() ? inScope(filtered).filter(usable) : [];
  if (!isLocal()) return el.replaceChildren(h('b', {}, 'Touchez un département'));
  el.replaceChildren(
    h('b', {}, waiting() && !ok.length ? 'Les ventes arrivent' : ok.length ? eurm2(median(ok.map((s) => s.ppm2))) : 'Aucune vente ici'),
    h('span', {}, `${state.zone ? 'Zone dessinée' : state.place?.name || ''}${ok.length ? `, ${plural(ok.length, 'vente')}` : ''}`),
  );
}
function tabs() {
  const set = (t) => {
    state.tab = t;
    state.shown = 40;
    drawTarget();
    drawSales();
    render(true);
    writeHash();
  };
  const list = [
      ['marche', 'Marché'],
      ['ventes', 'Ventes'],
      ['commune', 'Commune'],
      ['estimer', 'Estimer'],
    ],
    go = (k) => {
      set(k);
      $('tabs').querySelector('[aria-selected=true]')?.focus({ preventScroll: true });
    };
  const on = list.findIndex(([k]) => k === state.tab),
    held = $('tabs').contains(document.activeElement);
  $('tabs').hidden = !!state.parcel || (!isLocal() && state.tab !== 'estimer');
  $('tabs').onkeydown = (e) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (d) {
      e.preventDefault();
      go(list[(on + d + list.length) % list.length][0]);
    }
  };
  $('tabs').replaceChildren(
    ...list.map(([k, l]) =>
      h('button', { role: 'tab', 'aria-selected': String(state.tab === k), tabindex: state.tab === k ? 0 : -1, onclick: () => go(k) }, l),
    ),
  );
  if (held) $('tabs').querySelector('[aria-selected=true]').focus({ preventScroll: true });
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
function marketView() {
  const base = inScope(state.base || []),
    list = inScope(filtered),
    ok = list.filter(usable);
  const kind = KINDS[state.f.type];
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

const SORTS = {
  date: ['Plus récentes', (a, b) => (a.date === b.date ? 0 : a.date < b.date ? 1 : -1)],
  cher: ['Prix décroissant', (a, b) => b.price - a.price],
  bas: ['Prix croissant', (a, b) => a.price - b.price],
  m2: ['€/m² décroissant', (a, b) => (b.ppm2 ?? -1) - (a.ppm2 ?? -1)],
  m2bas: ['€/m² croissant', (a, b) => (a.ppm2 ?? 1e12) - (b.ppm2 ?? 1e12)],
};
function salesView() {
  const list = inScope(filtered).sort(SORTS[state.sort][1]);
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
      list.length > 0 && h('button', { class: 'btn', onclick: () => download(list) }, 'Télécharger en CSV'),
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
const describe = (s) => [KIND_LABEL[s.kind], s.area ? m2(s.area) : '', s.rooms ? plural(s.rooms, 'pièce') : ''].filter(Boolean).join(', ');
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

const NOTES = {
  nature: 'Ce n’est pas une vente classique : elle ne compte pas dans les médianes.',
  symbolique: 'Prix symbolique : elle ne compte pas dans les médianes.',
  groupee: 'Plusieurs biens vendus pour un prix unique : elle ne compte pas dans les médianes.',
  atypique: 'Prix au m² très inhabituel : elle ne compte pas dans les médianes.',
};
/** Prix médian au m² de la commune pour ce type de bien, s'il repose sur dix ventes au moins. */
function cityMedian({ com, kind }) {
  const cut = communes.get(com)?.cut;
  if (cut) return cut.m[kind] ?? null; // commune lue par quartiers : calculé d'avance
  const l = all.filter((o) => o.kind === kind && o.com === com && usable(o));
  return l.length >= 10 ? median(l.map((o) => o.ppm2)) : null;
}
let fiche = null; // module des environs, lu à la première fiche
export const loadFiche = () =>
  (fiche ??= import('./fiche.js').catch((e) => {
    fiche = null;
    throw e;
  }));
let around = null; // { id, el } de la fiche ouverte
function surroundings(id, at) {
  if (around?.id === id) return around.el;
  const mine = (around = { id, el: h('p', { class: 'sub' }, 'Chargement des environs…') });
  loadFiche().then(
    (m) => {
      const el = m.parcelContext(id, at);
      el.querySelector('h3').ariaLevel = phone() ? 2 : 3;
      mine.el.replaceWith(el);
      mine.el = el;
    },
    (e) => {
      console.warn(e);
      if (around === mine) around = null;
      mine.el.replaceChildren(
        'Les environs n’ont pas pu être chargés. ',
        h('button', { class: 'link', onclick: () => render() }, 'Réessayer'),
      );
    },
  );
  return mine.el;
}
function parcelView() {
  const id = state.parcel,
    sales = all.filter((s) => s.parcels.includes(id)).sort(SORTS.date[1]);
  const code = id.slice(0, 5),
    c = communes.get(code),
    s0 = sales[0];
  const at = state.parcelAt || (s0 && s0.lon !== null ? [s0.lon, s0.lat] : null);
  const label = s0?.addr
    ? `${s0.addr}, ${s0.city}`
    : `Parcelle ${id.slice(8, 10).replace(/^0/, '')} ${+id.slice(10)}${c ? `, ${c.name}` : ''}`;
  if (!at && state.locating !== id) {
    // Lien partagé vers une parcelle sans vente : on retrouve sa position par le cadastre.
    state.locating = id;
    parcelPoint(id)
      .catch(() => null)
      .then((pt) => {
        if (pt && state.parcel === id && !state.parcelAt) {
          state.parcelAt = pt;
          render();
        }
      });
  }
  const loading = !c || c.status === 'loading';
  const area = state.parcelInfo?.contenance;
  const out = [
    h(
      'p',
      { class: 'ficheTop' },
      h('button', { class: 'back', onclick: () => selectParcel(null) }, 'Résultats'),
      at &&
        h(
          'button',
          { class: 'btn save', 'aria-pressed': String(isSaved(id)), onclick: () => toggleSaved(id, label, at) },
          isSaved(id) ? 'Enregistré' : 'Enregistrer',
        ),
    ),
    h('h2', { 'aria-level': phone() ? 1 : null }, label), // sur téléphone, le titre du site est masqué par la fiche
    h(
      'p',
      { class: 'sub' },
      `Section ${id.slice(8, 10).replace(/^0/, '')}, parcelle ${+id.slice(10)}${area ? `, ${m2(area)}` : ''}. Référence ${id}.`,
    ),
    at &&
      h(
        'p',
        { class: 'links' },
        h(
          'a',
          {
            href: `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${at[1]},${at[0]}`,
            target: '_blank',
            rel: 'noopener noreferrer',
          },
          'Voir la rue',
        ),
        h(
          'a',
          {
            href: `https://www.geoportail.gouv.fr/carte?c=${at[0]},${at[1]}&z=19&permalink=yes`,
            target: '_blank',
            rel: 'noopener noreferrer',
          },
          'Géoportail',
        ),
        h('button', { class: 'link', style: 'padding:0', onclick: () => estimateFrom(s0, at) }, 'Estimer ici'),
      ),
  ];
  if (!sales.length)
    out.push(
      h(
        'p',
        { class: 'flag' },
        loading
          ? 'Chargement des ventes…'
          : c.status === 'error'
            ? 'Les ventes de cette commune n’ont pas pu être chargées.'
            : 'Aucune vente publiée pour cette parcelle sur la période disponible.',
      ),
    );
  // Revente du même bien : même type et même surface.
  sales.forEach((s, i) => {
    const prev =
      usable(s) &&
      sales.slice(i + 1).find((o) => usable(o) && o.kind === s.kind && o.area === s.area && o.rooms === s.rooms && s.kind === 'maison');
    const { ppm2 } = s,
      mid = usable(s) ? cityMedian(s) : null,
      gap = mid ? ppm2 / mid - 1 : null;
    const items = new Map();
    for (const it of s.items) {
      const k = [KIND_LABEL[it.type], it.area ? m2(it.area) : '', it.rooms ? plural(it.rooms, 'pièce') : ''].filter(Boolean).join(', ');
      items.set(k, (items.get(k) || 0) + 1);
    }
    // Un seul logement et ses dépendances : une phrase suffit, pas de liste.
    const annex = s.items.filter((i) => i.type !== 'dependance').length === 1 && s.items.length - 1;
    out.push(
      h(
        'article',
        { class: 'deed' },
        h('div', { class: 'price' }, eur(s.price)),
        h('p', { class: 'sub' }, `${s.nature}, le ${day(s.date)}`),
        h('p', {}, h('b', {}, describe(s)), annex > 0 && `, avec ${plural(annex, 'dépendance')}`, ppm2 ? `, soit ${eurm2(ppm2)}` : ''),
        gap !== null &&
          h(
            'p',
            {},
            Math.abs(gap) < 0.03
              ? `Dans la médiane de ${s.city}.`
              : `${pct(Math.abs(gap)).slice(1)} ${gap > 0 ? 'au-dessus' : 'en dessous'} de la médiane de ${s.city} pour ce type de bien.`,
          ),
        prev && h('p', {}, `${pct(s.price / prev.price - 1)} depuis la vente du ${day(prev.date)}.`),
        !(annex > 0) &&
          s.items.length > 1 &&
          h(
            'ul',
            {},
            [...items].map(([k, n]) => h('li', {}, n > 1 ? `${n} × ${k}` : k)),
          ),
        s.land && s.kind !== 'terrain' ? h('p', { class: 'sub' }, `Terrain : ${m2(s.land)}`) : null,
        s.parcels.length > 1 && h('p', { class: 'sub' }, `Vente portant sur ${s.parcels.length} parcelles.`),
        s.note && h('span', { class: 'flag' }, NOTES[s.note]),
      ),
    );
  });
  if (at) out.push(surroundings(id, at));
  return out;
}

const unfolded = new Set(); // rubriques dépliées, gardées d'une commune à l'autre
const profileTable = (list) =>
  h(
    'table',
    { class: 'profile' },
    h('thead', {}, h('tr', {}, h('th', {}, 'Indicateur'), h('th', {}, 'Ici'), h('th', {}, 'France'))),
    h(
      'tbody',
      {},
      list.map((r) =>
        h(
          'tr',
          { title: r.note },
          h('td', {}, r.label, r.year ? h('small', {}, ` ${r.year}`) : ''),
          h('td', {}, h('b', {}, r.value)),
          h('td', {}, r.france),
        ),
      ),
    ),
  );
function communeView() {
  const p = state.place;
  national();
  const ready = p ? portrait(p.code) : null;
  if (!ready)
    return h(
      'div',
      {},
      h('h2', {}, 'Portrait de la commune'),
      h('p', { class: 'sub' }, ready === null ? 'Chargement…' : 'Les indicateurs communaux ne sont pas disponibles.'),
    );
  const { rows, abc, radon, small, page, wines } = indic.profile(p.code),
    dep = deps?.[depOf(p.code)]?.name;
  return h(
    'div',
    {},
    h('h2', {}, p.name),
    h('p', { class: 'sub' }, abc ? `Marché du logement en zone ${abc}.` : 'Commune au centre de la carte.'),
    dep &&
      page &&
      h(
        'p',
        {},
        h(
          'a',
          { href: pagePath(p.code, p.name, dep) },
          `Ouvrir la page ${/^Les? /.test(p.name) ? p.name.replace(/^Le /, 'du ').replace(/^Les /, 'des ') : (/^[AEIOUYÉÈÎ]/.test(p.name) ? 'd’' : 'de ') + p.name}`,
        ),
      ),
    h('h3', {}, 'L’essentiel pour un achat'),
    profileTable(rows.filter((r) => r.key >= 0).sort((a, b) => a.key - b.key)),
    h('h3', {}, 'Tout le détail'),
    h(
      'div',
      { class: 'folds' },
      grouped(rows).map(([g, list]) =>
        h(
          'details',
          { open: unfolded.has(g), ontoggle: (e) => unfolded[e.target.open ? 'add' : 'delete'](g) },
          h('summary', {}, h('span', {}, g), h('small', {}, plural(list.length, 'chiffre'))),
          profileTable(list),
        ),
      ),
    ),
    small && h('p', {}, h('b', {}, 'Petite ville de demain. '), 'L’État aide la commune à rénover son centre.'),
    wines.length > 0 &&
      h(
        'details',
        {},
        h('summary', {}, `${plural(wines.length, 'appellation')} d’origine`),
        h('p', {}, wines.join(', ')),
        h('p', { class: 'src' }, 'Source : INAO, vins, fromages et autres produits.'),
      ),
    dep && page && h('p', {}, h('a', { href: `acheter/#c=${p.code}` }, 'Comparer avec d’autres communes')),
    radon &&
      h(
        'p',
        {},
        h('b', {}, `Radon : potentiel ${['faible', 'faible, avec des facteurs aggravants', 'significatif'][radon - 1]}. `),
        'Gaz naturel du sous-sol, classement officiel par commune.',
      ),
    h(
      'p',
      { class: 'note' },
      'La colonne France donne la commune où vit le Français médian. Une ligne absente signifie que la valeur n’est pas publiée. À Paris, Lyon et Marseille, certaines valeurs sont celles de la ville entière.',
    ),
    h(
      'details',
      {},
      h('summary', {}, 'Comprendre ces chiffres'),
      h(
        'ul',
        { class: 'defs' },
        Object.values(THEMES)
          .filter((t) => t.note)
          .map((t) => h('li', {}, h('b', {}, t.label), `. ${t.note} Source : ${t.src}.`)),
      ),
    ),
  );
}
function setThemeKey(k) {
  state.theme = k;
  paintNational();
  render();
  writeHash();
}
function nationalView() {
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
        'Estimer un bien',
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
/** Filtres actifs, retirables un par un. */
function chips() {
  const names = {
    from: (v) => `Depuis ${v}`,
    to: (v) => `Jusqu’à ${v}`,
    priceMin: (v) => `Dès ${eur(v)}`,
    priceMax: (v) => `Max. ${eur(v)}`,
    areaMin: (v) => `Dès ${m2(v)}`,
    areaMax: (v) => `Max. ${m2(v)}`,
    roomsMin: (v) => `${v} pièces et plus`,
    roomsMax: (v) => `${v} pièces max.`,
    landMin: (v) => `Terrain dès ${m2(v)}`,
    landMax: (v) => `Terrain max. ${m2(v)}`,
    ppmMin: (v) => `Dès ${eurm2(v)}`,
    ppmMax: (v) => `Max. ${eurm2(v)}`,
  };
  $('chips').replaceChildren(
    ...NUM_KEYS.filter((k) => state.f[k] != null).map((k) =>
      h(
        'button',
        {
          type: 'button',
          'aria-label': `Retirer le filtre : ${names[k](state.f[k])}`,
          onclick: () => {
            state.f[k] = null;
            controls.grid();
            changed();
          },
        },
        names[k](state.f[k]),
        h('span', { 'aria-hidden': 'true' }, ' ×'),
      ),
    ),
  );
}
function toggleSaved(id, label, at) {
  const list = store.get('saved');
  const ok = store.set('saved', isSaved(id) ? list.filter((x) => x.id !== id) : [{ id, label, at }, ...list].slice(0, 50));
  if (!ok) status('Votre navigateur bloque l’enregistrement sur cet appareil.');
  render();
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

function legend() {
  const el = $('legend'),
    local = isLocal(),
    b = local ? scale : natScale[map.getZoom() < 8 ? 'dep' : 'com'];
  el.hidden = !b;
  if (!b) return;
  const th = !local && themed() && THEMES[state.theme],
    fam = local ? 'r' : family();
  const label = local ? KINDS[state.f.type].label : KINDS[['logement', 'maison', 'appartement'][natMetric()]].label;
  el.replaceChildren(
    h('div', {}, th ? th.legend : `${label}, €/m²${local ? '' : map.getZoom() < 8 ? ' par département' : ' par commune'}`),
    h(
      'div',
      { class: 'scale' },
      [0, 1, 2, 3, 4].map((i) => h('i', { style: `background:var(--${fam}${i})` })),
      fam === 'e'
        ? ['< −5 %', 'baisse', 'neutre', 'hausse', '> +5 %'].map((x) => h('b', {}, x))
        : [0, ...b].map((x) => h('span', {}, x >= 100 ? n0(x) : String(x).replace('.', ','))),
    ),
    local ? h('div', { class: 'grey' }, h('i', {}), 'Prix atypique ou vente groupée') : '',
  );
}
