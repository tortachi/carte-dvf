import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byZones, fifths, frame, readPlan, regionOf, steps, within as reach, writePlan, zoneUrl } from '../js/navette.js';

const within = (towns, works, q) => reach(towns, works.map(byZones), q); // prettier-ignore
const square = (x, y, r) => ({ type: 'Polygon', coordinates: [[[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r], [x - r, y - r]]] }); // prettier-ignore
const town = (name, x, y, all, house = null) => [name, name, 0, x, y, all, house, null];
test('trajet : communes à portée des deux lieux de travail', () => {
  const towns = [town('près', 0, 0, [2000, 1]), town('milieu', 0.5, 0, [1500, 0], [1000, 1]), town('loin', 3, 0, [900, 1]), town('sans prix', 0, 0, null), town('sans lieu', null, null, [1, 1])], // prettier-ignore
    a = [[15, square(0, 0, 0.2)], [30, square(0, 0, 1)]], // prettier-ignore
    b = [[20, square(1, 0, 0.6)]];
  assert.deepEqual(within(towns, [a]).map((r) => [r.c[0], r.times, r.ppm2, r.recent]), [['près', [15], 2000, true], ['milieu', [30], 1500, false]]); // prettier-ignore
  assert.deepEqual(within(towns, [a, b]).map((r) => [r.c[0], r.times]), [['milieu', [30, 20]]]); // prettier-ignore
  assert.deepEqual(within(towns, [a], { type: 'maison', budget: 100000 }).map((r) => [r.c[0], r.surface]), [['milieu', 100]]); // prettier-ignore
  // Un trou dans la zone, et une zone en plusieurs morceaux.
  const holed = { type: 'MultiPolygon', coordinates: [[square(0, 0, 1).coordinates[0], square(0, 0, 0.2).coordinates[0]], square(3, 0, 0.5).coordinates] }; // prettier-ignore
  assert.deepEqual(within(towns, [[[30, holed]]]).map((r) => r.c[0]), ['milieu', 'loin']); // prettier-ignore
  assert.deepEqual(frame(holed), [-1, -1, 3.5, 1]);
});
test('trajet : paliers, parts de prix et adresse du service', () => {
  assert.deepEqual([steps(15), steps(90)], [[5, 10, 15], [30, 60, 90]]); // prettier-ignore
  assert.deepEqual(fifths([10, 20, 30, 40, 50].map((ppm2) => ({ ppm2 }))), [20, 30, 40, 50]);
  assert.deepEqual(fifths([{ ppm2: 7 }, { ppm2: 7 }]), [7]);
  assert.match(
    zoneUrl({ at: [-0.5, 44.8], mode: 'pied' }, 10),
    /point=-0\.50000,44\.80000&.*costValue=10&.*profile=pedestrian&direction=arrival/,
  );
});
test('trajet : l’adresse de la page garde la recherche', () => {
  const plan = { works: [{ at: [-0.5, 44.8], min: 45, mode: 'voiture', name: 'Rue X, Bordeaux' }, null], type: 'maison', budget: 200000, order: 'trajet' }; // prettier-ignore
  assert.deepEqual(readPlan(writePlan(plan)), plan);
  assert.deepEqual(readPlan('#a=1,2,33,voiture&b=1,2,30,constructor&type=toString&budget=5&tri=x'), { works: [null, null], type: 'logement', budget: 0, order: 'prix' }); // prettier-ignore
});
test('trajet : régions couvertes par les horaires, et trajets mêlés', () => {
  const idf = { id: 'idf', deps: ['75', '78'] },
    reunion = { id: 'reu', deps: ['974'] },
    towns = [['Paris 4e', '75104', 0, 2.35, 48.85], ['Bordeaux', '33063', 0, -0.57, 44.84], ['Sans lieu', '78000', 0, null, null], ['Saint-Denis', '97411', 0, 55.45, -20.88]], // prettier-ignore
    where = (at) => regionOf([idf, reunion], at, towns);
  assert.equal(where([2.36, 48.86]), idf);
  assert.equal(where([-0.57, 44.84]), null); // région sans horaires
  assert.equal(where([55.4, -20.9]), reunion);
  assert.equal(where([5, 40]), null); // en mer
  const found = reach([town('a', 0, 0, [2000, 1]), town('b', 1, 0, [3000, 1])], [byZones([[30, square(0, 0, 2)]]), (c) => (c[0] === 'a' ? { min: 41, lines: ['RER B'] } : null)]); // prettier-ignore
  assert.deepEqual(found.map((r) => [r.c[0], r.times, r.trips[1].lines]), [['a', [30, 41], ['RER B']]]); // prettier-ignore
});
