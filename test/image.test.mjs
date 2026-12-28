import test from 'node:test';
import assert from 'node:assert/strict';
import { address, fileName, fit, spot } from '../js/image.js';

const measure = (t, px) => t.length * px * 0.5;
test('image : un texte trop long rétrécit, puis se coupe', () => {
  assert.deepEqual(fit(measure, 'Lyon', 80, 900), ['Lyon', 80]);
  const [t, px] = fit(measure, 'Saint-Remy-en-Bouzemont-Saint-Genest-et-Isson', 80, 1200);
  assert.ok(t.endsWith('Isson') && px < 80 && measure(t, px) <= 1200);
  const [cut, small] = fit(measure, 'x'.repeat(200), 80, 500);
  assert.ok(cut.endsWith('…') && measure(cut, small) <= 500);
});
test('image : nom de fichier, point sur la carte, adresse lisible', () => {
  assert.equal(fileName('Les prix montent le plus Côte-d’Or'), 'au-m2-les-prix-montent-le-plus-cote-d-or.png');
  assert.deepEqual(spot({ from: [-5, 51], scale: [40, 60] }, -4, 50), { x: 40, y: 60 });
  assert.equal(address('explorer/'), 'tortachi.github.io/carte-dvf/explorer/');
});
