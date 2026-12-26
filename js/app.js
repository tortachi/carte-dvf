import { Map as GLMap, NavigationControl, GeolocateControl, ScaleControl, AttributionControl } from '../vendor/maplibre-gl.mjs';
import { KINDS, KIND_LABEL, matches, usable, median, breaks, classOf, mergeSales, yearOnYear, inPolygon, estimate, toCsv, niceRound } from './core.js';
import { $, h, n0, eur, eurm2, m2, pct, day, plural, tip, untip, priceScale, trendCharts } from './ui.js';
import { basemap, TILES, WMTS_ORTHO } from './basemap.js';

const GEOCODE = 'https://data.geopf.fr/geocodage/search';
const THIS_YEAR = new Date().getFullYear();
let YEARS = Array.from({ length: 6 }, (_, i) => THIS_YEAR - 5 + i);
const LOCAL_ZOOM = 11.7, MAX_COMMUNES = 12;
const EMPTY = { type: 'FeatureCollection', features: [] };

const NUM_KEYS = ['from', 'to', 'priceMin', 'priceMax', 'areaMin', 'areaMax', 'roomsMin', 'roomsMax', 'landMin', 'landMax', 'ppmMin', 'ppmMax'];
const state = {
  f: { type: 'logement' }, tab: 'marche', sort: 'date', shown: 40,
  zone: null, drawing: null, parcel: null, parcelInfo: null, est: { kind: 'appartement', area: '', rooms: '', land: '', point: null, label: '' }, estOut: null, picking: false, sat: false,
};
const communes = new Map(); // code → { name, sales, status }
let stats = null, statsDone = false, all = [], filtered = [], scale = null, natScale = {}, map;

const dark = () => document.documentElement.dataset.theme === 'dark';
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const ramp = () => [0, 1, 2, 3, 4].map((i) => css('--r' + i));
const isLocal = () => map.getZoom() >= LOCAL_ZOOM;
const natMetric = () => ({ maison: 1, appartement: 2 })[state.f.type] ?? 0;

/* ---------- Adresse de la page ---------- */
function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  const c = (p.get('c') || '').split(',').map(Number);
  if (KINDS[p.get('type')]) state.f.type = p.get('type');
  for (const k of NUM_KEYS) { const v = p.get(k); if (v && Number.isFinite(+v)) state.f[k] = +v; }
  if (/^[\dAB]{5}[\dA-Z]{9}$/.test(p.get('p') || '')) state.parcel = p.get('p');
  return c.length === 3 && c.every(Number.isFinite) && Math.abs(c[0]) <= 85 && Math.abs(c[1]) <= 180 ? { center: [c[1], c[0]], zoom: c[2] } : null;
}
function writeHash() {
  const p = new URLSearchParams(), c = map.getCenter();
  p.set('c', [c.lat.toFixed(5), c.lng.toFixed(5), map.getZoom().toFixed(2)].join(','));
  if (state.f.type !== 'logement') p.set('type', state.f.type);
  for (const k of NUM_KEYS) if (state.f[k] != null) p.set(k, state.f[k]);
  if (state.parcel) p.set('p', state.parcel);
  history.replaceState(null, '', '#' + p.toString().replaceAll('%2C', ','));
}

/* ---------- Données ---------- */
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
worker.onmessage = ({ data }) => {
  const c = communes.get(data.key);
  if (!c) return;
  if (data.error) { c.status = 'error'; console.warn(data.key, data.error); } else { c.status = 'ready'; c.sales = data.sales; }
  refreshData();
};
worker.onerror = () => status('Votre navigateur est trop ancien pour lire les ventes. Mettez-le à jour.');
function load(code, name) {
  const c = communes.get(code);
  if (c && c.status !== 'error') { c.used = Date.now(); return; }
  communes.set(code, { name, sales: [], status: 'loading', used: Date.now() });
  const dep = code.startsWith('97') ? code.slice(0, 3) : code.slice(0, 2);
  worker.postMessage({ key: code, url: new URL(`data/ventes/${dep}/${code}.json.gz`, document.baseURI).href });
}
function loadVisible() {
  if (!isLocal()) { status(null); return; }
  if (!stats) { if (statsDone) status('Les données de ventes ne sont pas encore générées pour ce site.'); return; }
  const { clientWidth: w, clientHeight: hh } = map.getContainer();
  const found = new Map();
  // On sonde une grille : les communes proches du centre passent en premier.
  const grid = [];
  for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) grid.push([(i / 8) * (w - 2) + 1, (j / 8) * (hh - 2) + 1]);
  grid.sort((a, b) => Math.hypot(a[0] - w / 2, a[1] - hh / 2) - Math.hypot(b[0] - w / 2, b[1] - hh / 2));
  for (const pt of grid) {
    const fs = map.queryRenderedFeatures(pt, { layers: ['arr-fill', 'com-fill'] });
    const f = fs.find((x) => x.layer.id === 'arr-fill') || fs[0];
    if (f && !found.has(f.properties.code_insee)) found.set(f.properties.code_insee, f.properties.nom_officiel);
  }
  // Paris, Lyon et Marseille sont publiés par arrondissement.
  for (const c of ['75056', '69123', '13055']) found.delete(c);
  const codes = [...found].slice(0, MAX_COMMUNES);
  codes.forEach(([c, n]) => load(c, n));
  if (communes.size > 40) [...communes].filter(([c]) => !found.has(c)).sort((a, b) => a[1].used - b[1].used).slice(0, communes.size - 40).forEach(([c]) => communes.delete(c));
  reportLoading(found.size > MAX_COMMUNES);
  if (!scanned) { scanned = true; if (state.tab !== 'estimer') render(); }
}
function reportLoading(more) {
  const list = [...communes.values()], busy = list.filter((c) => c.status === 'loading'), bad = list.filter((c) => c.status === 'error');
  if (busy.length) status(busy.length === 1 ? `Chargement des ventes de ${busy[0].name}…` : `Chargement de ${busy.length} communes…`);
  else if (bad.length) status(`Les ventes de ${bad.map((c) => c.name).slice(0, 3).join(', ')} n’ont pas pu être chargées.`, 'Réessayer', () => { loadVisible(); });
  else if (more) status('Zoomez pour charger toutes les communes affichées.');
  else status(null);
}
function status(text, action, fn) {
  const el = $('status');
  el.hidden = !text;
  if (text) el.replaceChildren(text, action ? h('button', { onclick: fn }, action) : '');
}

