import test from 'node:test';
import assert from 'node:assert/strict';
import { area, facts, place, ranked, ranking, sizeOf } from '../js/decouvrir.js';
import { outline, townRows } from '../scripts/explorer.mjs';

test('budget : surface au prix médian, sauf si le type de bien se vend trop peu', () => {
  const row = [2000, 1600, 4000, 500, 420, 80];
  assert.equal(area(row, 200000, 'tous'), 100);
  assert.equal(area(row, 200000, 'maison'), 125);
  assert.equal(area(row, 200000, 'appartement'), null);
  assert.equal(area(undefined, 200000, 'tous'), null);
  assert.deepEqual([0, 29, 30, 79, 80, 120, 600].map(sizeOf), [0, 0, 1, 2, 3, 4, 4]);
});
test('classements : hausses, baisses, prix, lieu et taille', () => {
  const rows = [
    ['A', '01001', 0, 3000, 100, 5, 20000],
    ['B', '01002', 0, 1000, 100, -4, 900],
    ['C', '02001', 1, 2000, 100, null, null],
    ['D', '02002', 1, 9000, 100, 12, 60000],
  ];
  const names = (o) => ranking(rows, o).map((c) => c[0]).join(''); // prettier-ignore
  assert.equal(names({ tri: 'hausse' }), 'DA');
  assert.equal(names({ tri: 'baisse' }), 'B');
  assert.equal(names({ tri: 'cher' }), 'DACB');
  assert.equal(names({ tri: 'abordable', dep: 1 }), 'CD');
  assert.equal(names({ tri: 'cher', min: 10000 }), 'DA'); // population inconnue : écartée dès qu'on demande une taille
});
test('faits marquants : les écarts les plus forts, sans sujet délicat', () => {
  assert.deepEqual(place(5, [1, 5, 5, 9]), { below: 0.25, above: 0.25 });
  assert.match(ranked({ below: 1, above: 0 }), /la plus élevée/);
  assert.match(ranked({ below: 0.999, above: 0 }), /plus élevée que dans 99\u00a0%/);
  assert.match(ranked({ below: 0, above: 0.8 }), /plus basse que dans 80\u00a0%/);
  const com = Object.fromEntries(
    Array.from({ length: 30 }, (_, i) => [`330${10 + i}`, { sec: i, fibre: 90, temp: i % 7, chom: i, camb: i }]),
  );
  const ind = { com, has: (k) => ['sec', 'fibre', 'temp', 'chom', 'camb'].includes(k), value: (k, c) => com[c][k] ?? null };
  const f = facts(ind, '33039');
  assert.deepEqual(f.map((x) => x.label), ['Résidences secondaires', 'Température moyenne', 'Accès à la fibre']); // prettier-ignore
  assert.match(f[0].where, /la plus élevée/);
  assert.deepEqual(facts({ ...ind, com: { 33039: com[33039] } }, '33039'), []); // trop peu de voisines pour comparer
});
test('carte simplifiée : métropole seulement, tracés fermés dans le cadre', () => {
  const f = (code_insee, x, y) => ({
    properties: { code_insee, nom_officiel: 'X' },
    geometry: { type: 'Polygon', coordinates: [[[x, y], [x + 1, y], [x + 1, y - 1], [x, y - 1], [x, y]]] }, // prettier-ignore
  });
  const m = outline({ features: [f('33', -1, 45), f('974', 55, -21)] });
  assert.deepEqual(Object.keys(m.deps), ['33']);
  assert.match(m.deps[33][1], /^M\d+ \d+l[-\d ]+z$/);
  assert.ok(m.deps[33][2] < m.w && m.deps[33][3] < m.h);
});
test('liste des communes : jamais sous 100 ventes, évolution seulement si elle est nette', () => {
  const c = (o) => ({ name: 'X', code: '33001', dep: '33', n: 150, all: 2000.4, recent: null, nRecent: 3, lon: -1.23456, lat: 45.1, evo: null, ...o }); // prettier-ignore
  const rows = townRows([c(), c({ n: 99 }), c({ recent: 2100, nRecent: 40, evo: { net: true, change: 0.0512 } }), c({ evo: { net: false, change: 0.3 } })], () => 0, () => 7); // prettier-ignore
  assert.deepEqual(rows[0], ['X', '33001', 0, 2000, 150, null, 7, -1.235, 45.1, null]);
  assert.deepEqual([rows.length, rows[1][3], rows[1][4], rows[1][5], rows[2][5]], [3, 2100, 40, 5.1, null]);
});
