// Dessin de la carte et réponses aux gestes.
import { boxOf, breaks, classOf, KIND_LABEL, LOCAL_ZOOM, median, readPosition, readZone, usable, writeZone } from './core.js';
import { $, day, eur, eurm2, m2, plural, tip, untip } from './ui.js';
import { basemap, TILES, WMTS_ORTHO } from './basemap.js';
import { THEMES, trendClass } from './indicators.js';
import { LAYERS } from './context.js';
import { css, dark, EMPTY, isLocal, map, natMetric, ramp, state, writeHash } from './etat.js';
import {
  column,
  filtered,
  indic,
  indicators,
  loadParcel,
  loadVisible,
  national,
  scale,
  stats,
  status,
  themed,
  towns,
  trends,
} from './donnees.js';
import { addRasters, closeLayers, liveAt, loadLive, shadePrices } from './couches.js';
import { openSheet, render } from './panneau.js';
import { runEstimate } from './estimation.js';

export let natScale = {};

/* ---------- Carte ---------- */
const PCI = { source: 'pci', sourceLayer: 'parcelle' };
export function drawSales() {
  if (!map.getSource('sales')) return;
  const list = state.tab === 'estimer' && state.estOut?.ok ? state.estOut.comps.map((c) => c.sale) : filtered;
  const byParcel = new Map();
  for (const s of list)
    if (s.lon !== null) {
      const g = byParcel.get(s.parcel);
      if (g) g.push(s);
      else byParcel.set(s.parcel, [s]);
    }
  const features = [],
    colors = ramp(),
    none = css('--none');
  const plots = new Map();
  for (const [parcel, g] of byParcel) {
    const ok = g.filter(usable).map((s) => s.ppm2),
      med = ok.length ? median(ok) : null;
    const color = med === null ? none : colors[classOf(med, scale)];
    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [g[0].lon, g[0].lat] },
      properties: { parcel, n: g.length, color, med: med ?? 0 },
    });
    for (const s of g) for (const id of s.parcels) plots.set(id, color);
  }
  map.getSource('sales').setData({ type: 'FeatureCollection', features });
  parcelColors = plots;
  paintParcels();
}
let parcelColors = null;
/** Colorie le cadastre, seulement à l'échelle où il est visible. */
export function paintParcels() {
  if (!parcelColors || map.getZoom() < 14.8 || !map.getSource('pci')) return;
  map.removeFeatureState(PCI);
  for (const [id, color] of parcelColors) map.setFeatureState({ ...PCI, id }, { color });
  parcelColors = null;
}

