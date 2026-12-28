import test from 'node:test';
import assert from 'node:assert/strict';
import { fitted, FRANCE, WaitingMap } from '../js/attente.js';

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
