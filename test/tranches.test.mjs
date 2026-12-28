import test from 'node:test';
import assert from 'node:assert/strict';
import { Indicators } from '../js/indicators.js';
import { slices } from '../scripts/tranches.mjs';
import { frame } from '../scripts/build-autour.mjs';

const raw = {
  fields: ['pop', 'loyA', 'tfb', 'abc', 'surtaxe'],
  years: { tfb: 2025 },
  com: {
    33063: [260000, 16, 49.5, 'A', 60],
    33514: [2000, 11.123, 40, 'B1', null],
    '2A004': [70000, 14, 30, null, null],
    97411: [150000, 13, null, null, null],
  },
};
const stats = () => ({
  com: { 33063: [0, 0, 4300, 0, 0, 900] },
  dep: { 33: [0, 0, 4000, 0, 0, 9000] },
  evo: { com: { 33063: [-9.1, 1, 4517] } },
});
test('indicateurs découpés : mêmes valeurs que le fichier complet', () => {
  const full = new Indicators(raw, stats()),
    out = JSON.parse(JSON.stringify(slices(full, (c) => c === '33063', { noms: ['Médoc', 'Bordeaux'], com: { 33063: [1, 0] } })));
  assert.deepEqual(
    Object.keys(out)
      .filter((k) => k[0] === 'd')
      .sort(),
    ['d-2A', 'd-33', 'd-974'],
  );
  const light = new Indicators(out.resume, null);
  assert.equal(light.value('tfb', '33063'), null);
  for (const d of ['33', '2A', '974']) light.add(`d-${d}`, out[`d-${d}`]);
  for (const c of Object.keys(raw.com)) assert.deepEqual(light.profile(c).rows, full.profile(c).rows);
  assert.deepEqual(
    [light.profile('33063').wines, light.profile('33063').page, light.profile('33514').page],
    [['Bordeaux', 'Médoc'], true, false],
  );
  for (const k of ['loyA', 'tfb', 'rendement']) {
    assert.deepEqual(light.scale(k), full.scale(k));
    assert.deepEqual(Object.keys(light.departments(k)), Object.keys(full.departments(k)));
  }
  const theme = new Indicators(out.resume, null);
  theme.columns.tfb = out['t-tfb'];
  assert.deepEqual([theme.value('tfb', '33514'), theme.value('tfb', '97411')], [40, null]);
});
test('indicateurs : un département plus récent que le résumé est relu par nom de colonne', () => {
  const i = new Indicators({ fields: ['tfb', 'pop'], years: {} }, null);
  i.add('d-33', { fields: ['pop', 'neuf', 'tfb'], com: { 33063: [5, 9, 7] }, noms: [], vins: {} });
  assert.deepEqual([i.value('tfb', '33063'), i.value('pop', '33063'), i.loaded.has('d-33')], [7, 5, true]);
});
test('cadre d’un tracé, même en plusieurs morceaux', () => {
  assert.deepEqual(
    frame([
      [
        [
          [1, 45],
          [2, 46],
        ],
      ],
      [
        [
          [-1, 44],
          [0, 45],
        ],
      ],
    ]),
    [-1, 44, 2, 46],
  );
});