let queued, scanned = false;
const waiting = () => isLocal() && (!scanned || [...communes.values()].some((c) => c.status === 'loading'));
function refreshData() {
  reportLoading();
  clearTimeout(queued);
  queued = setTimeout(() => { all = mergeSales([...communes.values()].map((c) => c.sales)); refresh(); }, 60);
}

/** Recalcule filtre, échelle de couleurs, carte et panneau. */
function refresh() {
  const base = all.filter((s) => matches(s, state.f));
  state.base = base;
  scale = breaks(base.filter(usable).map((s) => s.ppm2));
  const { ppmMin: lo, ppmMax: hi } = state.f;
  filtered = lo == null && hi == null ? base : base.filter((s) => s.ppm2 !== null && (lo == null || s.ppm2 >= lo) && (hi == null || s.ppm2 < hi));
  drawSales(); paintNational(); render();
}

/* ---------- Carte ---------- */
const PCI = { source: 'pci', sourceLayer: 'parcelle' };
let painted = [];
function drawSales() {
  if (!map.getSource('sales')) return;
  const list = state.tab === 'estimer' && state.estOut?.ok ? state.estOut.comps.map((c) => c.sale) : filtered;
  const byParcel = new Map();
  for (const s of list) if (s.lon !== null) { const g = byParcel.get(s.parcel); if (g) g.push(s); else byParcel.set(s.parcel, [s]); }
  const features = [], colors = ramp(), none = css('--none');
  for (const id of painted) map.removeFeatureState({ ...PCI, id });
  painted = [];
  for (const [parcel, g] of byParcel) {
    const ok = g.filter(usable).map((s) => s.ppm2), med = ok.length ? median(ok) : null;
    const color = med === null ? none : colors[classOf(med, scale)];
    features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [g[0].lon, g[0].lat] }, properties: { parcel, n: g.length, color, med: med ?? 0 } });
    const ids = new Set(g.flatMap((s) => s.parcels));
    for (const id of ids) { map.setFeatureState({ ...PCI, id }, { color }); painted.push(id); }
  }
  map.getSource('sales').setData({ type: 'FeatureCollection', features });
}

function paintNational() {
  if (!stats) return;
  const m = natMetric(), colors = ramp(), enough = (v) => v[m] && v[m + 3] >= 5;
  natScale.dep = breaks(Object.values(stats.dep).filter(enough).map((v) => v[m]));
  // Pondérée par les ventes : sinon les milliers de petites communes écrasent les nuances des villes.
  natScale.com = breaks(Object.values(stats.com).filter(enough).flatMap((v) => new Array(Math.ceil(v[m + 3] / 50)).fill(v[m])));
  if (!map.getSource('dep')) return;
  for (const [key, src, sourceLayers] of [['dep', 'dep', [undefined]], ['com', 'adm', ['commune', 'arrondissement_municipal']]]) {
    for (const [id, v] of Object.entries(stats[key])) {
      const color = enough(v) ? colors[classOf(v[m], natScale[key])] : null;
      for (const sourceLayer of sourceLayers) map.setFeatureState({ source: src, sourceLayer, id }, { color });
    }
  }
}

// Première étiquette placée après toutes les surfaces et lignes du fond.
function aboveGround(layers) { return layers[layers.findLastIndex((l) => l.type === 'fill' || l.type === 'line') + 1]?.id; }

const stateColor = ['to-color', ['coalesce', ['feature-state', 'color'], 'rgba(0,0,0,0)']];
function addLayers() {
  const ink = css('--ink'), paper = css('--paper'), focus = css('--focus');
  const firstLabel = aboveGround(map.getStyle().layers);
  map.addSource('ortho', { type: 'raster', tiles: [WMTS_ORTHO], tileSize: 256, maxzoom: 19, attribution: '© IGN' });
  map.addSource('dep', { type: 'geojson', data: 'data/departements.json', promoteId: 'code_insee' });
  // Les tuiles communales pèsent plusieurs mégaoctets sous le niveau 8 : on ne les demande jamais.
  map.addSource('adm', { type: 'vector', tiles: [TILES('ADMIN_EXPRESS')], minzoom: 8, maxzoom: 13, promoteId: { commune: 'code_insee', arrondissement_municipal: 'code_insee' } });
  map.addSource('pci', { type: 'vector', tiles: [TILES('PCI')], minzoom: 15, maxzoom: 17, promoteId: { parcelle: 'idu' } });
  map.addSource('sales', { type: 'geojson', data: EMPTY });
  map.addSource('zone', { type: 'geojson', data: EMPTY });
  map.addSource('target', { type: 'geojson', data: EMPTY });

  map.addLayer({ id: 'ortho', type: 'raster', source: 'ortho', layout: { visibility: state.sat ? 'visible' : 'none' } }, firstLabel);
  map.addLayer({ id: 'dep-fill', type: 'fill', source: 'dep', maxzoom: 8, paint: { 'fill-color': stateColor, 'fill-opacity': 0.75 } }, firstLabel);
  map.addLayer({ id: 'dep-line', type: 'line', source: 'dep', maxzoom: 8, paint: { 'line-color': paper, 'line-width': 1 } }, firstLabel);
  for (const [id, layer] of [['com', 'commune'], ['arr', 'arrondissement_municipal']]) {
    map.addLayer({ id: id + '-fill', type: 'fill', source: 'adm', 'source-layer': layer, minzoom: 8, paint: { 'fill-color': stateColor, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 10.5, 0.68, LOCAL_ZOOM, 0] } }, firstLabel);
    map.addLayer({ id: id + '-line', type: 'line', source: 'adm', 'source-layer': layer, minzoom: 8, paint: { 'line-color': ['step', ['zoom'], paper, LOCAL_ZOOM, ink], 'line-opacity': ['step', ['zoom'], 0.7, LOCAL_ZOOM, 0.35], 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.4, 13, 1.2] } }, firstLabel);
  }
  map.addLayer({ id: 'pci-fill', type: 'fill', ...{ source: 'pci', 'source-layer': 'parcelle' }, minzoom: 15, paint: { 'fill-color': stateColor, 'fill-opacity': 0.62 } }, firstLabel);
  map.addLayer({ id: 'pci-line', type: 'line', source: 'pci', 'source-layer': 'parcelle', minzoom: 15, paint: { 'line-color': state.sat ? '#ffffff' : ink, 'line-opacity': 0.45, 'line-width': 0.6 } }, firstLabel);
  map.addLayer({ id: 'pci-sel', type: 'line', source: 'pci', 'source-layer': 'parcelle', minzoom: 15, filter: ['==', ['get', 'idu'], state.parcel || ''], paint: { 'line-color': focus, 'line-width': 3.5 } });
  map.addLayer({ id: 'sales', type: 'circle', source: 'sales', minzoom: LOCAL_ZOOM, layout: { 'circle-sort-key': ['get', 'med'] }, paint: {
    'circle-color': ['to-color', ['get', 'color']], 'circle-stroke-color': paper,
    'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 12, 0.3, 15, 1.2],
    'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, ['min', 7, ['+', 1.8, ['*', 0.5, ['ln', ['get', 'n']]]]], 15, ['min', 16, ['+', 4.5, ['*', 2, ['ln', ['get', 'n']]]]], 18, ['min', 24, ['+', 8, ['*', 3, ['ln', ['get', 'n']]]]]],
    'circle-opacity': 0.92 } });
  map.addLayer({ id: 'zone-fill', type: 'fill', source: 'zone', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': focus, 'fill-opacity': 0.08 } });
  map.addLayer({ id: 'zone-line', type: 'line', source: 'zone', paint: { 'line-color': focus, 'line-width': 2.5 } });
  map.addLayer({ id: 'zone-pt', type: 'circle', source: 'zone', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-color': paper, 'circle-stroke-color': focus, 'circle-stroke-width': 2.5, 'circle-radius': 5 } });
  map.addLayer({ id: 'target', type: 'circle', source: 'target', paint: { 'circle-color': focus, 'circle-stroke-color': '#fff', 'circle-stroke-width': 3, 'circle-radius': 9 } });
  drawZone(); drawTarget(); drawSales(); paintNational();
}
function drawTarget() {
  const p = state.tab === 'estimer' && state.est.point;
  map.getSource('target')?.setData(p ? { type: 'Feature', geometry: { type: 'Point', coordinates: p }, properties: {} } : EMPTY);
}
function drawZone() {
  const pts = state.drawing || [], ring = state.zone;
  const features = ring ? [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[...ring, ring[0]]] } }]
    : pts.map((p) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: p } }));
  if (!ring && pts.length > 1) features.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: pts } });
  map.getSource('zone')?.setData({ type: 'FeatureCollection', features });
}

