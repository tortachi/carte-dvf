// Panneau : tiroir, onglets, filtres actifs, légende ; il affiche la vue du moment.
import { KINDS, median, usable } from './core.js';
import { $, eur, eurm2, h, m2, n0, plural } from './ui.js';
import { THEMES } from './indicators.js';
import { isLocal, map, natMetric, NUM_KEYS, state, writeHash } from './etat.js';
import { filtered, scale, themed, unreadable, waiting } from './donnees.js';
import { drawSales, drawTarget, family, highlight, natScale, syncTools } from './carte.js';
import { estimateView } from './estimation.js';
import { changed, controls } from './commandes.js';
import { inScope, marketView, salesView } from './ventes.js';
import { parcelView } from './parcelle.js';
import { communeView } from './commune.js';
import { nationalView } from './national.js';
import { shortEntries } from './entrees.js';
import { trace } from './journal.js';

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
/** Remplace le contenu sans détacher ce qui reste : un clic ou une saisie en cours n'est pas coupé quand des données arrivent. */
function show(view, kids) {
  for (const old of [...view.childNodes]) if (!kids.includes(old)) old.remove();
  kids.forEach((k, i) => view.childNodes[i] !== k && view.insertBefore(k, view.childNodes[i] ?? null));
}
const TITLE = document.title;
let pressed = false,
  late = false;
/** Un bouton remplacé entre l'appui et le relâchement perdrait son clic : l'affichage attend la fin du geste. */
export function holdWhilePressed() {
  const free = () => {
    pressed = false;
    if (late) render();
  };
  $('panel').addEventListener('pointerdown', (e) => {
    pressed = !!e.target.closest('button, a, summary') && !e.target.closest('[role=slider]');
  });
  addEventListener('click', () => (pressed = false), true); // avant l'action du bouton, qui peut changer l'affichage
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => setTimeout(free));
}
export function render(top) {
  if (pressed) {
    late = true;
    return;
  }
  late = false;
  const view = $('view');
  view.classList.toggle('stale', waiting() && !state.parcel);
  let kids;
  tabs();
  try {
    if (state.parcel) kids = parcelView();
    else if (state.tab === 'estimer') kids = [estimateView()];
    else if (!isLocal()) kids = nationalView();
    else kids = [state.tab === 'ventes' ? salesView() : state.tab === 'commune' ? communeView() : marketView()];
  } catch (e) {
    // Un écran en défaut ne doit emporter ni la carte ni les autres onglets.
    trace(`Écran ${state.parcel ? 'parcelle' : state.tab}`, e);
    console.error(e);
    kids = [
      h('h2', {}, 'Cet écran n’a pas pu s’afficher'),
      h('p', { class: 'sub' }, 'Le reste du site fonctionne. Rechargez la page ; si cela continue, signalez-le en bas de ce panneau.'),
      h('p', {}, h('button', { class: 'btn', onclick: () => location.reload() }, 'Recharger')),
    ];
  }
  show(view, [kids].flat().filter(Boolean));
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
let ways = null; // gardées d'un affichage à l'autre, pour ne pas perdre le clavier
/** Sur mobile, l'essentiel reste lisible quand le panneau est replié. */
function summary() {
  const el = $('summary'),
    ok = isLocal() ? inScope(filtered).filter(usable) : [];
  if (!isLocal()) {
    ways ??= shortEntries();
    if (el.firstChild !== ways) el.replaceChildren(ways);
    return;
  }
  el.replaceChildren(
    h(
      'b',
      {},
      waiting() && !ok.length
        ? 'Les ventes arrivent'
        : ok.length
          ? eurm2(median(ok.map((s) => s.ppm2)))
          : state.place?.unsold
            ? 'Ventes non publiées'
            : unreadable()
              ? 'Ventes non chargées'
              : 'Aucune vente ici',
    ),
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
