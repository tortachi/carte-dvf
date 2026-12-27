// Estimation à partir des ventes voisines.
import { estimate, KIND_LABEL } from './core.js';
import { $, day, eur, eurm2, h, n0, plural } from './ui.js';
import { map, state } from './etat.js';
import { all, loadVisible, status, visible } from './donnees.js';
import { drawSales, drawTarget, hidden, selectParcel, tap } from './carte.js';
import { openSheet, render, saleRow } from './panneau.js';
import { geocode, suggest } from './recherche.js';

/* ---------- Estimation ---------- */
export function estimateFrom(s, at) {
  state.est = { kind: s?.kind === 'maison' ? 'maison' : 'appartement', area: s?.area || '', rooms: s?.rooms || '', land: s?.kind === 'maison' ? s.land || '' : '', point: at, label: s?.addr ? `${s.addr}, ${s.city}` : 'Parcelle choisie' };
  state.tab = 'estimer'; if (at) state.est.point = at; selectParcel(null); drawTarget();
  if (state.est.area) runEstimate();
}
export function estimateView() {
  const e = state.est, field = (label, key, attrs = {}) => h('label', {}, label, h('input', { type: 'number', min: 0, inputmode: 'numeric', value: e[key], oninput: (ev) => { e[key] = ev.target.value; }, ...attrs }));
  const box = h('ul', { class: 'hits', id: 'est-hits', role: 'listbox', hidden: true });
  const addr = h('input', { type: 'search', autocomplete: 'off', placeholder: '12 rue de la Plage, Soulac', value: e.label, role: 'combobox', 'aria-expanded': 'false', 'aria-controls': 'est-hits' });
  const form = h('form', { class: 'est', onsubmit: (ev) => { ev.preventDefault(); runEstimate(); } },
    h('label', { class: 'wide', style: 'position:relative' }, 'Adresse du bien', addr, box),
    h('div', { class: 'wide' }, h('button', { type: 'button', class: 'link', onclick: () => { state.picking = true; openSheet(false); map.getCanvas().style.cursor = 'crosshair'; status(tap() + ' l’emplacement du bien.', 'Annuler', () => { state.picking = false; map.getCanvas().style.cursor = ''; status(null); }); } }, 'Placer le bien sur la carte')),
    h('label', {}, 'Type', h('select', { onchange: (ev) => { e.kind = ev.target.value; state.estOut = null; render(); } }, ['appartement', 'maison'].map((k) => h('option', { value: k, selected: k === e.kind }, KIND_LABEL[k])))),
    field('Surface habitable (m²)', 'area', { required: true, min: 9, max: 1000 }), field('Pièces', 'rooms', { max: 30 }), e.kind === 'maison' ? field('Terrain (m²)', 'land') : null,
    h('div', { class: 'wide' }, h('button', { class: 'btn main' }, 'Estimer le prix')));
  suggest(addr, box, (hit) => { e.point = hit.center; e.label = hit.label; addr.value = hit.label; drawTarget(); if (+e.area) runEstimate(); }, false);
  addr.addEventListener('input', () => { e.point = null; e.label = addr.value; });
  return h('div', {}, h('h2', {}, 'Estimer un bien à partir des ventes voisines'), form, state.estOut && estimateResult(state.estOut));
}
let estRun = 0;
export async function runEstimate() {
  const e = state.est, run = ++estRun;
  const say = (msg) => { state.estOut = { ok: false, msg }; drawSales(); render(); };
  if (!e.point && e.label.trim().length > 3) { const hit = (await geocode(e.label, 'address').catch(() => []))[0]; if (hit) { e.point = hit.center; e.label = hit.label; } }
  if (!e.point) return say('Indiquez une adresse, ou placez le bien sur la carte.');
  if (!(+e.area >= 9)) { state.estOut = null; drawTarget(); render(); $('view').querySelector('input[required]')?.focus(); return; }
  state.estOut = { ok: false, msg: 'Recherche des ventes comparables…' };
  drawTarget(); render(); openSheet(true);
  // Le niveau 13 couvre le rayon de recherche et charge les communes voisines.
  map.jumpTo({ center: e.point, zoom: 13 });
  await loadVisible();
  const limit = Date.now() + 45000;
  while (visible().some((c) => c.status === 'loading') && Date.now() < limit) await new Promise((r) => setTimeout(r, 150));
  await new Promise((r) => setTimeout(r, 120));
  if (run !== estRun) return;
  if (!visible().some((c) => c.status === 'ready')) return say('Les ventes n’ont pas pu être chargées. Vérifiez votre connexion et relancez l’estimation.');
  const out = estimate(all, { kind: e.kind, area: +e.area, rooms: +e.rooms || 0, land: +e.land || 0, lon: e.point[0], lat: e.point[1] });
  if (!out.ok) out.msg = `Seulement ${plural(out.count, 'vente comparable', 'ventes comparables')} dans un rayon de 4 km : c’est trop peu pour estimer ce bien.`;
  state.estOut = out; state.tab = 'estimer';
  drawSales(); render();
  if (out.ok) map.easeTo({ center: e.point, offset: [0, -hidden() / 2], zoom: { 250: 16, 500: 15.3, 1000: 14.3, 2000: 13.4, 4000: 12.5 }[out.radius] });
}
function estimateResult(o) {
  if (!o.ok) return h('p', { class: 'flag', role: 'status' }, o.msg);
  const r = (x) => { const st = x > 200000 ? 5000 : 1000; return Math.round(x / st) * st; };
  const pos = o.high > o.low ? ((o.mid - o.low) / (o.high - o.low)) * 100 : 50;
  return h('div', {}, h('p', { class: 'hero' }, n0(r(o.mid)), h('small', {}, ' €')),
    h('div', { class: 'range' }, h('i', { style: `left:${pos}%` })), h('div', { class: 'ends' }, h('span', {}, eur(r(o.low))), h('span', {}, eur(r(o.high)))),
    h('p', {}, `${eurm2(o.ppm2)} d’après ${plural(o.comps.length, 'vente comparable', 'ventes comparables')} à moins de ${o.radius < 1000 ? o.radius + ' m' : o.radius / 1000 + ' km'}. Fiabilité ${o.confidence}.`),
    h('p', {}, h('a', { href: `acheter/#prix=${r(o.mid)}` }, 'Simuler le prêt pour ce prix')),
    h('p', { class: 'note' }, 'Lors de nos tests sur des ventes de 2025, environ sept prix réels sur dix tombaient dans la fourchette. L’état du bien, l’étage et la vue ne figurent pas dans les données : cette indication ne remplace pas l’avis d’un professionnel.'),
    h('h3', {}, 'Les ventes les plus comparables'), h('ul', { class: 'sales' }, o.comps.slice(0, 12).map(({ sale, d }) => h('li', {}, saleRow(sale, `${day(sale.date)}, à ${n0(d)} m`)))));
}
