// Estimation à partir des ventes voisines.
import { KIND_LABEL } from './core.js';
import { ENERGY, estimate } from './estimer.js';
import { $, day, h, n0, plural } from './ui.js';
import { map, state } from './etat.js';
import { uncovered } from './couverture.js';
import { all, loadVisible, status, unsoldDep, visible } from './donnees.js';
import { drawSales, drawTarget, hidden, selectParcel, tap } from './carte.js';
import { stopPick } from './zone.js';
import { openSheet, render } from './panneau.js';
import { saleRow } from './ventes.js';
import { geocode, suggest } from './recherche.js';
import { basis, LIMITS, printReport, rangeBar, roundPrice } from './rapport.js';
import { budget, checklist, classTable, leaky, verdict } from './visite.js';
import { loadFiche } from './parcelle.js';

/* ---------- Estimation ---------- */
let estRun = 0;
/** Le bien a changé : l'ancien résultat ne doit pas rester sous la nouvelle saisie. On n'efface que lui, pour ne pas couper la frappe. */
function outdated() {
  estRun++;
  if (!state.estOut) return;
  state.estOut = null;
  $('est-out')?.remove();
  drawSales();
}
export function estimateFrom(s, at, asked = '') {
  state.est = {
    kind: s?.kind === 'maison' ? 'maison' : 'appartement',
    area: s?.area || '',
    rooms: s?.rooms || '',
    land: s?.kind === 'maison' ? s.land || '' : '',
    energy: '',
    asked,
    works: '',
    point: at,
    label: s?.addr ? `${s.addr}, ${s.city}` : 'Parcelle choisie',
  };
  estRun++;
  state.estOut = null;
  state.tab = 'estimer';
  if (at) state.est.point = at;
  selectParcel(null);
  drawTarget();
  if (state.est.area) runEstimate();
}
export function estimateView() {
  const e = state.est,
    field = (label, key, attrs = {}) =>
      h(
        'label',
        {},
        label,
        h('input', {
          type: 'number',
          min: 0,
          inputmode: 'numeric',
          value: e[key],
          oninput: (ev) => {
            e[key] = ev.target.value;
            if (key === 'asked' || key === 'works') judgeAgain(key);
            else outdated();
          },
          ...attrs,
        }),
      );
  const box = h('ul', { class: 'hits', id: 'est-hits', role: 'listbox', hidden: true });
  const addr = h('input', {
    type: 'search',
    autocomplete: 'off',
    placeholder: '12 rue de la Plage, Soulac',
    value: e.label,
    role: 'combobox',
    'aria-expanded': 'false',
    'aria-controls': 'est-hits',
  });
  const form = h(
    'form',
    {
      class: 'est',
      onsubmit: (ev) => {
        ev.preventDefault();
        runEstimate();
      },
    },
    h('label', { class: 'wide', style: 'position:relative' }, 'Adresse du bien', addr, box),
    h(
      'div',
      { class: 'wide' },
      h(
        'button',
        {
          type: 'button',
          class: 'link',
          onclick: () => {
            state.picking = true;
            openSheet(false);
            map.getCanvas().style.cursor = 'crosshair';
            status(tap() + ' l’emplacement du bien.', 'Annuler', stopPick);
          },
        },
        'Placer le bien sur la carte',
      ),
    ),
    h(
      'label',
      {},
      'Type',
      h(
        'select',
        {
          onchange: (ev) => {
            e.kind = ev.target.value;
            outdated();
            render();
          },
        },
        ['appartement', 'maison'].map((k) => h('option', { value: k, selected: k === e.kind }, KIND_LABEL[k])),
      ),
    ),
    field('Surface habitable (m²)', 'area', { required: true, min: 9, max: 1000 }),
    field('Pièces', 'rooms', { max: 30 }),
    e.kind === 'maison' ? field('Terrain (m²)', 'land') : null,
    e.kind === 'maison'
      ? h(
          'label',
          {},
          'Classe énergie',
          h(
            'select',
            {
              onchange: (ev) => {
                e.energy = ev.target.value;
                outdated();
              },
            },
            ['', ...Object.keys(ENERGY)].map((k) => h('option', { value: k, selected: k === e.energy }, k || 'Inconnue')),
          ),
        )
      : null,
    h(
      'fieldset',
      { class: 'wide' },
      h('legend', {}, 'Vous avez vu une annonce ? (facultatif)'),
      field('Prix demandé (€)', 'asked'),
      field('Travaux à prévoir (€)', 'works'),
    ),
    h('div', { class: 'wide' }, h('button', { class: 'btn main' }, 'Estimer le prix')),
  );
  suggest(
    addr,
    box,
    (hit) => {
      e.point = hit.center;
      e.label = hit.label;
      addr.value = hit.label;
      drawTarget();
      if (+e.area) runEstimate();
    },
    false,
  );
  addr.addEventListener('input', () => {
    e.point = null;
    e.label = addr.value;
    outdated();
    drawTarget();
  });
  return h(
    'div',
    {},
    h('h2', {}, 'Estimer un bien, ou vérifier un prix'),
    form,
    state.estOut && h('div', { id: 'est-out' }, estimateResult(state.estOut)),
  );
}
export async function runEstimate() {
  const e = state.est,
    run = ++estRun;
  const say = (msg) => {
    state.estOut = { ok: false, msg };
    drawSales();
    render();
  };
  if (!e.point && e.label.trim().length > 3) {
    const hit = (await geocode(e.label, 'address').catch(() => []))[0];
    if (hit) {
      e.point = hit.center;
      e.label = hit.label;
    }
  }
  if (!e.point) return say('Indiquez une adresse, ou placez le bien sur la carte.');
  if (!(+e.area >= 9)) {
    state.estOut = null;
    drawTarget();
    render();
    $('view').querySelector('input[required]')?.focus();
    return;
  }
  const subject = { ...e }; // la saisie peut changer pendant le calcul ou après
  state.tab = 'estimer';
  state.estOut = { ok: false, msg: 'Recherche des ventes comparables…' };
  drawTarget();
  render();
  openSheet(true);
  // Le niveau 13 charge les communes voisines, et leurs quartiers dans tout le rayon de recherche.
  map.jumpTo({ center: e.point, zoom: 13 });
  const [lon, lat] = e.point,
    dy = 0.037,
    dx = dy / Math.cos((lat * Math.PI) / 180);
  await loadVisible([lon - dx, lat - dy, lon + dx, lat + dy]);
  const limit = Date.now() + 45000;
  while (visible().some((c) => c.status === 'loading') && Date.now() < limit) await new Promise((r) => setTimeout(r, 150));
  await new Promise((r) => setTimeout(r, 120));
  if (run !== estRun) return;
  if (!visible().some((c) => c.status === 'ready'))
    return say(
      uncovered('ventes', await unsoldDep(e.point)) ??
        'Les ventes n’ont pas pu être chargées. Vérifiez votre connexion et relancez l’estimation.',
    );
  const out = estimate(all, {
    kind: subject.kind,
    area: +subject.area,
    rooms: +subject.rooms || 0,
    land: +subject.land || 0,
    lon: subject.point[0],
    lat: subject.point[1],
    energy: subject.energy,
  });
  out.subject = subject;
  if (!out.ok)
    out.msg = `Seulement ${plural(out.count, 'vente comparable', 'ventes comparables')} dans un rayon de 4 km : c’est trop peu pour estimer ce bien.`;
  state.estOut = out;
  drawSales();
  render();
  // Parti voir autre chose pendant le calcul, le visiteur n'est pas ramené de force : le résultat l'attend dans l'onglet.
  if (out.ok && state.tab === 'estimer' && !state.parcel)
    map.easeTo({
      center: e.point,
      offset: [0, -hidden() / 2],
      zoom: { 250: 16, 500: 15.3, 1000: 14.3, 2000: 13.4, 4000: 12.5 }[out.radius],
    });
}
/** Page « Préparer un achat », déjà remplie avec ce bien. */
const loanPage = (o) =>
  `acheter/#${new URLSearchParams({
    prix: budget(o),
    logis: o.subject.kind,
    taille: Math.round(+o.subject.area),
    ...(o.subject.energy && { dpe: o.subject.energy }),
    ...(state.place && { lieu: state.place.code }),
  })}`;
