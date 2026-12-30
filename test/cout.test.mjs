import test from 'node:test';
import assert from 'node:assert/strict';
import { energyCosts, incomeLimit, monthly, rentOrBuy, zeroRate, gainTax, resale, surtax } from '../js/cout.js';

const near = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) <= e, `${a} au lieu de ${b}`);
test('coût mensuel : une énergie inconnue ne casse pas le total', () => {
  near(monthly({ credit: 1000, energy: 100, charges: 80, tax: 1200 }), 1280);
  near(monthly({ credit: 1000, energy: null, charges: 80 }), 1080);
});
const buy = { price: 200000, down: 20000, years: 20, rate: 3.5, insurance: 0.3, fees: 0.08, tax: 1200, rise: 1, savings: 2, upkeep: 0.5 };
test('louer ou acheter : cas calculable à la main', () => {
  // Tout payé comptant, sans frais, sans hausse ni placement : l'acheteur gagne le loyer dès la première année.
  const cash = { price: 120000, down: 120000, years: 20, rate: 0, insurance: 0, fees: 0, growth: 0, rise: 0, savings: 0, upkeep: 0 };
  assert.equal(rentOrBuy({ ...cash, rent: 500 }), 1);
  // Avec 10 % de frais (12 000 €) et 500 € de loyer évité par mois, il faut 24 mois.
  assert.equal(rentOrBuy({ ...cash, down: 132000, fees: 0.1, rent: 500 }), 2);
  assert.equal(rentOrBuy({ ...cash, fees: 0.1, rent: 0 }), null);
});
test('louer ou acheter : plus les prix montent ou plus le loyer est cher, plus tôt acheter l’emporte', () => {
  const at = (x) => rentOrBuy({ ...buy, rent: 900, growth: 0, ...x }) ?? 99;
  assert.ok(at({ growth: 2 }) < at({}) && at({}) < at({ growth: -1 }));
  assert.ok(at({ rent: 1200 }) < at({}));
  assert.equal(at({ rent: 300, growth: -1 }), 99);
});
const home = { zone: 'B1', people: 1, income: 20000, first: true, price: 180000, kind: 'neuf', house: false, borrowed: 170000 };
test('prêt à taux zéro : montants et tranches de 2026', () => {
  near(zeroRate(home).amount, 67500); // moitié de 135 000 €
  assert.equal(zeroRate({ ...home, house: true }).share, 0.3);
  assert.equal(zeroRate({ ...home, income: 26000 }).share, 0.4);
  assert.equal(zeroRate({ ...home, income: 34500 }).share, 0.2);
  assert.equal(zeroRate({ ...home, income: 34501 }).why, 'revenus');
  assert.equal(zeroRate({ ...home, zone: 'Abis', income: 49000 }).ok, true);
  near(zeroRate({ ...home, people: 2, income: 30000, price: 250000, borrowed: 240000 }).amount, 101250); // 202 500 € à deux
  near(zeroRate({ ...home, borrowed: 100000 }).amount, 50000); // pas plus que les autres prêts
  // Un revenu très bas pour un prix élevé : l'État retient un neuvième du prix.
  assert.equal(zeroRate({ ...home, income: 5000, price: 225000 }).share, 0.4);
  assert.equal(incomeLimit('C', 4), 59850);
});
test('prêt à taux zéro : les refus disent pourquoi', () => {
  const why = (x) => zeroRate({ ...home, ...x }).why;
  assert.equal(why({ first: false }), 'premier');
  assert.equal(why({ kind: 'ancien', works: true }), 'ancien');
  assert.equal(why({ kind: 'ancien', zone: 'C', works: false }), 'travaux');
  assert.equal(why({ kind: 'ancien', zone: 'C', works: true, price: 90000 }), undefined);
  assert.equal(why({ zone: undefined }), 'zone');
});
test('énergie : dépense au m² par classe, sans les classes trop rares', () => {
  const e = energyCosts({
    aggs: [
      { value: 'D', total: 30, metric: 2000, surface_habitable_logement_avg: 100 },
      { value: 'F', total: 4, metric: 4000, surface_habitable_logement_avg: 100 },
      { value: 'A', total: 40, metric: null, surface_habitable_logement_avg: 100 },
    ],
  });
  assert.deepEqual(Object.keys(e).sort(), ['', 'D']);
  near(e.D.perM2, 20);
  near(e[''].perM2, 76000 / 3400);
  assert.deepEqual(energyCosts({}), {});
});

test('plus-value : abattements, forfaits et surtaxe', () => {
  near(gainTax({ price: 100000, sale: 157500, years: 5 }), 50000 * 0.362); // pas encore d'abattement, ni de forfait pour travaux
  near(gainTax({ price: 100000, sale: 162500, years: 10 }), 40000 * (0.7 * 0.19 + 0.9175 * 0.172));
  near(gainTax({ price: 100000, sale: 162500, years: 22 }), 40000 * 0.72 * 0.172); // l'impôt s'éteint à 22 ans, les prélèvements à 30
  near(gainTax({ price: 100000, sale: 162500, years: 21 }), 40000 * (0.04 * 0.19 + 0.736 * 0.172));
  assert.equal(gainTax({ price: 100000, sale: 500000, years: 30 }), 0);
  assert.equal(gainTax({ price: 100000, sale: 105000, years: 3 }), 0);
  assert.equal(surtax(50000), 0);
  near(surtax(55000), 1100 - 250);
  near(surtax(80000), 1600);
  near(surtax(105000), 3150 - 500);
  near(surtax(300000), 18000);
});
test('revendre : ce qui reste une fois le prêt soldé', () => {
  const plan = { price: 200000, down: 20000, years: 20, rate: 0, insurance: 0, fees: 0.08, growth: 0, after: 10, agency: 5, main: true };
  const r = resale(plan);
  near(r.owed, 98000); // 196 000 € empruntés, la moitié rendue
  near(r.left, 200000 - 10000 - 98000);
  near(r.floor * 0.95 - 98000, 20000);
  assert.equal(resale({ ...plan, after: 20 }).owed, 0);
  const lent = resale({ ...plan, rate: 3.5 });
  near(lent.penalty, lent.owed * 0.0175);
  assert.ok(lent.owed > 98000);
  assert.ok(resale({ ...plan, main: false, growth: 5 }).tax > 0);
  assert.equal(resale({ ...plan, main: false }).tax, 0);
});