let natDone = {};
export function paintNational() {
  if (!isLocal()) {
    national();
    if (map.getZoom() > 6.5) towns();
    if (state.theme === 'tend') trends();
    else if (state.theme !== 'prix') {
      indicators();
      if (map.getZoom() > 6.5) column(state.theme);
    }
  }
  if (!stats) return;
  const m = natMetric(),
    enough = (v) => v && v[m] && v[m + 3] >= 5,
    theme = themed() && state.theme,
    colors = ramp(family());
  if (theme === 'tend') natScale = { dep: true, com: true };
  else if (theme) natScale = { ...indic.scale(theme) };
  else if (natScale.stamp !== `${m}${!!stats.com}`) {
    natScale = { stamp: `${m}${!!stats.com}` };
    natScale.dep = breaks(
      Object.values(stats.dep)
        .filter(enough)
        .map((v) => v[m]),
    );
    // Pondérée par les ventes : sinon les milliers de petites communes écrasent les nuances des villes.
    natScale.com =
      stats.com &&
      breaks(
        Object.values(stats.com)
          .filter(enough)
          .flatMap((v) => new Array(Math.ceil(v[m + 3] / 50)).fill(v[m])),
      );
  }
  if (!map.getSource('dep')) return;
  const deps = theme && theme !== 'tend' && indic.departments(theme);
  const z = map.getZoom(),
    stamp = [state.theme, !!theme, m, !!stats.com, !!indic?.columns[theme]].join();
  for (const [key, src, sourceLayers] of [
    ['dep', 'dep', [undefined]],
    ['com', 'adm', ['commune', 'arrondissement_municipal']],
  ]) {
    // Des milliers de communes : on ne les colorie qu'à l'échelle utile, et une fois par thème.
    if (natDone[key] === stamp || (key === 'dep' ? z > 8.5 : z < 7.5 || z > LOCAL_ZOOM + 0.2)) continue;
    natDone[key] = stamp;
    const ids = new Set([
      ...Object.keys(stats[key] || {}),
      ...Object.keys((theme === 'tend' && stats.evo[key]) || {}),
      ...(key === 'com' && indic ? Object.values(indic.columns).flatMap(Object.keys) : key === 'dep' && deps ? Object.keys(deps) : []),
    ]);
    for (const id of ids) {
      const v = areaValue(key, id);
      const color = v === null ? null : colors[areaClass(key, id, v)];
      for (const sourceLayer of sourceLayers) map.setFeatureState({ source: src, sourceLayer, id }, { color });
    }
  }
}
/** Rampe de couleurs du thème : divergente pour l'évolution, carmin pour les prix, vert pour le reste. */
export const family = () => (!themed() ? 'r' : state.theme === 'tend' ? 'e' : 'b');
export const areaClass = (key, id, v) => (family() === 'e' ? trendClass(stats.evo[key][id]) : classOf(v, natScale[key]));
/** Valeur affichée pour un département (« dep ») ou une commune (« com »), selon le thème. */
export function areaValue(key, id) {
  if (family() === 'e') return stats.evo[key][id]?.[0] ?? null;
  if (themed()) return key === 'dep' ? (indic.departments(state.theme)[id] ?? null) : indic.value(state.theme, id);
  const v = stats?.[key]?.[id],
    m = natMetric();
  return v && v[m] && v[m + 3] >= 5 ? v[m] : null;
}
const showValue = (v, key, id) =>
  family() === 'e'
    ? stats.evo[key][id][1]
      ? `${THEMES.tend.f(v)} sur deux ans`
      : 'Pas d’écart net sur deux ans'
    : themed()
      ? THEMES[state.theme].f(v)
      : `${eurm2(v)} (médiane)`;

// Première étiquette placée après toutes les surfaces et lignes du fond.
function aboveGround(layers) {
  return layers[layers.findLastIndex((l) => l.type === 'fill' || l.type === 'line') + 1]?.id;
}

