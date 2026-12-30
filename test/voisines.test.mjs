import test from 'node:test';
import assert from 'node:assert/strict';
import './page.mjs';
import { follow, freshSales, NEAR, seen, survey } from '../js/voisines.js';
import { clean, drift, isLink, summary, track } from '../js/carnet.js';
import { store } from '../js/memoire.js';

const home = { id: '33514000AH0138', label: '13 Rue Guynemer', at: [-1.12, 45.51] };
const sale = (date, price, dx = 0, parcel = '33514000AH0001') => ({ date, price, kind: 'maison', area: 90, ppm2: price / 90, note: null, parcel, parcels: [parcel], lon: -1.12 + dx, lat: 45.51 }); // prettier-ignore
const plain = (s) => s.replace(/\s/g, ' ');

test('ventes voisines : la première lecture sert de repère, la suivante montre ce qui s’ajoute', () => {
  const before = [sale('2025-03-01', 200000), sale('2025-04-01', 210000), sale('2025-04-02', 300000, 0.1)],
    one = survey(home, before, undefined, 'a');
  assert.deepEqual([one.n, one.known.length], [0, 2]); // la troisième est à plus de 300 m
  const late = sale('2024-06-01', 150000, 0.001, '33514000AH0002'), // publiée avec retard
    two = survey(home, [...before, late, sale('2025-09-01', 250000), sale('2025-09-02', 260000, 0.1)], one, 'b');
  assert.deepEqual([two.n, two.fresh.map((s) => s.date), two.e], [2, ['2025-09-01', '2024-06-01'], 'b']);
  assert.ok(two.fresh[1].far > 50 && two.fresh[1].far < NEAR);
  // Pas encore vues : la publication suivante les montre toujours, avec les siennes.
  const all = [...before, late, sale('2025-09-01', 250000), sale('2026-02-01', 270000)];
  assert.equal(survey(home, all, two, 'c').n, 3);
  assert.equal(survey(home, all, seen(survey(home, all, two, 'c')), 'd').n, 0);
});
test('ventes voisines : une parcelle renumérotée ne fait pas passer tout le quartier pour nouveau', () => {
  const many = (parcel) => Array.from({ length: 40 }, (_, i) => sale(`2025-01-${String(1 + (i % 28)).padStart(2, '0')}`, 100000 + i, 0, parcel)); // prettier-ignore
  const one = survey(home, many('33514000AH0001'), undefined, 'a');
  assert.equal(survey(home, many('33999000ZZ0001'), one, 'b').n, 0);
  const dense = Array.from({ length: 600 }, (_, i) => sale(new Date(Date.UTC(2023, 0, 1 + i)).toISOString().slice(0, 10), 1000 + i)),
    big = survey(home, dense, undefined, 'a');
  assert.equal(big.known.length, 400);
  assert.equal(survey(home, dense, big, 'b').n, 0); // les ventes trop anciennes pour être retenues ne sont pas nouvelles
});
test('ventes voisines : lues une fois par publication, affichées puis oubliées', async () => {
  let years = [2024],
    reads = 0,
    sales = [sale('2025-03-01', 200000)],
    changes = 0;
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ years }) });
  const load = async () => (reads++, sales),
    go = () => follow(() => changes++, load);
  store.set('saved', [home]);
  await go();
  await go();
  assert.deepEqual([reads, changes], [1, 0]);
  years = [2025];
  sales = [...sales, sale('2025-09-01', 250000)];
  await go();
  assert.deepEqual([reads, changes], [2, 1]);
  const el = freshSales(home.id, () => {}, () => changes++); // prettier-ignore
  assert.match(plain(el.textContent), /1 nouvelle vente à moins de 300 m.*Maison, 90 m², 250 000 €.*1er septembre 2025/);
  await el.all('button').at(-1).fire('click');
  assert.equal(freshSales(home.id), null);
  store.set('saved', []);
  await go();
  assert.deepEqual(store.get('voisines'), []);
});
test('prix de l’annonce : chaque changement est daté, la saisie du jour se corrige', () => {
  let x = { ...home };
  const type = (v, d) => (x = { ...x, prices: track(x, v, d), asked: v || undefined });
  for (const v of [2, 25, 250000]) type(v, '2027-01-10'); // frappe chiffre par chiffre
  assert.deepEqual(x.prices, [['2027-01-10', 250000]]);
  assert.equal(drift(x), '');
  for (const v of [24, 240000]) type(v, '2027-03-01');
  assert.deepEqual(x.prices, [['2027-01-10', 250000], ['2027-03-01', 240000]]); // prettier-ignore
  assert.equal(plain(drift(x)), '−4 % depuis le 10 janvier 2027');
  assert.equal(plain(summary(x)), 'Demandé 240 000 €, −4 % depuis le 10 janvier 2027');
  type(250000, '2027-03-01');
  assert.equal(x.prices.length, 1);
  type(0, '2027-03-02');
  assert.equal(x.prices.length, 1); // champ vidé : le passé reste
  // Un prix noté avant cette nouveauté sert de point de départ.
  assert.deepEqual(track({ asked: 300000, t: new Date(2027, 0, 5, 12).getTime() }, 290000, '2027-02-01'), [['2027-01-05', 300000], ['2027-02-01', 290000]]); // prettier-ignore
});
test('prix de l’annonce : un fichier repris ne garde que des dates, des prix et une page web', () => {
  const x = clean({ ...home, asked: 9, prices: [['2027-01-10', 5], ['x', 5], ['2027-01-11', -1], 'z', null], link: 'javascript:alert(1)' }); // prettier-ignore
  assert.deepEqual([x.prices, x.link], [[['2027-01-10', 5]], undefined]);
  assert.equal(clean({ ...home, link: 'https://exemple.fr/annonce/1' }).link, 'https://exemple.fr/annonce/1');
  assert.ok(!isLink('https://a b') && !isLink('ftp://x'));
});