let styleRun = 0;
async function setBase() {
  const run = ++styleRun, style = await basemap(dark());
  if (run !== styleRun) return;
  painted = [];
  map.setStyle(style, { diff: false });
  map.once('style.load', () => { addLayers(); });
}

function pickAt(point) {
  const pad = 5, box = [[point.x - pad, point.y - pad], [point.x + pad, point.y + pad]];
  const near = map.queryRenderedFeatures(box, { layers: ['sales'] });
  if (!near.length) return null;
  const d = (f) => { const p = map.project(f.geometry.coordinates); return Math.hypot(p.x - point.x, p.y - point.y); };
  return near.sort((a, b) => d(a) - d(b))[0];
}
function areaAt(point) {
  const layers = map.getZoom() < 8 ? ['dep-fill'] : ['arr-fill', 'com-fill'];
  const fs = map.queryRenderedFeatures(point, { layers });
  return fs.find((f) => f.layer.id === 'arr-fill') || fs[0];
}
function onMove(e) {
  if (!map.getLayer('target') || state.drawing || state.picking) return untip();
  const { clientX: x, clientY: y } = e.originalEvent;
  if (isLocal()) {
    const f = pickAt(e.point);
    const parcel = !f && map.getZoom() >= 15 && map.queryRenderedFeatures(e.point, { layers: ['pci-fill'] })[0];
    map.getCanvas().style.cursor = f || parcel ? 'pointer' : '';
    if (!f) return untip();
    const { n, med, parcel: id } = f.properties;
    const one = n === 1 && filtered.find((s) => s.parcel === id);
    if (one) tip(x, y, eur(one.price), [KIND_LABEL[one.kind], one.area ? m2(one.area) : '', one.ppm2 ? eurm2(one.ppm2) : ''].filter(Boolean).join(', '), day(one.date));
    else tip(x, y, plural(n, 'vente') + ' sur cette parcelle', med ? `Médiane : ${eurm2(med)}` : '');
  } else {
    const f = areaAt(e.point);
    map.getCanvas().style.cursor = f ? 'pointer' : '';
    if (!f) return untip();
    const v = stats?.[map.getZoom() < 8 ? 'dep' : 'com'][f.properties.code_insee], m = natMetric();
    const enough = v && v[m] && v[m + 3] >= 5;
    tip(x, y, f.properties.nom_officiel, enough ? `${eurm2(v[m])} (médiane)` : stats ? 'Pas assez de ventes publiées' : '', enough ? plural(v[m + 3], 'vente') : '');
  }
}
function onClick(e) {
  if (!map.getLayer('target')) return;
  const p = [e.lngLat.lng, e.lngLat.lat];
  if (state.drawing) return addVertex(p, e.point);
  if (state.picking) { state.picking = false; state.est.point = p; state.est.label = 'Point choisi sur la carte'; map.getCanvas().style.cursor = ''; status(null); drawTarget(); return runEstimate(); }
  untip();
  if (!isLocal()) {
    const f = areaAt(e.point);
    if (f) map.flyTo({ center: p, zoom: map.getZoom() < 8 ? 8.8 : 12.8 });
    return;
  }
  const f = pickAt(e.point), poly = map.getZoom() >= 15 && map.queryRenderedFeatures(e.point, { layers: ['pci-fill'] })[0];
  if (f) selectParcel(f.properties.parcel); else if (poly) selectParcel(poly.properties.idu, poly.properties);
  else if (state.parcel) selectParcel(null);
}
function selectParcel(id, info) {
  state.parcel = id; state.parcelInfo = info || null;
  if (map.getLayer('pci-sel')) map.setFilter('pci-sel', ['==', ['get', 'idu'], id || '']);
  if (id) openSheet(true);
  render(true); writeHash();
}

