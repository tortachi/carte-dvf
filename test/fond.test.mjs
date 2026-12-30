import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { basemap } from '../js/basemap.js';
import { fonts, lighten } from '../scripts/build-fond.mjs';

const turn = () => new Promise((ok) => setImmediate(ok));
test('fond de carte muet : fond uni après huit secondes, puis le plan dès qu’il arrive', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(console, 'warn', () => {});
  let answer,
    late = 0;
  t.mock.method(globalThis, 'fetch', () => new Promise((ok) => (answer = ok)));
  const first = basemap(false, () => late++);
  t.mock.timers.tick(7999);
  await turn();
  t.mock.timers.tick(1);
  assert.deepEqual((await first).layers.map((l) => l.id), ['bg']); // prettier-ignore
  assert.equal(late, 0);
  answer(new Response(JSON.stringify({ version: 8, sources: {}, layers: [] })));
  await turn();
  await turn();
  assert.equal(late, 1);
  const again = await basemap(false, () => late++);
  assert.ok(again.sprite.endsWith('/fond/pictogrammes')); // le plan reçu, et non le fond uni
  assert.deepEqual([fetch.mock.callCount(), late], [1, 1]);
});

test('copie du fond de carte : complète, et chaque police citée a son fichier', async () => {
  const at = (p) => new URL(`../fond/${p}`, import.meta.url),
    style = JSON.parse(await readFile(at('plan.json'))),
    icons = JSON.parse(await readFile(at('pictogrammes.json')));
  assert.ok(style.layers.length > 100 && icons.Gare);
  assert.deepEqual(fonts(style), (await readdir(at('polices'))).filter((f) => !f.endsWith('.txt')).sort());
  for (const f of fonts(style)) assert.deepEqual((await readdir(at(`polices/${encodeURIComponent(f)}`))).length, 5);
  assert.ok(!JSON.stringify(style.layers).includes('["Source Sans Pro"]')); // nom sans fichier
  assert.throws(() => lighten({ version: 8, layers: [], sources: {} }), /inattendu/);
});
