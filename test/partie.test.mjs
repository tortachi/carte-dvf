import test from 'node:test';
import assert from 'node:assert/strict';
import { draw, points, priceAt, replay, ROUNDS, TOP, word } from '../js/partie.js';

const town = (i, dep, people, lon = 1) => [`V${i}`, String(dep * 1000 + 10000 + i), dep, 2000, 150, null, people, lon, 45];
const rows = Array.from({ length: 40 }, (_, i) => town(i, i % 8, i < 20 ? 30000 : 500));

test('tirage : cinq communes différentes, de départements différents, de la taille choisie', () => {
  for (let k = 0; k < 30; k++) {
    const d = draw(rows, 'connues');
    assert.equal(new Set(d.map((c) => c[1])).size, ROUNDS);
    assert.equal(new Set(d.map((c) => c[2])).size, ROUNDS);
    assert.ok(d.every((c) => c[6] >= 20000));
  }
  const one = rows.map((c) => [c[0], c[1], 0, 2000, 150, null, null, 1, 45]);
  assert.equal(draw(one, 'connues').length, ROUNDS); // un seul département, population inconnue : on joue quand même
  const far = [...Array(6)].map((_, i) => ['X', `9740${i}`, i, 2000, 150, null, 50000, 55, -21]);
  assert.ok(draw([...rows, ...far], 'connues').every((c) => !c[1].startsWith('97')));
});
test('curseur : de 500 à 16 000 €, par crans de même pourcentage', () => {
  assert.deepEqual([priceAt(0), priceAt(100)], [500, 16000]);
  for (let x = 1; x <= 100; x++) assert.ok(priceAt(x) > priceAt(x - 1) && priceAt(x) / priceAt(x - 1) < 1.06);
});
test('points : le maximum est atteignable, une erreur compte autant dans les deux sens', () => {
  assert.equal(points(3000, 3000), TOP);
  assert.equal(points(3050, 3000), TOP);
  assert.equal(points(6000, 3000), points(1500, 3000));
  assert.ok(points(3300, 3000) > 750 && points(6000, 3000) < 200);
  for (let p = 600; p < 15000; p += 37) assert.ok(Math.max(...Array.from({ length: 101 }, (_, x) => points(priceAt(x), p))) === TOP);
  assert.deepEqual([1000, 800, 600, 300, 0].map(word), ['En plein dans le mille', 'Très proche', 'Pas loin', 'À côté', 'Très loin']);
});
test('défi : mêmes communes dans le même ordre, sinon une nouvelle partie', () => {
  const d = rows.slice(3, 8);
  assert.deepEqual(replay(rows, d.map((c) => c[1]).join('.')), d); // prettier-ignore
  for (const bad of [null, '', '1.2', d.map(() => d[0][1]).join('.'), '10003.11004.12005.13006.99999'])
    assert.equal(replay(rows, bad), null);
});
