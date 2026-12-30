import test from 'node:test';
import assert from 'node:assert/strict';
import { published, replaceable } from '../scripts/avant.mjs';
import { clayTile } from '../js/argile.js';

const answers = async (list, fn) => {
  const real = globalThis.fetch;
  globalThis.fetch = async () => {
    const [status, body] = list.length > 1 ? list.shift() : list[0];
    return new Response(JSON.stringify(body), { status });
  };
  try {
    return await fn();
  } finally {
    globalThis.fetch = real;
  }
};
const good = { fields: ['pop'], com: { 33063: [1] } };

test('indicateurs en ligne : panne passagère redemandée, absence admise, panne durable signalée', async () => {
  const read = (...list) => answers(list, () => published('https://x.test/communes.json', { wait: 1 }));
  assert.deepEqual(await read([503, {}], [200, good]), { data: good, lost: false });
  assert.deepEqual(await read([404, {}]), { data: null, lost: false });
  assert.deepEqual(await read([503, {}]), { data: null, lost: true });
  assert.deepEqual(await read([200, {}]), { data: null, lost: true });
});
test('indicateurs : une source en panne sans copie arrête la publication', () => {
  assert.throws(() => replaceable(['loyers'], true), /loyers/);
  replaceable(['loyers'], false);
  replaceable([], true);
});
test('sols argileux : chaque lecture a un délai, et un échec n’est pas retenu', async () => {
  const real = globalThis.fetch,
    signals = [];
  globalThis.fetch = async (_, o) => {
    signals.push(o.signal);
    throw new Error('coupé');
  };
  try {
    await assert.rejects(clayTile(1, 0, 0), /coupé/);
    await assert.rejects(clayTile(1, 0, 0), /coupé/);
  } finally {
    globalThis.fetch = real;
  }
  assert.equal(signals.length, 2);
  assert.ok(signals.every((s) => s instanceof AbortSignal));
});
