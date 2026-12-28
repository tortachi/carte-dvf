import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { uncovered, unsoldAt } from '../js/couverture.js';

test('une source absente d’un territoire le dit, au lieu d’annoncer « aucun »', () => {
  for (const c of ['67482', '68', '57463000AB0001', '97608']) assert.match(uncovered('ventes', c), /ne publie pas/);
  for (const c of ['33063', '88160', '97411', undefined]) assert.equal(uncovered('ventes', c), null);
  assert.ok(uncovered('dpe', '97411') && !uncovered('dpe', '2A004'));
  // Le niveau de vie par carreau existe en Martinique et à La Réunion.
  assert.deepEqual(
    ['971', '972', '973', '974', '976'].map((d) => !!uncovered('revenus', d)),
    [true, false, true, false, true],
  );
});
test('département sans ventes publiées, retrouvé d’après un point', () => {
  const square = (code, x) => ({
    properties: { code_insee: code },
    geometry: { type: 'Polygon', coordinates: [[[x, 0], [x + 1, 0], [x + 1, 1], [x, 1], [x, 0]]] }, // prettier-ignore
  });
  const list = [square('88', 0), square('67', 1), { ...square('57', 2) }];
  list[2].geometry = { type: 'MultiPolygon', coordinates: [square('57', 9).geometry.coordinates, square('57', 2).geometry.coordinates] };
  assert.equal(unsoldAt([1.5, 0.5], list), '67');
  assert.equal(unsoldAt([2.5, 0.5], list), '57');
  assert.equal(unsoldAt([0.5, 0.5], list), null);
  assert.equal(unsoldAt([5, 5], list), null);
});
test('la carte n’accuse ni les filtres ni la connexion là où les ventes ne sont pas publiées', () => {
  for (const f of ['ventes', 'estimation', 'parcelle', 'commune'])
    assert.match(readFileSync(new URL(`../js/${f}.js`, import.meta.url), 'utf8'), /uncovered\('ventes'/);
});
