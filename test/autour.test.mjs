import test from 'node:test';
import assert from 'node:assert/strict';
import { around, crashes, crops, lowEmission, slope, surface, toLine } from '../js/autour.js';
import { grouped } from '../js/indicators.js';
import { lane, wasteland, worst, zones } from '../scripts/build-autour.mjs';
import { climates } from '../scripts/climat.mjs';
import { thin } from '../scripts/editions.mjs';

const square = (x, y, d) => ({
  type: 'Polygon',
  coordinates: [
    [
      [x, y],
      [x + d, y],
      [x + d, y + d],
      [x, y + d],
      [x, y],
    ],
  ],
});
test('accidents : gravité la plus forte, et seulement les plus proches', () => {
  assert.deepEqual([worst([1, 4]), worst([4, 3]), worst([3, 2, 1])], [0, 1, 2]);
  assert.deepEqual(
    crashes(
      [
        [0, 45, 2024, 0],
        [0.001, 45, 2023, 2],
        [0.01, 45, 2023, 2],
      ],
      [0, 45],
    ),
    [1, 0, 1],
  );
});
test('piste cyclable : distance au tracé et non à ses extrémités', () => {
  assert.ok(Math.abs(toLine([0, 45.001], [-0.01, 45, 0.01, 45]) - 110.5) < 1);
  assert.equal(toLine([0, 45], [0, 45, 0, 45]), 0);
  assert.deepEqual(
    [
      lane('AUCUN', 'PISTE CYCLABLE'),
      lane('BANDE CYCLABLE'),
      lane('DOUBLE SENS CYCLABLE NON MATERIALISE', 'AUTRE'),
      lane('BANDE CYCLABLE', 'VOIE VERTE'),
    ],
    [1, 2, 0, 1],
  );
});
test('pente : 3 m de dénivelé sur 30 m font 10 %', () => {
  assert.equal(around([0, 45]).length, 4);
  assert.ok(Math.abs(slope([0, 3, 0, 0]) - 10) < 1e-9);
  assert.equal(slope([0, 0, -99999, 0]), null);
});
test('zones à faibles émissions : seulement celles en vigueur ici, ce jour', () => {
  const f = (debut, fin, vp) => ({ geometry: square(0, 45, 1), properties: { date_debut: debut, date_fin: fin, vp_critair: vp } });
  const list = zones(
    [f('2023-01-01', '2024-01-01', 'V5'), f('2024-01-01', null, 'V4'), f('2030-01-01', null, 'V2'), f('2020-01-01', null, 'NC')],
    '2026-12-27',
  );
  assert.equal(list.length, 3);
  assert.deepEqual(
    lowEmission(list, [0.5, 45.5], '2026-12-27').map((x) => x.properties.vp),
    [4, 6],
  );
  assert.equal(lowEmission(list, [2, 45.5], '2026-12-27').length, 0);
});
test('friches : reconverties et potentielles écartées, propriétaire jamais repris', () => {
  const r = {
    geompoint: 'POINT (1.5 45.2)',
    site_statut: 'friche avec projet',
    site_type: 'friche industrielle',
    unite_fonciere_surface: '2469',
    sol_pollution_existe: 'pollution avérée',
    proprio_nom: 'DUPONT JEANNE',
  };
  assert.deepEqual(wasteland(r), [
    'friche',
    1.5,
    45.2,
    'Friche industrielle',
    'projet en cours, terrain de 2\u00a0469\u00a0m², sol pollué',
  ]);
  assert.equal(wasteland({ ...r, site_statut: 'friche reconvertie' }), null);
  assert.equal(wasteland({ ...r, geompoint: 'NA' }), null);
});
test('cultures, surface, simplification et rubriques', () => {
  assert.deepEqual(
    crops([
      { code_group: '21', surf_parc: 1 },
      { code_group: '18', surf_parc: 5 },
      { code_group: '19', surf_parc: 1 },
    ]),
    ['prairie', 'vigne'],
  );
  assert.ok(Math.abs(surface(square(0, 45, 0.01)) - 0.87) < 0.01);
  assert.deepEqual(
    thin([
      [0, 0],
      [1, 0.000001],
      [2, 0],
    ]),
    [
      [0, 0],
      [2, 0],
    ],
  );
  assert.deepEqual(
    grouped([
      { group: 'a', v: 1 },
      { group: 'b', v: 2 },
      { group: 'a', v: 3 },
    ]).map(([g, l]) => [g, l.length]),
    [
      ['a', 2],
      ['b', 1],
    ],
  );
});
test('climat : l’altitude compte, et une station incomplète est écartée', () => {
  const st = (alt, lat, t, n = 10) => ({
    lon: 6,
    lat,
    alt,
    v: [50, t + 5, t - 5, 1, 2].map((x) => Array.from({ length: 12 }, () => new Array(n).fill(x))),
  });
  const list = [st(200, 45.01, 14), st(900, 45.15, 9), st(890, 45.001, 30, 3)];
  const c = climates(list, [
    ['A', 6, 45, 880],
    ['B', 6, 45, 210],
    ['C', 6, 45, 2500],
    ['D', 6, 50, 200],
  ]);
  assert.deepEqual(c.temp, { A: 9, B: 14 });
  assert.equal(c.chaud.A, 12);
  assert.equal(c.pluie.A, 600);
});