/* ---------- Zone dessinée ---------- */
function addVertex(p, px) {
  const first = state.drawing[0] && map.project(state.drawing[0]);
  if (state.drawing.length >= 3 && Math.hypot(first.x - px.x, first.y - px.y) < 14) return closeZone();
  state.drawing.push(p); drawZone(); drawHint();
}
function drawHint() {
  if (state.drawing.length < 3) status('Cliquez sur la carte pour placer les coins de la zone.', 'Annuler', stopDraw);
  else status('Recliquez sur le premier point pour fermer la zone.', 'Terminer', closeZone);
}
function closeZone() { state.zone = state.drawing; stopDraw(); state.shown = 40; render(true); openSheet(true); }
function stopDraw() {
  state.drawing = null; map.doubleClickZoom.enable(); map.getCanvas().style.cursor = ''; drawZone(); status(null); syncTools();
}
function syncTools() {
  $('t-draw').setAttribute('aria-pressed', !!state.drawing);
  $('t-draw').textContent = state.zone ? 'Effacer la zone' : 'Dessiner une zone';
  $('t-sat').setAttribute('aria-pressed', state.sat);
  $('t-theme').setAttribute('aria-pressed', dark());
}

/* ---------- Panneau ---------- */
function openSheet(on) { $('panel').classList.toggle('open', on); $('grip').setAttribute('aria-expanded', on); $('grip').setAttribute('aria-label', on ? 'Réduire le panneau' : 'Agrandir le panneau'); }

/** Ventes dans la zone dessinée, sinon dans le cadre de la carte. */
function inScope(list) {
  if (state.zone) return list.filter((s) => s.lon !== null && inPolygon(s.lon, s.lat, state.zone));
  const b = map.getBounds(), w = b.getWest(), e = b.getEast(), so = b.getSouth(), n = b.getNorth();
  return list.filter((s) => s.lon !== null && s.lon >= w && s.lon <= e && s.lat >= so && s.lat <= n);
}
function render(top) {
  const view = $('view');
  view.classList.toggle('stale', waiting());
  let kids;
  if (state.parcel) kids = parcelView();
  else if (state.tab === 'estimer') kids = [tabs(), estimateView()];
  else if (!isLocal()) kids = nationalView();
  else kids = [tabs(), state.tab === 'ventes' ? salesView() : marketView()];
  view.replaceChildren(...[kids].flat().filter(Boolean));
  if (top === true) $('panel').scrollTop = 0;
  legend(); syncTools();
}
function tabs() {
  const set = (t) => { state.tab = t; state.shown = 40; drawTarget(); drawSales(); render(); };
  return h('div', { class: 'tabs', role: 'tablist' }, [['marche', 'Marché'], ['ventes', 'Ventes'], ['estimer', 'Estimer un bien']].map(([k, l]) =>
    h('button', { role: 'tab', 'aria-selected': String(state.tab === k), onclick: () => { set(k); $('view').querySelector('[aria-selected=true]')?.focus(); } }, l)));
}
const where = () => (state.zone ? 'dans la zone dessinée' : 'dans le cadre de la carte');

function marketView() {
  const base = inScope(state.base || []), list = inScope(filtered), ok = list.filter(usable);
  const kind = KINDS[state.f.type];
  if (!list.length && !base.length) return h('div', {}, h('h2', {}, waiting() ? 'Les ventes arrivent' : 'Aucune vente ici'), !waiting() && h('p', { class: 'sub' }, 'Déplacez la carte, élargissez les filtres ou choisissez un autre type de bien.'));
  const out = [h('h2', {}, `${kind.label} ${where()}`)];
  if (ok.length) {
    const med = median(ok.map((s) => s.ppm2)), yoy = yearOnYear(ok);
    out.push(h('p', { class: 'hero' }, n0(med), h('small', {}, ' €/m²')),
      h('p', { class: 'sub' }, `Prix médian de ${plural(ok.length, 'vente')}`, yoy ? `, ${pct(yoy.change)} sur les 12 derniers mois publiés.` : '.'),
      h('dl', { class: 'facts' }, ...[['Prix médian', eur(niceRound(median(ok.map((s) => s.price))))], [state.f.type === 'terrain' ? 'Surface' : 'Surface médiane', m2(median(ok.map((s) => s.area)))], ['Moitié des ventes entre', `${n0(quant(ok, 0.25))} à ${n0(quant(ok, 0.75))} €/m²`]].map(([a, b]) => h('div', {}, h('dt', {}, a), h('dd', {}, b)))));
  } else out.push(h('p', { class: 'sub' }, `${plural(list.length, 'vente')}, sans prix au m² exploitable.`));
  const vals = base.filter(usable).map((s) => s.ppm2);
  const hist = vals.length >= 10 && priceScale(vals, scale, [state.f.ppmMin, state.f.ppmMax], ([lo, hi]) => { state.f.ppmMin = lo; state.f.ppmMax = hi; changed(); });
  if (hist) out.push(h('h3', {}, 'Échelle des prix au m²'), hist);
  const t = ok.length >= 20 && trendCharts(ok);
  if (t) out.push(t);
  if (KINDS[state.f.type].area === 'habitable' && ok.length >= 20) {
    const rows = [1, 2, 3, 4, 5].map((r) => [r, ok.filter((s) => (r === 5 ? s.rooms >= 5 : s.rooms === r))]).filter(([, l]) => l.length >= 5);
    if (rows.length) out.push(h('h3', {}, 'Selon le nombre de pièces'), h('table', {}, h('thead', {}, h('tr', {}, ['Pièces', 'Prix médian', '€/m²', 'Ventes'].map((x) => h('th', {}, x)))),
      h('tbody', {}, rows.map(([r, l]) => h('tr', {}, h('td', {}, r === 5 ? '5 et plus' : r), h('td', {}, eur(niceRound(median(l.map((s) => s.price))))), h('td', {}, n0(median(l.map((s) => s.ppm2)))), h('td', {}, n0(l.length)))))));
  }
  out.push(h('p', { class: 'note' }, 'Les médianes écartent les ventes groupées, les échanges, les adjudications et les prix manifestement atypiques. Ces ventes restent sur la carte, en gris.'));
  return h('div', {}, out);
}
const quant = (list, q) => { const v = list.map((s) => s.ppm2).sort((a, b) => a - b); return v[Math.round((v.length - 1) * q)]; };

