import test from 'node:test';
import assert from 'node:assert/strict';
import { antennas, building, coownerships, keyword, parcelRef, sectorOf, street } from '../js/immeuble.js';
import { coownership, period } from '../scripts/build-immeubles.mjs';

test('rues : les écritures abrégées et complètes se rejoignent', () => {
  assert.equal(street('Av. du Gal Leclerc'), street('AVENUE DU GENERAL LECLERC'));
  assert.equal(street('Rue du Parlement Sainte-Catherine'), 'RUE DU PARLEMENT SAINTE CATHERINE');
  assert.equal(keyword('Rue de l’Église'), 'EGLISE');
});
test('collège de secteur : numéro, parité, secteur unique', () => {
  const r = (a, b, parite, code_rne) => ({
    type_et_libelle: 'RUE DES LILAS',
    n_de_voie_debut: a,
    n_de_voie_fin: b,
    parite,
    code_rne,
    secteur_unique: 'N',
  });
  const rows = [r(1, 49, 'I', 'A'), r(2, 50, 'P', 'B'), r(51, 9999, 'PI', 'C')];
  assert.deepEqual(sectorOf(rows, 'Rue des Lilas', '12'), ['B']);
  assert.deepEqual(sectorOf(rows, 'Rue des Lilas', '13 bis'), ['A']);
  assert.deepEqual(sectorOf(rows, 'Rue des Lilas', '80'), ['C']);
  assert.deepEqual(sectorOf(rows, 'Rue des Lilas', undefined), ['A', 'B', 'C']);
  assert.deepEqual(sectorOf(rows, 'Rue des Roses', '3'), []);
  assert.deepEqual(sectorOf([{ secteur_unique: 'O', code_rne: 'Z', type_et_libelle: null }], 'Rue des Roses', '3'), ['Z']);
});
test('bâtiment : celui qui contient le point, sans les annexes inconnues', () => {
  const sq = (x, p) => ({
    geometry: {
      type: 'MultiPolygon',
      coordinates: [
        [
          [
            [x, 45],
            [x + 0.0001, 45],
            [x + 0.0001, 45.0001],
            [x, 45.0001],
            [x, 45],
          ],
        ],
      ],
    },
    properties: p,
  });
  const b = building(
    [
      sq(0, { hauteur: 3 }),
      sq(0.0002, { date_d_apparition: '1850-01-01Z', nombre_de_logements: 3, materiaux_des_murs: '19' }),
      sq(0.001, { date_d_apparition: '1990-01-01Z' }),
    ],
    [0.00025, 45.00005],
  );
  assert.equal(b.d, 0);
  assert.equal(b.year, 1850);
  assert.deepEqual(b.walls, ['pierre']);
  assert.equal(building([sq(0, { hauteur: 3 })], [0, 45]), null);
});
test('copropriétés : référence cadastrale, arrondissements, puis distance', () => {
  assert.equal(parcelRef('75056107AX0061'), '75107000AX0061');
  assert.equal(parcelRef('33063000EO0117'), '33063000EO0117');
  const c = (lon, refs) => [lon, 45, 'x', 5, 8, '', 0, '', refs],
    id = '33063000EO0117';
  assert.equal(coownerships([c(0, [id]), c(0, [])], id, [0, 45]).list.length, 1);
  const near = coownerships([c(0, []), c(0, ['33063000EO0999']), c(0.01, [])], id, [0, 45]);
  assert.equal(near.exact, false);
  assert.equal(near.list.length, 1);
  assert.equal(coownerships([c(0, ['13055801AB0001'])], '13201801AB0001', [1, 45]).list.length, 1);
});
test('copropriétés : le nom d’un syndic bénévole n’est jamais publié', () => {
  const r = {
    longitude: '1',
    latitude: '45',
    nombre_lots_habitation: '4',
    nombre_total_lots: '6',
    type_syndic: 'bénévole',
    raison_sociale_representant_legal: 'DUPONT JEANNE',
    identification_representant_legal: 'DUPONT JEANNE',
    numero_voie_adresse: '1 rue x',
    periode_construction: 'DE_1949_A_1960',
    date_reglement_copropriete: '1955-02-01',
  };
  assert.ok(!JSON.stringify(coownership(r)).includes('DUPONT'));
  assert.ok(!JSON.stringify(coownership({ ...r, type_syndic: '' })).includes('DUPONT'));
  assert.equal(coownership({ ...r, type_syndic: 'professionnel', raison_sociale_representant_legal: 'AGENCE' })[7], 'AGENCE');
  assert.equal(
    coownership({ ...r, type_syndic: 'professionnel', raison_sociale_representant_legal: 'DUPONT*JEANNE/' })[7],
    'professionnel',
  );
  assert.deepEqual(['DE_1949_A_1960', 'Avant 1949', 'APRES_2010', 'Inconnue', ''].map(period), [
    '1949 à 1960',
    'avant 1949',
    'après 2010',
    '',
    '',
  ]);
});
test('antennes : distance 4G et 5G par opérateur', () => {
  const l = antennas(
    [
      ['A', 0, 45, 4],
      ['A', 0.01, 45, 5],
      ['B', 0.02, 45, 4],
      ['C', 3, 45, 5],
    ],
    [0, 45],
  );
  assert.deepEqual(
    l.map((x) => x[0]),
    ['A', 'B'],
  );
  assert.equal(l[0][1], 0);
  assert.ok(l[0][2] > 700 && l[0][2] < 900);
  assert.equal(l[1][2], Infinity);
});
