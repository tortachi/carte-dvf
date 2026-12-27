import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COLUMNS, SaleBuilder } from '../js/core.js';
import { gaps, shrunk } from '../scripts/editions.mjs';
import { services } from '../scripts/veille.mjs';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
test('DVF : une colonne renommée arrête la fabrication', () => {
  assert.doesNotThrow(() => new SaleBuilder(COLUMNS.join(',')));
  assert.throws(() => new SaleBuilder(COLUMNS.join(',').replace('surface_reelle_bati', 'surface_batie')), /surface_reelle_bati/);
});
test('DVF : toute colonne lue est vérifiée', () => {
  for (const [, k] of read('js/core.js').matchAll(/\bg\(\w+(?:\[0\])?, '(\w+)'\)/g)) assert.ok(COLUMNS.includes(k), k);
});
test('DVF : une année absente est repérée, pas la fin de la période', () => {
  assert.deepEqual(gaps({ 33: [2021, 2022, 2023], 75: [2021, 2023] }), ['2022/75']);
  assert.deepEqual(gaps({ 33: [2021, 2022], 75: [2021, 2022] }), []);
});
test('indicateurs : une source tronquée ne remplace pas la précédente', () => {
  assert.ok(shrunk(5999, 34900)); assert.ok(!shrunk(34000, 34900)); assert.ok(!shrunk(300, 0));
});
test('veille : les couches de la carte sont toutes trouvées dans le code', () => {
  const src = read('js/context.js'), s = services(src);
  assert.equal(s.wmts.length + s.wms.length, (src.match(/tiles: wm(?:s|ts)\('|\.\.\.insee\(/g)).length);
  assert.ok(s.wfs.length >= 5 && s.images.length >= 2);
});