const SORTS = { date: ['Plus récentes', (a, b) => (a.date < b.date ? 1 : -1)], cher: ['Prix décroissant', (a, b) => b.price - a.price], bas: ['Prix croissant', (a, b) => a.price - b.price], m2: ['€/m² décroissant', (a, b) => (b.ppm2 ?? -1) - (a.ppm2 ?? -1)], m2bas: ['€/m² croissant', (a, b) => (a.ppm2 ?? 1e12) - (b.ppm2 ?? 1e12)] };
function salesView() {
  const list = inScope(filtered).sort(SORTS[state.sort][1]);
  return h('div', {}, h('h2', {}, !list.length && waiting() ? 'Les ventes arrivent' : `${plural(list.length, 'vente')} ${where()}`),
    h('div', { class: 'bar-row' },
      h('select', { 'aria-label': 'Trier les ventes', value: null, onchange: (e) => { state.sort = e.target.value; render(); } }, Object.entries(SORTS).map(([k, [l]]) => h('option', { value: k, selected: k === state.sort }, l))),
      list.length > 0 && h('button', { class: 'btn', onclick: () => download(list) }, 'Télécharger en CSV')),
    h('ul', { class: 'sales' }, list.slice(0, state.shown).map((s) => h('li', {}, saleRow(s)))),
    list.length > state.shown && h('p', {}, h('button', { class: 'btn', onclick: () => { state.shown += 100; render(); } }, 'Afficher plus de ventes')));
}
const describe = (s) => [KIND_LABEL[s.kind], s.area ? m2(s.area) : '', s.rooms ? plural(s.rooms, 'pièce') : ''].filter(Boolean).join(', ');
function saleRow(s, extra) {
  return h('button', { onclick: () => { if (s.lon !== null) map.easeTo({ center: [s.lon, s.lat], zoom: Math.max(map.getZoom(), 17) }); selectParcel(s.parcel); } },
    h('b', {}, s.addr || 'Adresse non précisée'), h('b', {}, eur(s.price)),
    h('span', {}, describe(s)), h('span', {}, s.ppm2 ? eurm2(s.ppm2) : ''),
    h('span', {}, extra || day(s.date)), h('span', {}, s.city));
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
function parcelView() {
  const id = state.parcel, sales = all.filter((s) => s.parcels.includes(id)).sort(SORTS.date[1]);
  const code = id.slice(0, 5), c = communes.get(code), s0 = sales[0];
  const at = s0 && s0.lon !== null ? [s0.lon, s0.lat] : map.getCenter().toArray();
  const loading = !c || c.status === 'loading';
  const area = state.parcelInfo?.contenance;
  const out = [h('p', { style: 'margin-top:14px' }, h('button', { class: 'link', onclick: () => selectParcel(null) }, 'Retour aux résultats')),
    h('h2', {}, s0?.addr ? `${s0.addr}, ${s0.city}` : `Parcelle ${id.slice(8, 10).replace(/^0/, '')} ${+id.slice(10)}`),
    h('p', { class: 'sub' }, `Section ${id.slice(8, 10).replace(/^0/, '')}, parcelle ${+id.slice(10)}${area ? `, ${m2(area)}` : ''}. Référence ${id}.`),
    h('p', { class: 'links' }, h('a', { href: `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${at[1]},${at[0]}`, target: '_blank', rel: 'noopener noreferrer' }, 'Voir la rue'),
      h('a', { href: `https://www.geoportail.gouv.fr/carte?c=${at[0]},${at[1]}&z=19&permalink=yes`, target: '_blank', rel: 'noopener noreferrer' }, 'Géoportail'),
      h('button', { class: 'link', style: 'padding:0', onclick: () => estimateFrom(s0, at) }, 'Estimer ici'))];
  if (!sales.length) out.push(h('p', { class: 'flag' }, loading ? 'Chargement des ventes…' : c.status === 'error' ? 'Les ventes de cette commune n’ont pas pu être chargées.' : 'Aucune vente publiée pour cette parcelle sur la période disponible.'));
  // Revente du même bien : même type et même surface.
  sales.forEach((s, i) => {
    const prev = usable(s) && sales.slice(i + 1).find((o) => usable(o) && o.kind === s.kind && o.area === s.area && o.rooms === s.rooms && s.kind === 'maison');
    const { ppm2 } = s, local = usable(s) && all.filter((o) => o.kind === s.kind && o.com === s.com && usable(o)).map((o) => o.ppm2);
    const gap = local && local.length >= 10 ? ppm2 / median(local) - 1 : null;
    const items = new Map();
    for (const it of s.items) { const k = [KIND_LABEL[it.type], it.area ? m2(it.area) : '', it.rooms ? plural(it.rooms, 'pièce') : ''].filter(Boolean).join(', '); items.set(k, (items.get(k) || 0) + 1); }
    out.push(h('article', { class: 'deed' }, h('div', { class: 'price' }, eur(s.price)),
      h('p', { class: 'sub' }, `${s.nature}, le ${day(s.date)}`),
      h('p', {}, h('b', {}, describe(s)), ppm2 ? `, soit ${eurm2(ppm2)}` : ''),
      gap !== null && h('p', {}, Math.abs(gap) < 0.03 ? `Dans la médiane de ${s.city}.` : `${pct(Math.abs(gap)).slice(1)} ${gap > 0 ? 'au-dessus' : 'en dessous'} de la médiane de ${s.city} pour ce type de bien.`),
      prev && h('p', {}, `${pct(s.price / prev.price - 1)} depuis la vente du ${day(prev.date)}.`),
      (items.size > 1 || s.items.length > 1) && h('ul', {}, [...items].map(([k, n]) => h('li', {}, n > 1 ? `${n} × ${k}` : k))),
      s.land && s.kind !== 'terrain' ? h('p', { class: 'sub' }, `Terrain : ${m2(s.land)}`) : null,
      s.parcels.length > 1 && h('p', { class: 'sub' }, `Vente portant sur ${s.parcels.length} parcelles.`),
      s.note && h('span', { class: 'flag' }, NOTES[s.note])));
  });
  return out;
}

function nationalView() {
  const m = natMetric(), label = KINDS[['logement', 'maison', 'appartement'][m]].label.toLowerCase();
  const out = [h('h2', {}, 'Combien se vendent vraiment les biens, rue par rue'), h('p', { class: 'sub' }, 'Cherchez une adresse, ou zoomez jusqu’aux parcelles pour lire chaque vente publiée par l’administration fiscale.')];
  if (stats) {
    if (!['logement', 'maison', 'appartement'].includes(state.f.type)) out.push(h('p', { class: 'flag' }, `À cette échelle, la carte montre les logements. Zoomez pour voir : ${KINDS[state.f.type].label.toLowerCase()}.`));
    const rows = Object.entries(stats.dep).filter(([, v]) => v[m] && v[m + 3] >= 5).sort((a, b) => b[1][m] - a[1][m]);
    out.push(h('h3', {}, `Prix médian des ${label} par département`), h('table', {}, h('thead', {}, h('tr', {}, ['Département', '€/m²', 'Ventes'].map((x) => h('th', {}, x)))),
      h('tbody', {}, rows.map(([c, v]) => h('tr', {}, h('td', {}, h('i', { class: 'swatch', style: `background:var(--r${classOf(v[m], natScale.dep)})` }), h('button', { onclick: () => goDep(c) }, deps?.[c]?.name || c)), h('td', {}, n0(v[m])), h('td', {}, n0(v[m + 3])))))),
      h('p', { class: 'note' }, `Ventes de ${stats.years[0]} à ${stats.years.at(-1)}.`));
  }
  out.push(h('p', {}, h('button', { class: 'btn', onclick: () => { state.tab = 'estimer'; drawTarget(); render(true); openSheet(true); } }, 'Estimer un bien')),
    h('h3', {}, 'Outre-mer'), h('p', { class: 'links' }, ['971', '972', '973', '974'].map((c) => h('button', { class: 'link', onclick: () => goDep(c) }, { 971: 'Guadeloupe', 972: 'Martinique', 973: 'Guyane', 974: 'La Réunion' }[c]))));
  return out;
}
let deps = null;
function goDep(c) { const d = deps?.[c]; if (d) { state.tab = 'marche'; map.fitBounds(d.box, { padding: 30, minZoom: 8 }); openSheet(false); } }

function legend() {
  const el = $('legend'), local = isLocal(), b = local ? scale : natScale[map.getZoom() < 8 ? 'dep' : 'com'];
  el.hidden = !b;
  if (!b) return;
  const label = local ? KINDS[state.f.type].label : KINDS[['logement', 'maison', 'appartement'][natMetric()]].label;
  el.replaceChildren(h('div', {}, `${label}, €/m²${local ? '' : map.getZoom() < 8 ? ' par département' : ' par commune'}`),
    h('div', { class: 'scale' }, [0, 1, 2, 3, 4].map((i) => h('i', { style: `background:var(--r${i})` })), [0, ...b].map((x) => h('span', {}, x >= 100 ? n0(x) : String(x).replace('.', ',')))));
}

/* ---------- Estimation ---------- */
function estimateFrom(s, at) {
  state.est = { kind: s?.kind === 'maison' ? 'maison' : 'appartement', area: s?.area || '', rooms: s?.rooms || '', land: s?.kind === 'maison' ? s.land || '' : '', point: at, label: s?.addr ? `${s.addr}, ${s.city}` : 'Parcelle choisie' };
  state.tab = 'estimer'; selectParcel(null); drawTarget();
  if (state.est.area) runEstimate();
}
function estimateView() {
  const e = state.est, field = (label, key, attrs = {}) => h('label', {}, label, h('input', { type: 'number', min: 0, inputmode: 'numeric', value: e[key], oninput: (ev) => { e[key] = ev.target.value; }, ...attrs }));
  const box = h('ul', { class: 'hits', id: 'est-hits', role: 'listbox', hidden: true });
  const addr = h('input', { type: 'search', autocomplete: 'off', placeholder: '12 rue de la Plage, Soulac', value: e.label, role: 'combobox', 'aria-expanded': 'false', 'aria-controls': 'est-hits' });
  const form = h('form', { class: 'est', onsubmit: (ev) => { ev.preventDefault(); runEstimate(); } },
    h('label', { class: 'wide', style: 'position:relative' }, 'Adresse du bien', addr, box),
    h('div', { class: 'wide' }, h('button', { type: 'button', class: 'link', onclick: () => { state.picking = true; openSheet(false); map.getCanvas().style.cursor = 'crosshair'; status('Cliquez sur l’emplacement du bien.', 'Annuler', () => { state.picking = false; map.getCanvas().style.cursor = ''; status(null); }); } }, 'Placer le bien sur la carte')),
    h('label', {}, 'Type', h('select', { onchange: (ev) => { e.kind = ev.target.value; state.estOut = null; render(); } }, ['appartement', 'maison'].map((k) => h('option', { value: k, selected: k === e.kind }, KIND_LABEL[k])))),
    field('Surface habitable (m²)', 'area', { required: true, min: 9, max: 1000 }), field('Pièces', 'rooms', { max: 30 }), e.kind === 'maison' ? field('Terrain (m²)', 'land') : null,
    h('div', { class: 'wide' }, h('button', { class: 'btn main' }, 'Estimer le prix')));
  suggest(addr, box, (hit) => { e.point = hit.center; e.label = hit.label; addr.value = hit.label; drawTarget(); if (+e.area) runEstimate(); }, false);
  addr.addEventListener('input', () => { e.point = null; e.label = addr.value; });
  return h('div', {}, h('h2', {}, 'Estimer un bien à partir des ventes voisines'), form, state.estOut && estimateResult(state.estOut));
}
let estRun = 0;
async function runEstimate() {
  const e = state.est, run = ++estRun;
  const say = (msg) => { state.estOut = { ok: false, msg }; drawSales(); render(); };
  if (!e.point && e.label.trim().length > 3) { const hit = (await geocode(e.label, 'address').catch(() => []))[0]; if (hit) { e.point = hit.center; e.label = hit.label; } }
  if (!e.point) return say('Indiquez une adresse, ou placez le bien sur la carte.');
  if (!(+e.area >= 9)) { state.estOut = null; drawTarget(); render(); $('view').querySelector('input[required]')?.focus(); return; }
  state.estOut = { ok: false, msg: 'Recherche des ventes comparables…' };
  drawTarget(); render(); openSheet(true);
  // Le niveau 13 couvre le rayon de recherche et charge les communes voisines.
  const moved = new Promise((r) => map.once('idle', r));
  map.jumpTo({ center: e.point, zoom: 13 });
  await moved; loadVisible();
  const limit = Date.now() + 45000;
  while ([...communes.values()].some((c) => c.status === 'loading') && Date.now() < limit) await new Promise((r) => setTimeout(r, 150));
  await new Promise((r) => setTimeout(r, 120));
  if (run !== estRun) return;
  if (![...communes.values()].some((c) => c.status === 'ready')) return say('Les ventes n’ont pas pu être chargées. Vérifiez votre connexion et relancez l’estimation.');
  const out = estimate(all, { kind: e.kind, area: +e.area, rooms: +e.rooms || 0, land: +e.land || 0, lon: e.point[0], lat: e.point[1] });
  if (!out.ok) out.msg = `Seulement ${plural(out.count, 'vente comparable', 'ventes comparables')} dans un rayon de 4 km : c’est trop peu pour estimer ce bien.`;
  state.estOut = out; state.tab = 'estimer';
  drawSales(); render();
  if (out.ok) map.easeTo({ center: e.point, zoom: { 250: 16, 500: 15.3, 1000: 14.3, 2000: 13.4, 4000: 12.5 }[out.radius] });
}
function estimateResult(o) {
  if (!o.ok) return h('p', { class: 'flag', role: 'status' }, o.msg);
  const r = (x) => { const st = x > 200000 ? 5000 : 1000; return Math.round(x / st) * st; };
  const pos = o.high > o.low ? ((o.mid - o.low) / (o.high - o.low)) * 100 : 50;
  return h('div', {}, h('p', { class: 'hero' }, n0(r(o.mid)), h('small', {}, ' €')),
    h('div', { class: 'range' }, h('i', { style: `left:${pos}%` })), h('div', { class: 'ends' }, h('span', {}, eur(r(o.low))), h('span', {}, eur(r(o.high)))),
    h('p', {}, `${eurm2(o.ppm2)} d’après ${plural(o.comps.length, 'vente comparable', 'ventes comparables')} à moins de ${o.radius < 1000 ? o.radius + ' m' : o.radius / 1000 + ' km'}. Fiabilité ${o.confidence}.`),
    h('p', { class: 'note' }, 'Lors de nos tests sur des ventes de 2025, environ sept prix réels sur dix tombaient dans la fourchette. L’état du bien, l’étage et la vue ne figurent pas dans les données : cette indication ne remplace pas l’avis d’un professionnel.'),
    h('h3', {}, 'Les ventes les plus comparables'), h('ul', { class: 'sales' }, o.comps.slice(0, 12).map(({ sale, d }) => h('li', {}, saleRow(sale, `${day(sale.date)}, à ${n0(d)} m`)))));
}

/* ---------- Recherche ---------- */
async function geocode(q, index = 'address') {
  const near = map.getZoom() > 9 ? `&lon=${map.getCenter().lng.toFixed(3)}&lat=${map.getCenter().lat.toFixed(3)}` : '';
  const r = await fetch(`${GEOCODE}?q=${encodeURIComponent(q)}&index=${index}&limit=6&autocomplete=1${near}`);
  if (!r.ok) throw new Error(r.status);
  return (await r.json()).features.map(({ geometry, properties: p }) => ({ center: geometry.coordinates, label: p.label || p.city, sub: p.type === 'municipality' ? `Commune, ${p.context}` : p.context || '', zoom: { municipality: 13, housenumber: 17.5, street: 16, locality: 15 }[p.type] || 14 }));
}
function suggest(input, list, pick, communesToo = true) {
  let hits = [], sel = -1, timer, run = 0;
  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); sel = -1; };
  const show = () => {
    list.hidden = false; input.setAttribute('aria-expanded', 'true');
    list.replaceChildren(...(hits.length ? hits.map((x, i) => h('li', { role: 'option', id: `${list.id}-${i}`, 'aria-selected': String(i === sel), onpointerdown: (e) => { e.preventDefault(); close(); pick(x); } }, x.label, h('small', {}, x.sub))) : [h('li', { 'aria-disabled': 'true' }, 'Aucune adresse trouvée. Vérifiez l’orthographe ou ajoutez la commune.')]));
    if (sel >= 0) input.setAttribute('aria-activedescendant', `${list.id}-${sel}`); else input.removeAttribute('aria-activedescendant');
  };
  const search = async () => {
    const q = input.value.trim(), me = ++run;
    if (q.length < 3) return close();
    const id = q.replace(/\s/g, '').toUpperCase();
    if (communesToo && /^(\d{2}|2[AB])\d{6}[\dA-Z]{2}\d{4}$/.test(id)) {
      const r = await fetch(`${GEOCODE}?index=parcel&departmentcode=${id.slice(0, 2)}&municipalitycode=${id.slice(2, 5)}&section=${id.slice(8, 10)}&number=${id.slice(10)}&q=${id}`).then((x) => x.json()).catch(() => null);
      const f = r?.features?.[0];
      hits = f ? [{ center: f.geometry.coordinates, label: `Parcelle ${id}`, sub: f.properties.city || '', zoom: 18, parcel: id }] : [];
    } else try { const res = await geocode(q); if (me !== run) return; hits = communesToo ? res : res.filter((x) => x.zoom !== 13); } catch { if (me === run) status('La recherche d’adresse ne répond pas. Réessayez dans un instant.'); return; }
    if (me === run) { sel = -1; show(); }
  };
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(search, 220); });
  input.addEventListener('blur', close);
  input.addEventListener('keydown', async (e) => {
    if (e.key === 'Escape') return close();
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && hits.length && !list.hidden) { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length; show(); }
    if (e.key === 'Enter' && (communesToo || sel >= 0)) {
      e.preventDefault(); clearTimeout(timer);
      if (list.hidden || !hits.length) await search();
      const x = hits[Math.max(0, sel)]; if (x) { close(); pick(x); }
    }
  });
}

