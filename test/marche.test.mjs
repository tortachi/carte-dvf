import test from 'node:test';
import assert from 'node:assert/strict';
import { garages, plots, realChange, resales, seasons, streets } from '../js/marche.js';
import { cleanFollow, sayScore, visitFile } from '../js/grille.js';
import { annotated, clean } from '../js/carnet.js';

const near = (a, b, e = 0.001) => assert.ok(Math.abs(a - b) <= e, `${a} au lieu de ${b}`);
const sale = (x) => {
  const s = { kind: 'maison', date: '2021-03-01', price: 200000, area: 100, rooms: 4, land: 500, note: null, nature: 'Vente', parcel: 'A', com: '33063', city: 'Bordeaux', addr: '1 rue Haute', items: [{}], ...x }; // prettier-ignore
  return { ppm2: s.price / s.area, parcels: [s.parcel], ...s };
};
test('reventes : même maison, au moins un an, surface inchangée', () => {
  const l = resales([
    sale({ date: '2024-03-01', price: 242000 }),
    sale({ date: '2022-03-01' }),
    sale({ parcel: 'B' }),
    sale({ parcel: 'B', date: '2023-03-01', area: 140 }), // agrandie
    sale({ parcel: 'C' }),
    sale({ parcel: 'C', date: '2021-09-01' }), // trop tôt
  ]);
  assert.equal(l.length, 1);
  near(l[0].yearly, 0.1);
});
test('inflation : retirée de l’évolution, et rien au-delà des chiffres publiés', () => {
  const many = (end) =>
    [0, 1, 2, 3].flatMap((back) =>
      Array.from({ length: 60 }, (_, i) => sale({ date: `${end - back}-${String((i % 12) + 1).padStart(2, '0')}-10`, ppm2: 2000 + i })),
    );
  const r = realChange(many(2025));
  near(r.change, 0);
  near(r.prices, 1.0145 * 1.0345 - 1, 0.012); // de fin 2022 à fin 2024
  assert.ok(r.real < -0.03);
  assert.equal(realChange(many(2032)), null);
  assert.equal(realChange([]), null);
});
test('rues : cinq ventes au moins, le numéro ne compte pas', () => {
  const l = streets([
    ...[1, 2, 3, 4, 5].map((n) => sale({ addr: `${n} rue Haute` })),
    ...['1 B', '2 bis', '3', '4', '5'].map((n) => sale({ addr: `${n} rue Basse`, price: 100000 })),
    sale({ addr: '1 place Seule' }),
  ]);
  assert.deepEqual(l.map((r) => [r.name, r.n, r.med]), [['rue Haute', 5, 2000], ['rue Basse', 5, 1000]]); // prettier-ignore
});
test('saisons : années entières seulement', () => {
  const year = (y, months) => Array.from({ length: 130 }, (_, i) => sale({ date: `${y}-${String((i % months) + 1).padStart(2, '0')}-01` }));
  const r = seasons([...year(2023, 12), ...year(2024, 6)]);
  assert.equal(r.years, 1);
  near(r.share.reduce((a, b) => a + b, 0), 1); // prettier-ignore
  assert.equal(seasons(year(2024, 6)), null);
});
test('garages seuls et terrains à bâtir', () => {
  assert.equal(garages([sale({ kind: 'dependance' }), sale({ kind: 'dependance', items: [{}, {}] }), sale({})]).length, 1);
  assert.equal(plots([sale({ kind: 'terrain', nature: 'Vente terrain à bâtir' }), sale({ kind: 'terrain' })]).length, 1);
});
test('suivi d’un bien : seules les valeurs connues sont gardées', () => {
  const x = { id: '33063000AB0012', label: 'Ici', at: [0, 44], grades: { calme: 4, lumiere: 9, autre: 3, etat: 5 }, done: ['offre', 'offre', 'x'], visit: '2027-01-05T14:30' }; // prettier-ignore
  assert.deepEqual(cleanFollow(x), { grades: { calme: 4, etat: 5 }, done: ['offre'], visit: '2027-01-05T14:30' });
  assert.deepEqual(clean(x).done, ['offre']);
  assert.deepEqual(cleanFollow({ grades: 'x', done: 3, visit: 'demain' }), {});
  assert.equal(sayScore({ calme: 4, etat: 5 }), '4,5 sur 5');
  assert.ok(annotated({ done: ['offre'] }) && !annotated({ done: [], grades: {} }));
});
test('visite dans l’agenda : heure du téléphone, texte protégé, lignes courtes', () => {
  const f = visitFile({ id: 'A', label: `12 rue de l’Église, ${'é'.repeat(60)}`, visit: '2027-01-05T14:30' }, new Date(0));
  assert.match(f, /DTSTART:20270105T143000\r\n/);
  assert.match(f, /Église\\,/);
  assert.ok(f.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75));
});
