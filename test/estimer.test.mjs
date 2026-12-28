import test from 'node:test';
import assert from 'node:assert/strict';
import { estimate, solve, weightedQuantile } from '../js/estimer.js';

const here = { kind: 'maison', area: 100, rooms: 4, land: 400, lon: -1.12, lat: 45.51 };
/** Ventes régulières autour du bien ; « price » donne le prix au m² de chacune. */
const sales = (n, make) =>
  Array.from({ length: n }, (_, i) => {
    const s = {
      id: `v${i}`,
      date: '2024-06-01',
      nature: 'Vente',
      kind: 'maison',
      area: 100,
      rooms: 4,
      land: 400,
      note: null,
      lon: -1.12 + (i % 7) * 0.0004,
      lat: 45.51 + (i % 5) * 0.0004,
      items: [{}],
      ppm2: 3000,
      ...make(i),
    };
    return { ...s, price: s.ppm2 * s.area };
  });
const close = (a, b, part) => assert.ok(Math.abs(a / b - 1) < part, `${a} au lieu de ${b}`);

test('estimation : outils de calcul', () => {
  const l = [1, 2, 3, 4].map((v) => ({ v, w: 1 }));
  assert.equal(weightedQuantile(l, 0.5), 2);
  assert.equal(weightedQuantile([...l, { v: 9, w: 100 }], 0.5), 9);
  const [x, y] = solve(
    [
      [2, 1],
      [1, 3],
    ],
    [5, 10],
  );
  close(x, 1, 1e-9);
  close(y, 3, 1e-9);
});
test('estimation : prix réguliers retrouvés, fourchette jamais nulle', () => {
  const e = estimate(
    sales(40, () => ({})),
    here,
  );
  close(e.ppm2, 3000, 0.001);
  assert.ok(e.low < e.mid && e.mid < e.high && e.confidence === 'bonne' && e.error > 0);
});
test('estimation : un petit bien voisin, plus cher au m², est ramené à la surface demandée', () => {
  // Prix au m² qui baisse avec la surface, et seulement des biens plus petits que celui demandé.
  const e = estimate(
    sales(200, (i) => {
      const area = 55 + (i % 40);
      return { area, ppm2: 3000 * (area / 100) ** -0.35 };
    }),
    here,
  );
  close(e.ppm2, 3000, 0.03);
});
test('estimation : une hausse locale est suivie', () => {
  const e = estimate(
    sales(300, (i) => ({ date: `${2021 + (i % 4)}-06-01`, ppm2: 2400 * 1.08 ** (i % 4) })),
    here,
  );
  close(e.ppm2, 2400 * 1.08 ** 3, 0.04);
});
test('estimation : quelques prix aberrants ne changent rien', () => {
  const e = estimate(
    sales(60, (i) => (i % 10 ? {} : { ppm2: 12000 })),
    here,
  );
  close(e.ppm2, 3000, 0.02);
});
test('estimation : des prix très dispersés donnent une fourchette large et une fiabilité faible', () => {
  const e = estimate(
    sales(60, (i) => ({ ppm2: i % 2 ? 1800 : 4800 })),
    here,
  );
  assert.equal(e.confidence, 'faible');
  assert.ok(e.high / e.low > 2);
});
test('estimation : trop peu de ventes, ou d’un autre type', () => {
  const few = estimate(
    sales(4, () => ({})),
    here,
  );
  assert.deepEqual([few.ok, few.count], [false, 4]);
  assert.equal(
    estimate(
      sales(40, () => ({})),
      { ...here, kind: 'appartement' },
    ).ok,
    false,
  );
});
