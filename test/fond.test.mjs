import test from 'node:test';
import assert from 'node:assert/strict';
import { basemap } from '../js/basemap.js';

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
  assert.ok(again !== undefined && !again.glyphs); // le plan reçu, et non le fond uni
  assert.deepEqual([fetch.mock.callCount(), late], [1, 1]);
});
