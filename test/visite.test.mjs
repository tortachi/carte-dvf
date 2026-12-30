import test from 'node:test';
import assert from 'node:assert/strict';
import './page.mjs';
import { below, ENERGY, estimate } from '../js/estimer.js';
const { budget, byClass, classTable, judge, leaky, questions, verdict } = await import('../js/visite.js');

const o = {
  low: 160000,
  mid: 200000,
  high: 250000,
  error: 10,
  prices: [150, 180, 190, 200, 210, 220, 230, 240, 250, 300].map((k) => ({ price: k * 1000, w: 1 })),
};
const level = (asked, works = '') => judge(o, { asked, works })?.level;

test('prix demandé : chaque niveau, et les travaux s’ajoutent', () => {
  assert.deepEqual(
    ['', 0, 150000, 170000, 205000, 230000, 260000].map((p) => level(p)),
    [undefined, undefined, 'très bas', 'plutôt bas', 'dans les prix voisins', 'plutôt élevé', 'très élevé'],
  );
  assert.equal(level(205000, 60000), 'très élevé');
  assert.equal(below(o, 205000), 0.4);
});
test('prix demandé : la phrase dit l’écart et la place parmi les ventes', () => {
  const text = (subject) => verdict({ ...o, subject }).textContent.replace(/\s/g, ' ');
  assert.match(
    text({ asked: '220000', works: '20000' }),
    /240 000 € avec 20 000 € de travaux, soit 20 % au-dessus.*7 ventes semblables sur 10/,
  );
  assert.match(text({ asked: '100000' }), /Presque toutes/);
  assert.equal(verdict({ ...o, subject: { asked: '' } }), null);
  assert.deepEqual([budget({ ...o, subject: { asked: '100000', works: '30000' } }), budget({ ...o, subject: {} })], [130000, 200000]);
});
test('classe énergie : ce que vaut la même maison dans une autre classe', () => {
  const f = { ...o, subject: { kind: 'maison', energy: 'F' } }, text = (l) => l.map((e) => e.textContent).join(' ').replace(/\s/g, ' '); // prettier-ignore
  assert.equal(Math.round(byClass(f, 'F').price), 200000); // l'estimation tient déjà compte de la classe
  assert.equal(Math.round(byClass(f, 'D').price), Math.round(200000 * Math.exp(0.08)));
  assert.match(text([leaky(f)]), /Classée F, cette maison vaut environ 8 % de moins.*environ 1[5-7] 000 €/);
  assert.match(text(classTable(f)), /F, cette maison.*−8 %/);
  assert.match(text(classTable({ ...o, subject: { kind: 'maison', energy: '' } })), /Classe inconnue/);
  assert.equal(leaky({ ...o, subject: { kind: 'maison', energy: 'E' } }), null);
  assert.equal(leaky({ ...o, subject: { kind: 'appartement', energy: 'G' } }), null);
  assert.match(text(classTable({ ...o, subject: { kind: 'appartement' } })), /ne montrent pas/);
});
test('questions : propres au bien', () => {
  const all = (b) => JSON.stringify(questions(b));
  assert.match(all({ kind: 'maison', energy: 'F' }), /audit énergétique/);
  assert.doesNotMatch(all({ kind: 'maison', energy: 'B' }), /audit énergétique|louer/);
  assert.doesNotMatch(all({ kind: 'appartement', energy: '' }), /toiture|audit/);
  assert.match(all({ kind: 'appartement', works: '5000' }), /assemblées générales.*deux artisans/);
});
test('classe énergie : compte pour une maison, pas pour un appartement', () => {
  const mid = (kind, energy) =>
    estimate(
      Array.from({ length: 30 }, (_, i) => ({
        kind,
        area: 90 + i,
        rooms: 4,
        land: 300,
        date: '2025-01-01',
        nature: 'Vente',
        price: 3000 * (90 + i),
        ppm2: 3000,
        note: null,
        lon: 2 + i * 1e-4,
        lat: 48,
        items: [],
      })),
      { kind, area: 100, rooms: 4, land: 300, lon: 2, lat: 48, energy },
    ).mid;
  assert.ok(Math.abs(Math.log(mid('maison', 'A') / mid('maison', '')) - ENERGY.A) < 1e-9);
  assert.equal(mid('maison', 'D'), mid('maison', ''));
  assert.equal(mid('appartement', 'G'), mid('appartement', ''));
});
