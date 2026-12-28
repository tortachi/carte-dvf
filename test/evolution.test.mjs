import test from 'node:test';
import assert from 'node:assert/strict';
import { evolution, lastMonth } from '../js/core.js';
import { trendClass } from '../js/indicators.js';

// n ventes par an, réparties sur l'année, prix étalés de ± spread autour de base.
const year = (y, n, base, kind = 'maison', spread = 0.1) =>
  Array.from({ length: n }, (_, i) => ({
    date: `${y}-${String((i % 12) + 1).padStart(2, '0')}-15`,
    kind,
    ppm2: base * (1 + spread * ((i / (n - 1)) * 2 - 1)),
  }));
const four = (n, before, now, ...o) =>
  [2022, 2023].flatMap((y) => year(y, n, before, ...o)).concat([2024, 2025].flatMap((y) => year(y, n, now, ...o)));

test('évolution : hausse nette et volumes', () => {
  const e = evolution(four(50, 2000, 2200));
  assert.ok(Math.abs(e.change - 0.1) < 0.002);
  assert.ok(e.net);
  assert.deepEqual([e.now, e.before], [100, 100]);
});
test('évolution : un écart que le hasard explique est neutre', () =>
  assert.equal(evolution(four(40, 2000, 2020, 'maison', 0.25)).net, false));
test('évolution : trop peu de ventes ou prix trop dispersés, pas de conclusion', () => {
  assert.equal(evolution(four(4, 2000, 2200)), null);
  assert.equal(evolution(four(12, 2000, 2200, 'maison', 0.8)), null);
  assert.equal(evolution([]), null);
});
test('évolution : vendre plus d’appartements chers ne fait pas monter les prix', () => {
  const s = [2022, 2023]
    .flatMap((y) => [...year(y, 90, 2000), ...year(y, 10, 4000, 'appartement')])
    .concat([2024, 2025].flatMap((y) => [...year(y, 10, 2000), ...year(y, 90, 4000, 'appartement')]));
  assert.ok(Math.abs(evolution(s).change) < 0.01);
});
test('évolution : la période suit la dernière publication', () => {
  assert.equal(lastMonth([{ date: '2025-06-03' }, { date: '2024-12-30' }]), '2025-06-31');
  const e = evolution(four(48, 2000, 2200), '2025-06-31');
  assert.deepEqual([e.now, e.before], [96, 72]);
});
test('évolution : classes de couleur', () =>
  assert.deepEqual(
    [
      [-5, 1],
      [-1, 1],
      [9, 0],
      [1, 1],
      [5, 1],
    ].map(trendClass),
    [0, 1, 2, 3, 4],
  ));