/** Le prix demandé ou les travaux changent : seul l'avis est refait, l'estimation reste. */
function judgeAgain(key) {
  const o = state.estOut;
  if (!o?.ok) return;
  o.subject[key] = state.est[key];
  $('verdict').replaceChildren(verdict(o) ?? '');
  $('est-loan').href = loanPage(o);
}
/** Rubrique remplie à sa première ouverture. */
function later(title, fill) {
  const body = h('div', {}, h('p', { class: 'sub' }, 'Chargement…')),
    box = h('details', {}, h('summary', {}, h('span', {}, title)), body);
  box.addEventListener('toggle', async () => {
    if (!box.open || body.dataset.ready) return;
    body.dataset.ready = '1';
    try {
      body.replaceChildren(...(await fill()));
    } catch (e) {
      console.warn(title, e);
      delete body.dataset.ready;
      body.replaceChildren(h('p', { class: 'sub' }, 'Ces données ne répondent pas. Refermez puis rouvrez cette rubrique.'));
    }
  });
  return box;
}
function estimateResult(o) {
  if (!o.ok) return h('p', { class: 'flag', role: 'status' }, o.msg);
  return h(
    'div',
    {},
    h('p', { class: 'hero' }, n0(roundPrice(o.mid)), h('small', {}, ' €')),
    ...rangeBar(o),
    basis(o),
    leaky(o),
    h('div', { id: 'verdict', 'aria-live': 'polite' }, verdict(o)),
    h(
      'p',
      { class: 'actions' },
      h('button', { class: 'btn', onclick: () => printReport(o) }, 'Imprimer ou enregistrer en PDF'),
      h('a', { class: 'btn', id: 'est-loan', href: loanPage(o) }, 'Prêt et coût par mois'),
    ),
    h('p', { class: 'note' }, LIMITS),
    h(
      'div',
      { class: 'folds' },
      h('details', {}, h('summary', {}, h('span', {}, 'Questions à poser à la visite')), ...checklist(o.subject)),
      later('Risques et règles à cet endroit', async () => [(await loadFiche()).placeContext(o.subject.point)]),
      later('Ce que change la classe énergie', async () => classTable(o)),
      later('Combien le louer ?', async () => (await import('./loyers.js')).rentBlock(o.subject, budget(o))),
    ),
    h('h3', {}, 'Les ventes les plus comparables'),
    h(
      'ul',
      { class: 'sales' },
      o.comps.slice(0, 12).map(({ sale, d }) => h('li', {}, saleRow(sale, `${day(sale.date)}, à ${n0(d)} m`))),
    ),
  );
}
