import test from 'node:test';
import assert from 'node:assert/strict';
import { ambiguous, permits, permitText, sectionQuery } from '../js/permis.js';
import { editions } from '../js/sitadel.js';
import { boxOf, readPosition, readZone, writeZone } from '../js/core.js';
import { exposure } from '../scripts/exposition.mjs';

test('permis : section interrogée, y compris dans les villes à arrondissements', () => {
  assert.deepEqual(sectionQuery('33514000BH0295'), { COMM: 'eq:33514', SEC_CADASTRE1: 'eq:BH' });
  assert.equal(sectionQuery('335140000D0325').SEC_CADASTRE1, 'eq:D');
  assert.deepEqual(sectionQuery('75107000BM0031', 'PD'), { COMM: 'eq:75056', SEC_CADASTRE1: 'eq:BM', NUM_PD: 'startsWith:075107' });
  assert.equal(sectionQuery('69383000BM0012').COMM, 'eq:69123');
  assert.equal(sectionQuery('13208833 B0012'.replace(' ', '0')).ADR_CODPOST_TER, 'eq:13008');
  assert.ok(ambiguous('13208833AB0012') && !ambiguous('33514000BH0295'));
});
test('permis : ceux de la parcelle d’abord, sans doublon, puis les plus récents', () => {
  const r = (no, section, number, date, more) => ({
    kind: 'logement',
    key: 'DAU',
    r: { NUM_DAU: no, ETAT_DAU: 6, SEC_CADASTRE1: section, NUM_CADASTRE1: number, DATE_REELLE_AUTORISATION: date, ...more },
  });
  const list = permits(
    [
      r('a', 'BH', '12', '2020-01-01'),
      r('b', 'BH', '295P', '2014-01-01', { NB_LGT_TOT_CREES: 2, NATURE_PROJET_COMPLETEE: 1 }),
      r('a', 'BH', '12', '2020-01-01'),
      r('c', 'BH', null, '2024-01-01'),
    ],
    '33514000BH0295',
  );
  assert.deepEqual(
    list.map((p) => [p.here, p.date.slice(0, 4)]),
    [
      [true, '2014'],
      [false, '2024'],
      [false, '2020'],
    ],
  );
  assert.equal(permitText(list[0]), '2 logements, construction neuve');
  assert.equal(permitText({ kind: 'logement', homes: 1, nature: null }), '1 logement');
});
test('permis : l’édition du mois n’est essayée qu’à partir du 20', () => {
  assert.deepEqual(editions(new Date('2027-01-05T00:00Z')), ['2026-12', '2026-11', '2026-10']);
  assert.equal(editions(new Date('2026-12-30T00:00Z'))[0], '2026-12');
});
test('adresse de la page : position et zone relues telles qu’écrites, valeurs aberrantes refusées', () => {
  assert.deepEqual(readPosition('44.84,-0.575,15'), { center: [-0.575, 44.84], zoom: 15 });
  for (const bad of [null, '', '44.84,-0.575', '95,0,5', 'a,b,c', '1,2,3,4']) assert.equal(readPosition(bad), null);
  const ring = [
    [-1.12, 45.51],
    [-1.1, 45.51],
    [-1.1, 45.52],
  ];
  assert.deepEqual(readZone(writeZone(ring)), ring);
  for (const bad of [null, '', '45,1_46,1', '45,1_46,1_x']) assert.equal(readZone(bad), null);
  assert.deepEqual(
    boxOf([
      [
        [1, 2],
        [3, 4],
      ],
      [
        [-1, 9],
        [0, 0],
      ],
    ]),
    [-1, 0, 3, 9],
  );
});
test('exposition : valeur de l’intercommunalité rendue à ses communes, secrets et périmètres périmés écartés', () => {
  const towns = [
    { code: '1', codeEpci: 'A', surface: 600 },
    { code: '2', codeEpci: 'A', surface: 400 },
    { code: '3', codeEpci: 'B', surface: 100 },
    { code: '4' },
  ];
  const row = (EPCI_CODE, INDICATEUR_EXPOSITION, VALEUR_EXPOSITION) => ({ EPCI_CODE, INDICATEUR_EXPOSITION, VALEUR_EXPOSITION });
  const clay = [
    row('A', 'Surface_exposee_RGA2_km2', '3'),
    row('A', 'Surface_exposee_RGA3_km2', '1.5'),
    row('A', 'Surface_exposee_RGA1_km2', '5'),
    row('B', 'Surface_exposee_RGA2_km2', '9'),
    row('B', 'Surface_exposee_RGA3_km2', '0'),
  ];
  assert.deepEqual(exposure(towns, clay, [row('A', 'Part_pop_exposee', '12.34')], [row('A', 'Part_pop_exposee', 'secret')]), {
    argile: { 1: 45, 2: 45 },
    inond: { 1: 12.3, 2: 12.3 },
    submer: {},
  });
});
