// Filtres, boutons et raccourcis.
import { KINDS } from './core.js';
import { $, h } from './ui.js';
import { FRANCE, margins } from './attente.js';
import { isLocal, map, NUM_KEYS, state, store, writeHash } from './etat.js';
import { prepare, refresh, status, YEARS } from './donnees.js';
import { drawTarget, phone, selectParcel, syncTools } from './carte.js';
import { drawHint, drawZone, eraseZone, stopDraw, stopPick } from './zone.js';
import { closeLayers, layersPanel } from './couches.js';
import { openSheet, setSheet, holdWhilePressed, sheetDrag } from './panneau.js';
import { suggest } from './recherche.js';

/* ---------- Commandes ---------- */
export function changed() {
  state.shown = 40;
  refresh();
  writeHash();
  countFilters();
}
function countFilters() {
  const n = NUM_KEYS.filter((k) => !k.startsWith('ppm') && state.f[k] != null).length;
  $('fcount').textContent = n ? `(${n})` : '';
  $('freset').hidden = !n;
}
export function controls() {
  const types = $('types'),
    order = Object.keys(KINDS);
  const paint = () => {
    types.replaceChildren(
      ...order.map((k) =>
        h(
          'button',
          {
            type: 'button',
            role: 'radio',
            'aria-checked': String(state.f.type === k),
            tabindex: state.f.type === k ? 0 : -1,
            onclick: () => set(k),
          },
          KINDS[k].label,
        ),
      ),
    );
  };
  const set = (k) => {
    state.f.type = k;
    state.f.ppmMin = state.f.ppmMax = null;
    if (state.tab === 'estimer') {
      state.tab = 'marche';
      drawTarget();
    }
    paint();
    changed();
    types.querySelector('[aria-checked=true]').focus();
  };
  types.addEventListener('keydown', (e) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (d) {
      e.preventDefault();
      set(order[(order.indexOf(state.f.type) + d + order.length) % order.length]);
    }
  });
  paint();
  const grid = () => {
    const pair = (label, a, b, u) =>
      h(
        'div',
        {},
        h('span', {}, label),
        ...[
          [a, 'min'],
          [b, 'max'],
        ].map(([k, w]) =>
          h('input', {
            type: 'number',
            min: 0,
            inputmode: 'numeric',
            placeholder: w,
            'aria-label': `${label} ${w}. ${u}`,
            value: state.f[k] ?? '',
            onchange: (e) => {
              state.f[k] = e.target.value === '' ? null : +e.target.value;
              if (state.f[a] != null && state.f[b] != null && state.f[a] > state.f[b]) {
                [state.f[a], state.f[b]] = [state.f[b], state.f[a]];
                grid();
              }
              changed();
            },
          }),
        ),
      );
    const yr = (k, w) =>
      h(
        'select',
        {
          'aria-label': w,
          onchange: (e) => {
            state.f[k] = e.target.value ? +e.target.value : null;
            changed();
          },
        },
        h('option', { value: '' }, w),
        YEARS.map((y) => h('option', { value: y, selected: state.f[k] === y }, y)),
      );
    $('fgrid').replaceChildren(
      h('div', {}, h('span', {}, 'Années'), yr('from', 'Depuis'), yr('to', 'Jusqu’à')),
      pair('Prix (€)', 'priceMin', 'priceMax', 'euros'),
      pair('Surface (m²)', 'areaMin', 'areaMax', 'm²'),
      pair('Pièces', 'roomsMin', 'roomsMax', 'pièces'),
      pair('Terrain (m²)', 'landMin', 'landMax', 'm²'),
    );
  };
  controls.grid = grid;
  grid();
  countFilters();
  $('freset').onclick = () => {
    for (const k of NUM_KEYS) state.f[k] = null;
    grid();
    changed();
  };
  $('search').onsubmit = (e) => e.preventDefault();
  suggest($('q'), $('hits'), (x) => {
    if (x.page) return location.assign(x.page);
    store.set('recent', [x, ...store.get('recent').filter((y) => y.label !== x.label)].slice(0, 5));
    $('q').value = x.label;
    $('q').blur();
    openSheet(false);
    if (state.tab === 'estimer') {
      state.tab = 'marche';
      drawTarget();
    }
    prepare(x.center, x.zoom);
    selectParcel(x.parcel || null, null, x.parcel ? x.center : null);
    map.flyTo({ center: x.center, zoom: x.zoom, speed: 2.2 });
  });
  let snap = null;
  $('q').addEventListener('focus', () => {
    if (phone()) {
      snap = $('panel').dataset.snap;
      setSheet('full');
    }
  });
  $('q').addEventListener('blur', () => {
    if (snap) setSheet(snap);
    snap = null;
  });
  sheetDrag();
  holdWhilePressed();
  $('t-layers').onclick = () => {
    const box = $('layers'),
      open = box.hidden;
    box.hidden = !open;
    $('t-layers').setAttribute('aria-expanded', String(open));
    if (open) {
      openSheet(false);
      layersPanel();
    }
  };
  $('home').onclick = (e) => {
    e.preventDefault();
    state.zone = null;
    state.tab = 'marche';
    drawZone();
    drawTarget();
    selectParcel(null);
    map.fitBounds(FRANCE, { padding: margins(map.getContainer().clientWidth) });
  };
  $('t-draw').onclick = () => {
    stopPick();
    if (state.drawing) return stopDraw();
    if (state.zone) return eraseZone();
    state.drawing = [];
    map.doubleClickZoom.disable();
    map.getCanvas().style.cursor = 'crosshair';
    if (state.parcel) selectParcel(null);
    openSheet(false);
    drawHint();
    syncTools();
    if (!isLocal()) {
      stopDraw();
      status('Zoomez d’abord sur une ville pour y dessiner une zone.');
    }
  };
  $('t-share').onclick = async () => {
    writeHash();
    if (navigator.share && matchMedia('(pointer: coarse)').matches)
      return navigator.share({ title: document.title, url: location.href }).catch(() => {});
    try {
      await navigator.clipboard.writeText(location.href);
      $('t-share').textContent = 'Lien copié';
    } catch {
      status('Copiez l’adresse affichée par votre navigateur.');
    }
    setTimeout(() => {
      $('t-share').textContent = 'Partager';
    }, 2000);
  };
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!$('layers').hidden) closeLayers();
      else if (state.drawing) stopDraw();
      else if (state.picking) stopPick();
      else if (state.parcel && !/INPUT|SELECT/.test(e.target.tagName)) selectParcel(null);
    }
  });
}
