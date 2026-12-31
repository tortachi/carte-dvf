import test from 'node:test';
import assert from 'node:assert/strict';
import { banned, bridge, byYear, letting, notary, offer, rates, refinance, schedule, scheduleCsv, shares, TOOL_CHOICES, TOOL_LIMITS, TOOLS } from '../js/outils.js'; // prettier-ignore
import { loan } from '../js/pret.js';

const near = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) <= e, `${a} au lieu de ${b}`);
const P = { amount: 180000, rate: 3.5, years: 20, insurance: 0.3 };
test('échéancier : il rembourse tout, et ses intérêts sont ceux du prêt', () => {
  const l = schedule(P),
    sum = (k) => l.reduce((a, r) => a + r[k], 0),
    ref = loan({ price: P.amount, rate: 3.5, years: 20, insurance: 0.3, fees: 0 });
  assert.equal(l.length, 240);
  near(l.at(-1).owed, 0);
  near(sum('capital'), P.amount);
  near(sum('interest'), ref.interest);
  near(sum('cover'), ref.cover);
  assert.equal(byYear(l).length, 20);
  near(schedule({ amount: 1200, rate: 0, years: 1 })[0].capital, 100);
  assert.match(scheduleCsv(l).split('\n')[1], /^1;525,00;518,93;45,00;179481,07$/);
});
test('taux : à mensualité égale, un taux plus haut prête moins', () => {
  const r = rates(P);
  assert.deepEqual(r.map((x) => x.rate), [3, 3.5, 4, 4.5]); // prettier-ignore
  near(r[1].amount, P.amount);
  assert.ok(r[0].amount > r[1].amount && r[3].amount < r[2].amount);
  assert.deepEqual(rates({ ...P, rate: 0.2 }).map((x) => x.rate), [0.2, 0.7, 1.2]); // prettier-ignore
  near(offer({ ...P, costs: 500 }).cost - offer({ ...P, costs: 0 }).cost, 500);
});
test('renégocier : gain, frais et délai ; rien à gagner à taux égal', () => {
  const r = refinance({ owed: 150000, left: 15, rate: 4.2, next: 3.2, costs: 1500 });
  near(r.penalty, 3150); // six mois d'intérêts, sous le plafond de 3 %
  near(r.gain, (r.before - r.after) * 180 - 4650);
  assert.ok(r.back > 0 && r.back * (r.before - r.after) >= 4650);
  assert.equal(refinance({ owed: 150000, left: 15, rate: 3, next: 3, costs: 0 }).back, null);
});
test('relais : jamais plus que le besoin, ni que la part avancée', () => {
  const r = bridge({ need: 300000, value: 250000, debt: 50000, share: 70, rate: 4, months: 12 });
  near(r.advance, 125000);
  near(r.interest, 5000);
  near(r.rest, 175000);
  near(r.after, 75000);
  assert.equal(bridge({ need: 50000, value: 250000, debt: 0, share: 70, rate: 4, months: 12 }).advance, 50000);
  assert.equal(bridge({ need: 50000, value: 100000, debt: 90000, share: 70, rate: 4, months: 12 }).advance, 0);
});
test('acheter à deux : apport et mensualités font la part', () => {
  near(shares({ total: 200000, down: 40000, first: 40000, part: 50 }).first, 0.6);
  near(shares({ total: 200000, down: 0, first: 0, part: 50 }).first, 0.5);
  near(shares({ total: 100000, down: 100000, first: 25000, part: 50 }).first, 0.25);
});
test('notaire : taxes au taux connu, barème par tranches', () => {
  near(notary({ price: 200000, kind: 'ancien', rate: 4.5 }).taxes, 11613.3); // 5,80665 %
  near(notary({ price: 200000, kind: 'ancien', rate: 5 }).taxes, 12637); // 6,3185 %
  near(notary({ price: 200000, kind: 'neuf', rate: 5 }).taxes, 1430);
  near(notary({ price: 200000, kind: 'ancien', rate: 5 }).pay, (251.55 + 167.58 + 457.52 + 1118.6) * 1.2);
});
test('louer : rendement, reste à payer et prix maximal se répondent', () => {
  const x = { price: 100000, fees: 0.08, rent: 600, empty: 0, manage: 0, charges: 50, tax: 600, other: 0, monthly: 500, target: 5 },
    r = letting(x);
  near(r.gross, 0.072, 1e-9);
  near(r.net, 6000 / 108000, 1e-9);
  near(r.flow, 0);
  near(letting({ ...x, price: r.max }).net, 0.05, 1e-9);
  assert.equal(letting({ ...x, rent: 0 }).max, 0);
});
test('location selon la classe énergie : calendrier décalé outre-mer', () => {
  assert.deepEqual(['G', 'F', 'E', 'D', ''].map((c) => banned(c, '33063')), [2025, 2028, 2034, null, null]); // prettier-ignore
  assert.equal(banned('G', '97411'), 2028);
});
test('chaque valeur de départ des outils est permise', () => {
  for (const [k, v] of Object.entries(TOOLS))
    assert.ok(TOOL_CHOICES[k] ? TOOL_CHOICES[k].includes(v) : v >= TOOL_LIMITS[k][0] && v <= TOOL_LIMITS[k][1], k);
});