/* ---------- Commandes ---------- */
function changed() { state.shown = 40; refresh(); writeHash(); countFilters(); }
function countFilters() { const n = NUM_KEYS.filter((k) => !k.startsWith('ppm') && state.f[k] != null).length; $('fcount').textContent = n ? `(${n})` : ''; $('freset').hidden = !n; }
function controls() {
  const types = $('types'), order = Object.keys(KINDS);
  const paint = () => { types.replaceChildren(...order.map((k) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(state.f.type === k), tabindex: state.f.type === k ? 0 : -1, onclick: () => set(k) }, KINDS[k].label))); };
  const set = (k) => { state.f.type = k; state.f.ppmMin = state.f.ppmMax = null; if (state.tab === 'estimer') { state.tab = 'marche'; drawTarget(); } paint(); changed(); types.querySelector('[aria-checked=true]').focus(); };
  types.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); set(order[(order.indexOf(state.f.type) + d + order.length) % order.length]); } });
  paint();
  const grid = () => {
    const pair = (label, a, b, u) => h('div', {}, h('span', {}, label), ...[[a, 'min'], [b, 'max']].map(([k, w]) => h('input', { type: 'number', min: 0, inputmode: 'numeric', placeholder: w, 'aria-label': `${label} ${w}. ${u}`, value: state.f[k] ?? '', onchange: (e) => { state.f[k] = e.target.value === '' ? null : +e.target.value; changed(); } })));
    const yr = (k, w) => h('select', { 'aria-label': w, onchange: (e) => { state.f[k] = e.target.value ? +e.target.value : null; changed(); } }, h('option', { value: '' }, w), YEARS.map((y) => h('option', { value: y, selected: state.f[k] === y }, y)));
    $('fgrid').replaceChildren(h('div', {}, h('span', {}, 'Années'), yr('from', 'Depuis'), yr('to', 'Jusqu’à')), pair('Prix (€)', 'priceMin', 'priceMax', 'euros'), pair('Surface (m²)', 'areaMin', 'areaMax', 'm²'), pair('Pièces', 'roomsMin', 'roomsMax', 'pièces'), pair('Terrain (m²)', 'landMin', 'landMax', 'm²'));
  };
  controls.grid = grid; grid(); countFilters();
  $('freset').onclick = () => { for (const k of NUM_KEYS) state.f[k] = null; grid(); changed(); };
  $('search').onsubmit = (e) => e.preventDefault();
  suggest($('q'), $('hits'), (x) => { $('q').value = x.label; $('q').blur(); openSheet(false); if (state.tab === 'estimer') { state.tab = 'marche'; drawTarget(); } selectParcel(x.parcel || null); map.flyTo({ center: x.center, zoom: x.zoom, speed: 2.2 }); });
  $('grip').onclick = () => openSheet(!$('panel').classList.contains('open'));
  $('home').onclick = (e) => { e.preventDefault(); state.zone = null; state.tab = 'marche'; drawZone(); drawTarget(); selectParcel(null); map.fitBounds([[-5.2, 41.3], [9.6, 51.1]]); };
  $('t-draw').onclick = () => {
    if (state.drawing) return stopDraw();
    if (state.zone) { state.zone = null; drawZone(); return render(); }
    state.drawing = []; map.doubleClickZoom.disable(); map.getCanvas().style.cursor = 'crosshair'; if (state.parcel) selectParcel(null); openSheet(false); drawHint(); syncTools();
    if (!isLocal()) { stopDraw(); status('Zoomez d’abord sur une ville pour y dessiner une zone.'); }
  };
  $('t-sat').onclick = () => { state.sat = !state.sat; if (map.getLayer('ortho')) { map.setLayoutProperty('ortho', 'visibility', state.sat ? 'visible' : 'none'); map.setPaintProperty('pci-line', 'line-color', state.sat ? '#ffffff' : css('--ink')); } syncTools(); };
  $('t-theme').onclick = () => { const t = dark() ? 'light' : 'dark'; document.documentElement.dataset.theme = t; try { localStorage.setItem('theme', t); } catch {} setBase(); render(); };
  $('t-share').onclick = async () => { writeHash(); try { await navigator.clipboard.writeText(location.href); $('t-share').textContent = 'Lien copié'; } catch { status('Copiez l’adresse affichée par votre navigateur.'); } setTimeout(() => { $('t-share').textContent = 'Copier le lien'; }, 2000); };
  addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (state.drawing) stopDraw(); else if (state.parcel && !/INPUT|SELECT/.test(e.target.tagName)) selectParcel(null); } });
}

