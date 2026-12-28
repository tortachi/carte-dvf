import test from 'node:test';
import assert from 'node:assert/strict';
import './page.mjs';
import { annotated, clean, fromFile, MAX, merge, summary, toFile } from '../js/carnet.js';
import * as points from '../js/points.js';

const home = { id: '33514000AH0138', label: '13 Rue Guynemer, Soulac-sur-Mer', at: [-1.12, 45.51] };
const texts = (l) => l.map((p) => (p.see ? '!' : '+') + p.text.replaceAll('\u00a0', ' ').replaceAll('\u202f', ' '));

test('carnet : seules les valeurs prévues passent, d’où que vienne le fichier', () => {
  assert.deepEqual(clean({ ...home, stage: 'Visité', view: 'Non', asked: '250000', note: 'Toit à revoir', t: 5, autre: 'x' }), {
    ...home,
    stage: 'Visité',
    view: 'Non',
    asked: 250000,
    note: 'Toit à revoir',
    t: 5,
  });
  assert.deepEqual(clean({ ...home, stage: '<b>', view: 3, asked: -1, note: ' ', t: 'x' }), home);
  for (const bad of [null, 'x', {}, { ...home, id: '../../x' }, { ...home, at: [1] }, { ...home, at: ['a', 2] }, { ...home, label: 5 }]) assert.equal(clean(bad), null); // prettier-ignore
  assert.equal(clean({ ...home, note: 'a'.repeat(9000) }).note.length, 4000);
});
test('carnet : aller et retour par un fichier', () => {
  const list = [{ ...home, note: 'Calme, « très » lumineux\nCave humide', t: 1 }];
  assert.deepEqual(fromFile(toFile(list)), list);
  for (const bad of ['', '[]', '{"format":"autre","biens":[]}', 'null']) assert.throws(() => fromFile(bad), /n’est pas une sauvegarde/);
  assert.throws(() => fromFile(toFile([])), /aucun bien/);
});
test('carnet : réunion de deux appareils, la dernière modification l’emporte', () => {
  const other = { ...home, id: '33514000BH0295' },
    r = merge([{ ...home, note: 'ancien', t: 1 }], [{ ...home, note: 'nouveau', t: 2 }, other]);
  assert.deepEqual([r.added, r.updated, r.list.length, r.list[0].note], [1, 1, 2, 'nouveau']);
  assert.equal(merge([{ ...home, note: 'mien', t: 3 }], [{ ...home, t: 2 }]).list[0].note, 'mien');
  const full = Array.from({ length: MAX }, (_, i) => ({ ...home, id: `33514000AH${String(i).padStart(4, '0')}` }));
  assert.equal(merge(full, [other]).added, 0);
});
test('carnet : résumé d’un bien', () => {
  assert.equal(
    summary({ stage: 'Visité', view: 'Coup de cœur', asked: 250000 }).replace(/\s/g, ' '),
    'Visité, coup de cœur, demandé 250 000 €',
  );
  assert.equal(summary(home), '');
  assert.ok(annotated({ note: 'x' }) && !annotated(home));
});
test('en bref : ce qui mérite une vérification, et rien de plus', () => {
  const report = { here: [{ name: 'Sols argileux', level: 'fort' }, { name: 'Radon', level: 'modéré' }, { name: 'Séisme', level: 'faible' }, { name: 'Feu de forêt', level: '' }] }; // prettier-ignore
  assert.deepEqual(texts(points.risks(report, [84, '225 kV'])), [
    '!Sols argileux : fort',
    '!Feu de forêt',
    '!Ligne électrique aérienne à 80 m',
  ]);
  assert.deepEqual(points.risks(null, null), []);
  assert.deepEqual(points.risks({ here: [] }, [400]), []);
  assert.equal(points.water(true, true).length, 2);
  assert.deepEqual(points.water(false, false), []);
  assert.match(texts(points.planning(['N'], new Map()))[0], /agricole ou naturelle/);
  assert.match(texts(points.planning(['AUs'], new Map()))[0], /fermée/);
  assert.deepEqual(texts(points.planning(['U', 'AUc'], new Map([['ac1', {}]]))), ['!Secteur protégé : travaux extérieurs soumis à avis']);
});
test('en bref : énergie, bâtiment, écoles, services, rues, voisinage', () => {
  assert.deepEqual([points.energy(0.5, 5), points.energy(0.2, 100)], [[], []]); // trop peu de diagnostics, ou rien de marquant
  assert.equal(points.energy(0.35, 100)[0].see, true);
  assert.equal(points.energy(0.05, 100)[0].see, false);
  assert.match(texts(points.building(1890, true))[0], /plomb et amiante/);
  assert.match(texts(points.building(1975, false))[0], /lisez le diagnostic amiante/);
  assert.deepEqual([points.building(2005, false), points.building(NaN, false), points.building(false, false)], [[], [], []]);
  assert.deepEqual(texts(points.school([{ type: 'Collège', d: 90 }, { type: 'Ecole', d: 347 }])), ['+École à 350 m']); // prettier-ignore
  assert.deepEqual(points.school([{ type: 'Ecole', d: 900 }]), []);
  assert.deepEqual([points.services(7, 9)[0].see, points.services(3, 9), points.services(0, 9)[0].see], [false, [], true]);
  assert.deepEqual(texts(points.streets([0, 0, 0], 120)), ['+Aucun accident avec blessé recensé à moins de 200 m', '+Piste cyclable à 120 m']); // prettier-ignore
  assert.deepEqual(texts(points.streets([1, 0, 1], Infinity)), ['!2 accidents avec blessé à moins de 200 m']);
  assert.deepEqual(points.streets(null, undefined), []); // données absentes : ni bon ni mauvais point
  assert.equal(points.fields(true, 60).length, 2);
  assert.deepEqual(points.fields(false, undefined), []);
});
test('en bref : le titre compte les points', () => {
  const p = (n, see) => Array(n).fill({ see });
  assert.equal(points.headline([...p(3, true), ...p(2, false)]), '3 points à vérifier et 2 points forts');
  assert.equal(points.headline(p(1, false)), '1 point fort');
  assert.equal(points.headline([]), 'Rien de particulier dans les données lues');
});