const stateColor = ['to-color', ['coalesce', ['feature-state', 'color'], 'rgba(0,0,0,0)']];
/** Ajoute nos sources et nos couches au fond, avant de le donner à la carte : elle vérifie alors le tout une seule fois. */
function dress(style) {
  const { layers } = style,
    ids = () => layers.map((l) => l.id);
  const add = (layer, before) => {
    const at = ids().indexOf(before);
    layers.splice(at < 0 ? layers.length : at, 0, layer);
  };
  const source = (id, spec) => {
    style.sources[id] = spec;
  };
  const ink = css('--ink'),
    paper = css('--paper'),
    focus = css('--focus');
  const firstLabel = aboveGround(layers);
  source('ortho', { type: 'raster', tiles: [WMTS_ORTHO], tileSize: 256, maxzoom: 19, attribution: '© IGN' });
  source('dep', { type: 'geojson', data: 'data/departements.json', promoteId: 'code_insee' });
  // Les tuiles communales pèsent plusieurs mégaoctets sous le niveau 8 : on ne les demande jamais.
  source('adm', {
    type: 'vector',
    tiles: [TILES('ADMIN_EXPRESS')],
    minzoom: 8,
    maxzoom: 13,
    promoteId: { commune: 'code_insee', arrondissement_municipal: 'code_insee' },
  });
  source('pci', { type: 'vector', tiles: [TILES('PCI')], minzoom: 15, maxzoom: 17, promoteId: { parcelle: 'idu' } });
  source('sales', { type: 'geojson', data: EMPTY });
  source('zone', { type: 'geojson', data: EMPTY });
  source('target', { type: 'geojson', data: EMPTY });
  source('trajet', { type: 'geojson', data: trip || EMPTY });

  add({ id: 'ortho', type: 'raster', source: 'ortho', layout: { visibility: state.sat ? 'visible' : 'none' } }, firstLabel);
  add({ id: 'dep-fill', type: 'fill', source: 'dep', maxzoom: 8, paint: { 'fill-color': stateColor } }, firstLabel);
  add({ id: 'dep-line', type: 'line', source: 'dep', maxzoom: 8, paint: { 'line-color': paper, 'line-width': 1 } }, firstLabel);
  for (const [id, layer] of [
    ['com', 'commune'],
    ['arr', 'arrondissement_municipal'],
  ]) {
    add(
      { id: id + '-fill', type: 'fill', source: 'adm', 'source-layer': layer, minzoom: 8, paint: { 'fill-color': stateColor } },
      firstLabel,
    );
    add(
      {
        id: id + '-line',
        type: 'line',
        source: 'adm',
        'source-layer': layer,
        minzoom: 8,
        paint: {
          'line-color': ['step', ['zoom'], paper, LOCAL_ZOOM, ink],
          'line-opacity': ['step', ['zoom'], 0.7, LOCAL_ZOOM, 0.35],
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.4, 13, 1.2],
        },
      },
      firstLabel,
    );
  }
  addRasters(firstLabel, { addSource: source, addLayer: add, getLayer: () => null });
  add(
    {
      id: 'pci-fill',
      type: 'fill',
      ...{ source: 'pci', 'source-layer': 'parcelle' },
      minzoom: 15,
      paint: { 'fill-color': stateColor, 'fill-opacity': 0.62 },
    },
    firstLabel,
  );
  add(
    {
      id: 'pci-line',
      type: 'line',
      source: 'pci',
      'source-layer': 'parcelle',
      minzoom: 15,
      paint: { 'line-color': state.sat ? '#ffffff' : ink, 'line-opacity': 0.45, 'line-width': 0.6 },
    },
    firstLabel,
  );
  add({
    id: 'pci-sel',
    type: 'line',
    source: 'pci',
    'source-layer': 'parcelle',
    minzoom: 15,
    filter: ['==', ['get', 'idu'], state.parcel || ''],
    paint: { 'line-color': focus, 'line-width': 3.5 },
  });
  add({
    id: 'sales',
    type: 'circle',
    source: 'sales',
    minzoom: LOCAL_ZOOM,
    layout: { 'circle-sort-key': ['get', 'med'] },
    paint: {
      'circle-color': ['to-color', ['get', 'color']],
      'circle-stroke-color': paper,
      'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 12, 0.3, 15, 1.2],
      'circle-radius': [
        'interpolate',
        ['linear'],
        ['zoom'],
        12,
        ['min', 7, ['+', 1.8, ['*', 0.5, ['ln', ['get', 'n']]]]],
        15,
        ['min', 16, ['+', 4.5, ['*', 2, ['ln', ['get', 'n']]]]],
        18,
        ['min', 24, ['+', 8, ['*', 3, ['ln', ['get', 'n']]]]],
      ],
      'circle-opacity': state.layers.has('dpe') ? 0.3 : 0.92,
    },
  });
  add({ id: 'trajet-fill', type: 'fill', source: 'trajet', paint: { 'fill-color': focus, 'fill-opacity': 0.1 } }, 'sales');
  add(
    { id: 'trajet-line', type: 'line', source: 'trajet', paint: { 'line-color': focus, 'line-width': 2.5, 'line-dasharray': [2, 1.5] } },
    'sales',
  );
  add({
    id: 'zone-fill',
    type: 'fill',
    source: 'zone',
    filter: ['==', ['geometry-type'], 'Polygon'],
    paint: { 'fill-color': focus, 'fill-opacity': 0.08 },
  });
  add({ id: 'zone-line', type: 'line', source: 'zone', paint: { 'line-color': focus, 'line-width': 2.5 } });
  add({
    id: 'zone-pt',
    type: 'circle',
    source: 'zone',
    filter: ['==', ['geometry-type'], 'Point'],
    paint: { 'circle-color': paper, 'circle-stroke-color': focus, 'circle-stroke-width': 2.5, 'circle-radius': 5 },
  });
  for (const l of LAYERS.filter((x) => x.live)) {
    const vis = state.layers.has(l.id) ? 'visible' : 'none';
    source('live-' + l.id, { type: 'geojson', data: EMPTY });
    if (l.line) {
      add(
        {
          id: 'live-' + l.id,
          type: 'line',
          source: 'live-' + l.id,
          minzoom: l.min,
          layout: { visibility: vis, 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': ['to-color', ['get', 'color']], 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1.6, 16, 4] },
        },
        'sales',
      );
      continue;
    }
    add({
      id: 'live-' + l.id,
      type: 'circle',
      source: 'live-' + l.id,
      minzoom: l.min,
      layout: { visibility: vis },
      paint: {
        'circle-color': ['to-color', ['get', 'color']],
        'circle-radius': 9.5,
        'circle-stroke-color': '#fff',
        'circle-stroke-width': 1.5,
      },
    });
    add({
      id: `live-${l.id}-txt`,
      type: 'symbol',
      source: 'live-' + l.id,
      minzoom: l.min,
      layout: {
        visibility: vis,
        'text-field': ['get', 'text'],
        'text-font': ['Source Sans Pro Bold'],
        'text-size': 13,
        'text-allow-overlap': true,
        'text-ignore-placement': true,
      },
      paint: { 'text-color': ['to-color', ['get', 'ink']] },
    });
  }
  add({
    id: 'hover',
    type: 'circle',
    source: 'sales',
    filter: ['==', ['get', 'parcel'], ''],
    paint: { 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': focus, 'circle-stroke-width': 4, 'circle-radius': 14 },
  });
  add({
    id: 'target',
    type: 'circle',
    source: 'target',
    paint: { 'circle-color': focus, 'circle-stroke-color': '#fff', 'circle-stroke-width': 3, 'circle-radius': 9 },
  });
  return style;
}

let trip = null; // zone accessible en 15 minutes, demandée dans la fiche d'une parcelle
document.addEventListener('trajet', ({ detail }) => {
  trip = detail && { type: 'Feature', geometry: detail, properties: {} };
  map.getSource('trajet')?.setData(trip || EMPTY);
  if (!trip) return;
  const [w, s, e, n] = boxOf(detail.coordinates);
  openSheet(false);
  map.fitBounds(
    [
      [w, s],
      [e, n],
    ],
    { padding: 40, maxZoom: 15 },
  );
});
export function drawTarget() {
  const p = state.tab === 'estimer' && state.est.point;
  map.getSource('target')?.setData(p ? { type: 'Feature', geometry: { type: 'Point', coordinates: p }, properties: {} } : EMPTY);
}
export function drawZone() {
  const pts = state.drawing || [],
    ring = state.zone;
  const features = ring
    ? [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[...ring, ring[0]]] } }]
    : pts.map((p) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: p } }));
  if (!ring && pts.length > 1) features.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: pts } });
  map.getSource('zone')?.setData({ type: 'FeatureCollection', features });
}

