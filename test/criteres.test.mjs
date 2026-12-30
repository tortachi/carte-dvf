import test from 'node:test';
import assert from 'node:assert/strict';
import { CHECKS, COLUMNS, search } from '../js/criteres.js';
import { criteria } from '../scripts/explorer.mjs';

const town = (name, lon, ppm2) => [name, name, 0, lon, 45, [ppm2, 1, 50], null, null],
  towns = [town('Port', 0, 2000), town('Mont', 1, 1000), town('Ville', 0.1, 4000), town('Vide', 0.2, 1000)],
  data = {
    cols: { pop: [900, 300, 90000, null], mer: [0, 120, 10, null], mont: [0, 1, 0, 0], ecole: [1, 0, 30, null], pm25: [6, 5, 11, null] },
    france: { pm25: 8 },
  },
  base = { budget: 200000, surface: 60, type: 'logement', rayon: 50, mer: '', gens: '', avec: [] },
  names = (q, from) => search(towns, data, { ...base, ...q }, from).found.map(({ c }) => c[0]);
test('trouver ma commune : chaque critère, seul puis ensemble', () => {
  assert.deepEqual(names({}), ['Port', 'Mont', 'Vide']);
  assert.deepEqual(names({ budget: 240000 }), ['Port', 'Mont', 'Ville', 'Vide']);
  assert.deepEqual(names({ mer: '0' }), ['Port']);
  assert.deepEqual(names({ gens: 'village' }), ['Port', 'Mont']);
  assert.deepEqual(names({ avec: ['air'] }), ['Port', 'Mont']);
  assert.deepEqual(names({ avec: ['ecole', 'air'] }), ['Port']);
  assert.deepEqual(names({ avec: ['montagne'], mer: '0' }), []);
  assert.deepEqual(names({}, towns[0]), ['Port', 'Vide'], 'à 50 km de Port');
  assert.deepEqual(names({ type: 'maison' }), [], 'sans prix de maison, rien n’est promis');
});
test('trouver ma commune : dit quel critère écarte le plus de communes', () => {
  const { found, without } = search(towns, data, { ...base, mer: '0' });
  assert.equal(found.length, 1);
  assert.deepEqual(
    without.map(([k, , n]) => [k, n]),
    [['mer', 2]],
  );
});
test('trouver ma commune : ni la sécurité ni la situation des habitants ne servent à trier', () => {
  for (const k of ['camb', 'vols', 'viol', 'degr', 'vehi', 'pauv', 'chom', 'hlm', 'rev']) assert.ok(!COLUMNS.includes(k), k);
  for (const [col] of Object.values(CHECKS)) assert.ok(COLUMNS.includes(col), col);
});
test('trouver ma commune : colonnes dans l’ordre des communes, vides sans indicateurs', () => {
  const values = { mer: { a: 0, b: 12 }, mont: { b: 1 }, pm25: { a: 7.123 } },
    indic = { has: (k) => k in values, value: (k, c) => values[k][c] ?? null, france: () => 8 };
  assert.deepEqual(criteria(['b', 'a'], indic), { cols: { mer: [12, 0], mont: [1, 0], pm25: [null, 7.1] }, france: { pm25: 8 } });
  assert.deepEqual(criteria(['a'], null), { cols: {}, france: { pm25: null } });
});
