import test from 'node:test';
import assert from 'node:assert/strict';
import { network } from './page.mjs';

const { LAYERS } = await import('../js/context.js');
const { livePoints, READERS } = await import('../js/direct.js');
const BOX = [-0.6, 44.8, -0.5, 44.9];
const plain = (s) => s.replace(/[\u00a0\u202f]/g, ' ');

test('couches en direct : chacune a sa lecture, et aucune lecture ne reste sans couche', () => {
  assert.deepEqual(Object.keys(READERS).sort(), LAYERS.filter((l) => l.live).map((l) => l.id).sort()); // prettier-ignore
  assert.equal(new Set(LAYERS.map((l) => l.id)).size, LAYERS.length);
});
test('diagnostics : un immeuble montre sa classe médiane, une maison son détail', async () => {
  const r = (etiquette_dpe, _geopoint, more) => ({ etiquette_dpe, _geopoint, adresse_ban: '1 Rue X', ...more });
  network(() => ({
    total: 5,
    results: [
      r('G', '44.85,-0.55'),
      r('C', '44.85,-0.55'),
      r('D', '44.85,-0.55'),
      r('B', '44.86,-0.56', { type_batiment: 'maison', surface_habitable_logement: 90 }),
      r('?', '44.87,-0.57'),
    ],
  }));
  const [many, one, ...rest] = await livePoints('dpe', BOX);
  assert.equal(rest.length, 0); // une classe inconnue n'est pas dessinée
  assert.deepEqual([many.properties.text, many.properties.title, plain(many.properties.line1)], ['D', 'Classe médiane D', '3 diagnostics']);
  assert.deepEqual([one.geometry.coordinates, plain(one.properties.line1)], [[-0.56, 44.86], 'Maison, 90 m²']);
});
test('bornes : les points de charge d’une station sont réunis', async () => {
  const f = (kw, x = -0.55) => ({ geometry: { type: 'Point', coordinates: [x, 44.85] }, properties: { puissance_nominale: kw, nom_enseigne: 'Quai' } }); // prettier-ignore
  network((url) => (url.includes('irve.json') ? { layer: 'x:irve' } : { features: [f(22), f(150), f(7, -0.52)] }));
  const l = await livePoints('irve', BOX);
  assert.deepEqual(l.map((p) => [p.properties.color, plain(p.properties.line1)]), [['#0d2f73', '2 points de charge, jusqu’à 150 kW'], ['#1d5fd1', '1 point de charge, jusqu’à 7 kW']]); // prettier-ignore
});
test('antennes et accidents : seul ce qui est dans le cadre est gardé', async () => {
  network((url) => {
    if (url.includes('data/mobile/')) return [['A', -0.55, 44.85, 4], ['A', -0.55, 44.85, 5], ['B', -0.55, 44.85, 4], ['B', 3, 50, 5]]; // prettier-ignore
    if (url.includes('data/accidents/')) return [[-0.55, 44.85, 2023, 2], [3, 50, 2024, 0]]; // prettier-ignore
  });
  const masts = await livePoints('mobile', BOX);
  assert.deepEqual([...new Set(masts.map((p) => p.properties.line1))], ['A 5G, B 4G']);
  assert.ok((await livePoints('accidents', BOX)).every((p) => p.properties.line1 === '2023'));
});
test('couche en direct : une panne remonte, pour être annoncée au visiteur', async () => {
  network(() => undefined);
  await assert.rejects(livePoints('pylones', [2, 48, 2.01, 48.01]));
});
