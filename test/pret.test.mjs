import test from 'node:test';
import assert from 'node:assert/strict';
import { loan, maxPrice, reachable, EFFORT } from '../js/pret.js';

const near = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) <= e, `${a} au lieu de ${b}`);
test('prêt : mensualité connue, frais et taux nul', () => {
  near(loan({ price: 200000, years: 20, rate: 3, fees: 0 }).monthly, 1109.2, 0.01); // valeur de référence des tables d'amortissement
  const z = loan({ price: 120000, years: 10, rate: 0, fees: 0 });
  near(z.monthly, 1000);
  near(z.interest, 0);
  const r = loan({ price: 200000, down: 20000, years: 20, rate: 3.5, insurance: 0.3, fees: 0.08 });
  near(r.amount, 196000);
  near(r.cover, 196000 * 0.003 * 20);
  near(r.total, 216000 + r.interest + r.cover);
  near(r.income * EFFORT, r.monthly);
});
test('prêt : amortissement mois par mois, solde nul à la fin', () => {
  const r = loan({ price: 200000, down: 20000, years: 25, rate: 3.5, fees: 0.08 });
  let left = r.amount,
    paid = 0;
  for (let i = 0; i < 300; i++) {
    const int = (left * 3.5) / 1200;
    paid += int;
    left -= r.monthly - int;
  }
  near(left, 0, 0.01);
  near(paid, r.interest, 0.01);
});
test('prêt : apport supérieur au prix, revenus insuffisants', () => {
  const r = loan({ price: 100000, down: 150000, years: 20, rate: 3, insurance: 0.3, fees: 0.08 });
  assert.deepEqual([r.amount, r.monthly, r.interest], [0, 0, 0]);
  assert.equal(maxPrice({ income: 1000, debts: 500, years: 20, rate: 3, fees: 0 }).monthly, 0);
});
test('prix maximal : réciproque du calcul de prêt', () => {
  const t = { down: 30000, years: 25, rate: 3.4, insurance: 0.25, fees: 0.08 },
    m = maxPrice({ income: 4000, debts: 200, ...t });
  near(m.monthly, 1200);
  near(loan({ price: m.price, ...t }).monthly, 1200);
});
test('communes à portée : surface, distance, données absentes', () => {
  const c = (n, lon, v) => [n, n, 0, lon, 45, v, v, null],
    a = c('A', 0, [2000, 1, 50]),
    b = c('B', 0.1, [4000, 0, 20]),
    far = c('C', 5, [1000, 1, 90]),
    lost = c('D', null, [1000, 1, 90]);
  const find = (o) =>
    reachable([a, b, far, lost], { price: 200000, type: 'logement', area: 60, from: a, km: 50, ...o }).map((r) => [
      r.c[0],
      Math.round(r.surface),
      Math.round(r.d),
      r.recent,
    ]);
  assert.deepEqual(find(), [['A', 100, 0, true]]);
  assert.deepEqual(find({ area: 50 }), [
    ['A', 100, 0, true],
    ['B', 50, 8, false],
  ]);
  assert.deepEqual(
    find({ km: 2000 }).map((x) => x[0]),
    ['A', 'C'],
  );
  assert.deepEqual(find({ type: 'appartement' }), []);
});
