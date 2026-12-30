import test from 'node:test';
import assert from 'node:assert/strict';
import { fitted, FRANCE, margins, WaitingMap } from '../js/attente.js';

const box = { clientWidth: 800, clientHeight: 600 };
test('carte d’attente : part de l’adresse, ou de la France entière', () => {
  const m = new WaitingMap(box, { center: [2.3, 48.85], zoom: 17 }, () => {});
  assert.deepEqual([m.getZoom(), m.getCenter()], [17, { lng: 2.3, lat: 48.85 }]);
  const b = m.getBounds();
  assert.ok(b.getWest() < 2.3 && b.getEast() > 2.3 && b.getSouth() < 48.85 && b.getNorth() > 48.85);
  const f = new WaitingMap(box, null, () => {});
  assert.ok(f.getZoom() >= 4 && f.getZoom() < 6 && !f.moved);
});
test('carte d’attente : un déplacement prévient la page et sera repris', () => {
  let n = 0;
  const m = new WaitingMap(box, null, () => n++);
  m.flyTo({ center: [-1.1, 45.5], zoom: 30, speed: 2 });
  assert.deepEqual([m.center, m.zoom, m.moved, n], [[-1.1, 45.5], 19.5, true, 1]);
  m.easeTo({ zoom: 12 });
  assert.deepEqual([m.center, m.zoom, n], [[-1.1, 45.5], 12, 2]);
  m.fitBounds(FRANCE, { minZoom: 8 });
  assert.equal(m.zoom, 8);
});
test('carte d’attente : rien de dessiné, et aucun appel ne casse la page', () => {
  const m = new WaitingMap(box, null, () => {});
  assert.deepEqual([m.getSource('x'), m.getLayer('x'), m.queryRenderedFeatures()], [undefined, undefined, []]);
  m.doubleClickZoom.disable();
  m.getCanvas().style.cursor = 'crosshair';
  assert.equal(m.getCanvas().style.cursor, 'crosshair');
  assert.equal(m.getContainer(), box);
});
test('cadre : la marge éloigne, le centre suit la projection', () => {
  const near = fitted([[0, 40], [10, 50]], 800, 600), // prettier-ignore
    far = fitted([0, 40, 10, 50], 800, 600, { padding: 100 });
  assert.ok(far.zoom < near.zoom);
  assert.ok(near.center[1] > 45 && near.center[1] < 45.5);
});
test('France entière : sur grand écran, la Corse reste à gauche de l’échelle ; sur téléphone, toute la largeur sert', () => {
  for (const [w, hh] of [
    [880, 800],
    [1500, 900],
    [390, 844],
  ]) {
    // prettier-ignore
    const m = new WaitingMap({ clientWidth: w, clientHeight: hh }, null, () => {}),
      world = 512 * 2 ** m.zoom,
      y = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)), // projection exacte : getBounds() l'arrondit
      px = (lon) => w / 2 + ((lon - m.center[0]) / 360) * world,
      py = (lat) => hh / 2 + ((y(m.center[1]) - y(lat)) / (2 * Math.PI)) * world;
    assert.ok(px(-5.2) > -1 && px(9.6) < w - margins(w).right + 1, `${w} px : de ${px(-5.2)} à ${px(9.6)}`);
    assert.ok(py(51.1) > -1 && py(41.3) < hh + 1, `${hh} px : de ${py(51.1)} à ${py(41.3)}`);
  }
  assert.equal(margins(390).right, 0);
});
