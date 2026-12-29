import test from 'node:test';
import assert from 'node:assert/strict';
import { json } from '../js/acces.js';

/** Répond tour à tour par les statuts donnés ; 0 coupe la connexion. */
function network(t, ...answers) {
  t.mock.method(globalThis, 'setTimeout', (f) => void queueMicrotask(f));
  return t.mock.method(globalThis, 'fetch', async () => {
    const status = answers.shift();
    if (!status) throw new TypeError('coupé');
    return new Response('{"a":1}', { status });
  }).mock;
}
const url = 'https://service.fr/x';
for (const first of [400, 500, 503, 0])
  test(`service public : après ${first || 'une coupure'}, on redemande une fois`, async (t) => {
    const calls = network(t, first, 200);
    assert.deepEqual(await json(url), { a: 1 });
    assert.equal(calls.callCount(), 2);
  });
test('service public : deux erreurs de suite se disent, sans insister', async (t) => {
  const calls = network(t, 400, 400, 200);
  await assert.rejects(json(url), /HTTP 400/);
  assert.equal(calls.callCount(), 2);
});
test('service public : ni « absent », ni « trop de demandes », ni nos propres fichiers ne se redemandent', async (t) => {
  const calls = network(t, 404, 429, 500);
  await assert.rejects(json(url), /404/);
  await assert.rejects(json(url), /429/);
  await assert.rejects(json('data/zfe.json'), /500/);
  assert.equal(calls.callCount(), 3);
});
test('service public : une question abandonnée ne repart pas', async (t) => {
  const stop = new AbortController(),
    calls = network(t, 500, 200),
    asked = json(url, stop.signal);
  stop.abort();
  await assert.rejects(asked, /500/);
  assert.equal(calls.callCount(), 1);
});