async function start() {
  const at = readHash();
  try { if (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches) document.documentElement.dataset.theme = 'dark'; } catch {}
  try {
    map = new GLMap({ container: 'map', style: { version: 8, sources: {}, layers: [] }, ...(at || { bounds: [[-5.2, 41.3], [9.6, 51.1]] }), minZoom: 4, maxZoom: 19.5, dragRotate: false, pitchWithRotate: false, attributionControl: false });
  } catch { status('La carte a besoin de WebGL. Activez l’accélération graphique de votre navigateur.'); return; }
  window.__map = map;
  map.touchZoomRotate.disableRotation();
  map.addControl(new NavigationControl({ showCompass: false }), 'top-right');
  map.addControl(new GeolocateControl({ positionOptions: { enableHighAccuracy: true } }), 'top-right');
  map.addControl(new ScaleControl(), 'bottom-right');
  map.addControl(new AttributionControl({ compact: true }), 'bottom-right');
  map.on('mousemove', onMove); map.on('mouseout', untip); map.on('click', onClick);
  map.on('error', (e) => { if (!/404|AJAXError/.test(String(e.error?.message))) console.warn(e.error); });
  let last = '';
  map.on('moveend', () => { scanned = false; writeHash(); if (state.tab !== 'estimer') render(); });
  // « idle » : les limites communales sont dessinées, on sait donc quoi charger.
  map.on('idle', () => { const k = map.getBounds().toString(); if (k === last) { if (!scanned) { scanned = true; render(); } return; } if (!map.getLayer('com-fill') || !map.isSourceLoaded('adm')) return; last = k; loadVisible(); });
  controls(); setBase(); render();
  const [st, dg] = await Promise.all(['data/stats.json', 'data/departements.json'].map((u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null)));
  stats = st; statsDone = true;
  if (st) { YEARS = st.years; controls.grid(); }
  if (dg) deps = Object.fromEntries(dg.features.map((f) => { let b = [180, 90, -180, -90]; const walk = (c) => (typeof c[0] === 'number' ? (b = [Math.min(b[0], c[0]), Math.min(b[1], c[1]), Math.max(b[2], c[0]), Math.max(b[3], c[1])]) : c.forEach(walk)); walk(f.geometry.coordinates); return [f.properties.code_insee, { name: f.properties.nom_officiel, box: [[b[0], b[1]], [b[2], b[3]]] }]; }));
  paintNational(); render(); if (map.getLayer('com-fill')) loadVisible();
}
start();