let styleRun = 0;
export async function setBase() {
  const run = ++styleRun,
    style = await basemap(dark());
  if (run !== styleRun) return;
  natDone = {};
  const chosen = () => [...state.layers, state.sat, state.parcel].join(),
    before = chosen();
  map.setStyle(dress(style), { diff: false });
  map.once('style.load', () => {
    if (chosen() !== before) return setBase(); // une couche ou une parcelle a été choisie pendant la préparation
    drawZone();
    drawTarget();
    drawSales();
    paintNational();
    shadePrices();
    loadLive();
  });
}

function pickAt(point) {
  const pad = 5,
    box = [
      [point.x - pad, point.y - pad],
      [point.x + pad, point.y + pad],
    ];
  const near = map.queryRenderedFeatures(box, { layers: ['sales'] });
  if (!near.length) return null;
  const d = (f) => {
    const p = map.project(f.geometry.coordinates);
    return Math.hypot(p.x - point.x, p.y - point.y);
  };
  return near.sort((a, b) => d(a) - d(b))[0];
}
function areaAt(point) {
  const layers = map.getZoom() < 8 ? ['dep-fill'] : ['arr-fill', 'com-fill'];
  const fs = map.queryRenderedFeatures(point, { layers });
  return fs.find((f) => f.layer.id === 'arr-fill') || fs[0];
}
export function onMove(e) {
  if (!map.getLayer('target') || state.drawing || state.picking) return untip();
  const { clientX: x, clientY: y } = e.originalEvent,
    live = liveAt(e.point);
  if (live) {
    const p = live.properties;
    map.getCanvas().style.cursor = 'pointer';
    return tip(x, y, p.title, p.line1, p.line2);
  }
  if (isLocal()) {
    const f = pickAt(e.point);
    const parcel = !f && map.getZoom() >= 15 && map.queryRenderedFeatures(e.point, { layers: ['pci-fill'] })[0];
    map.getCanvas().style.cursor = f || parcel ? 'pointer' : '';
    if (!f) return untip();
    const { n, med, parcel: id } = f.properties;
    const one = n === 1 && filtered.find((s) => s.parcel === id);
    if (one)
      tip(
        x,
        y,
        eur(one.price),
        [KIND_LABEL[one.kind], one.area ? m2(one.area) : '', one.ppm2 ? eurm2(one.ppm2) : ''].filter(Boolean).join(', '),
        day(one.date),
      );
    else tip(x, y, plural(n, 'vente') + ' sur cette parcelle', med ? `Médiane : ${eurm2(med)}` : '');
  } else {
    const f = areaAt(e.point);
    map.getCanvas().style.cursor = f ? 'pointer' : '';
    if (!f) return untip();
    const key = map.getZoom() < 8 ? 'dep' : 'com',
      id = f.properties.code_insee,
      v = areaValue(key, id),
      trend = family() === 'e',
      n = v !== null && (trend ? stats.evo[key][id][2] : !themed() && stats[key][id][natMetric() + 3]);
    tip(
      x,
      y,
      f.properties.nom_officiel,
      v !== null
        ? `${showValue(v, key, id)}${themed() && !trend && key === 'dep' ? ' en moyenne' : ''}`
        : stats
          ? trend
            ? 'Trop peu de ventes pour conclure'
            : 'Donnée non publiée'
          : '',
      n ? plural(n, 'vente') : '',
    );
  }
}
export function onClick(e) {
  if (!map.getLayer('target')) return;
  const p = [e.lngLat.lng, e.lngLat.lat];
  if (state.drawing) return addVertex(p, e.point);
  if (state.picking) {
    stopPick();
    state.est.point = p;
    state.est.label = 'Point choisi sur la carte';
    drawTarget();
    return runEstimate();
  }
  const live = liveAt(e.point);
  if (live) return onMove(e);
  untip();
  if (!isLocal()) {
    const f = areaAt(e.point);
    if (f) map.flyTo({ center: p, zoom: map.getZoom() < 8 ? 8.8 : 12.8 });
    return;
  }
  const f = pickAt(e.point),
    poly = map.getZoom() >= 15 && map.queryRenderedFeatures(e.point, { layers: ['pci-fill'] })[0];
  if (!$('layers').hidden && phone()) return closeLayers();
  if (f) selectParcel(f.properties.parcel, null, f.geometry.coordinates.slice());
  else if (poly) selectParcel(poly.properties.idu, poly.properties, p);
  else if (state.parcel) selectParcel(null);
  // Sur téléphone, la parcelle touchée ne doit pas finir cachée sous la fiche.
  if (state.parcel && e.point.y > map.getContainer().clientHeight - hidden() - 50) map.easeTo({ center: p, offset: [0, -hidden() / 2] });
}
const touch = () => matchMedia('(pointer: coarse)').matches;
export const tap = () => (touch() ? 'Touchez' : 'Cliquez sur');
export const phone = () => matchMedia('(max-width: 760px)').matches;
/** Hauteur de carte cachée par le panneau, sur téléphone. */
export const hidden = () => (phone() && $('panel').dataset.snap === 'half' ? innerHeight * 0.56 - 112 : 0);
export function selectParcel(id, info, at, fromHistory) {
  const opening = id && !state.parcel,
    closing = !id && state.parcel;
  if (opening) {
    state.scroll = $('panel').scrollTop;
    state.origin = null;
  }
  // Fermer la fiche revient à l'étape précédente, pour ne pas empiler l'historique.
  if (closing && !fromHistory && history.state?.fiche) {
    state.back = true;
    history.back();
  }
  if (id !== state.parcel && trip) document.dispatchEvent(new CustomEvent('trajet', { detail: null })); // la zone de 15 minutes appartient à une parcelle
  state.parcel = id;
  state.parcelInfo = info || null;
  state.parcelAt = at || null;
  if (map.getLayer('pci-sel')) map.setFilter('pci-sel', ['==', ['get', 'idu'], id || '']);
  if (id) {
    loadParcel();
    openSheet(true);
  }
  // On retrouve la liste et le cadre d'où l'on venait.
  if (closing) {
    state.restore = { at: state.scroll, id: closing };
    if (state.origin) map.jumpTo(state.origin);
    state.origin = null;
  }
  render(true);
  if (opening) $('view').querySelector('.back')?.focus({ preventScroll: true });
  if (!closing || !state.back) writeHash(opening);
}
addEventListener('popstate', () => {
  if (state.back) {
    state.back = false;
    return writeHash();
  }
  const p = new URLSearchParams(location.hash.slice(1)),
    id = p.get('p'),
    closing = !id && state.parcel,
    at = readPosition(p.get('c'));
  if (id !== state.parcel) selectParcel(id, null, null, true);
  if (!closing && at) map.jumpTo(at);
});
export function highlight(parcel) {
  if (map.getLayer('hover')) map.setFilter('hover', ['==', ['get', 'parcel'], parcel || '']);
}

/* ---------- Zone dessinée ---------- */
function addVertex(p, px) {
  const first = state.drawing[0] && map.project(state.drawing[0]);
  if (state.drawing.length >= 3 && Math.hypot(first.x - px.x, first.y - px.y) < 14) return closeZone();
  state.drawing.push(p);
  drawZone();
  drawHint();
}
export function drawHint() {
  if (state.drawing.length < 3) status(tap() + ' la carte pour placer les coins de la zone.', 'Annuler', stopDraw);
  else status((touch() ? 'Touchez à nouveau' : 'Recliquez sur') + ' le premier point pour fermer la zone.', 'Terminer', closeZone);
}
function closeZone() {
  state.zone = readZone(writeZone(state.drawing)) || state.drawing; // arrondie comme dans l'adresse : le lien partagé rend les mêmes ventes
  stopDraw();
  state.shown = 40;
  render(true);
  openSheet(true);
  writeHash();
  loadVisible();
}
export function eraseZone() {
  state.zone = null;
  drawZone();
  writeHash();
  loadVisible();
  render();
}
export function stopDraw() {
  state.drawing = null;
  map.doubleClickZoom.enable();
  map.getCanvas().style.cursor = '';
  drawZone();
  status(null);
  syncTools();
}
/** Fin du placement d'un bien sur la carte, choisi ou abandonné. */
export function stopPick() {
  if (!state.picking) return;
  state.picking = false;
  map.getCanvas().style.cursor = '';
  status(null);
}
export function syncTools() {
  $('t-draw').setAttribute('aria-pressed', !!state.drawing);
  $('t-draw').textContent = state.zone ? 'Effacer la zone' : 'Dessiner une zone';
  const n = state.layers.size + (state.sat ? 1 : 0);
  $('t-layers').textContent = n ? `Couches (${n})` : 'Couches';
}
