import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { comparePage, POLICY } from '../scripts/build-pages.mjs';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
/** Exécute sw.js avec des caches et un réseau simulés. */
function worker(others = {}) {
  const on = {},
    asked = [],
    stores = new Map(Object.entries(others).map(([k, v]) => [k, new Map(v)]));
  const key = (r) => r.url ?? r,
    box = { online: true };
  const open = async (k) => {
    if (!stores.has(k)) stores.set(k, new Map());
    const m = stores.get(k);
    return {
      match: async (r) => m.get(key(r)),
      put: async (r, v) => m.set(key(r), v),
      delete: async (r) => m.delete(key(r)),
      keys: async () => [...m.keys()],
      add: async (r) => m.set(key(r), 'gardé'),
    };
  };
  const origin = 'https://x.fr';
  runInNewContext(read('sw.js').replace("'dev'", "'v9'"), {
    URL,
    location: { origin },
    registration: { scope: `${origin}/carte/` },
    clients: { claim: async () => {} },
    skipWaiting: () => {},
    caches: { open, keys: async () => [...stores.keys()], delete: async (k) => stores.delete(k) },
    addEventListener: (k, f) => (on[k] = f),
    fetch: async (r) => {
      if (!box.online) throw new Error('hors ligne');
      asked.push(key(r));
      const answer = { ok: true, from: 'réseau', clone: () => ({ from: 'copie' }) };
      return answer;
    },
  });
  const send = async (type, e = {}) => {
    const waits = [];
    let answer;
    on[type]({ ...e, waitUntil: (p) => waits.push(p), respondWith: (p) => (answer = p) });
    const out = await answer;
    await Promise.all(waits);
    return out;
  };
  const get = (path, method = 'GET', headers) =>
    send('fetch', { request: { url: new URL(path, `${origin}/carte/`).href, method, headers: new Headers(headers) } });
  return { asked, stores, box, send, get };
}
test('hors connexion : le programme est lu sur l’appareil, les données au réseau d’abord', async () => {
  const w = worker();
  await w.get('js/app.js?v=v9');
  assert.equal((await w.get('js/app.js?v=v9')).from, 'copie');
  await w.get('data/stats.json');
  assert.equal((await w.get('data/stats.json')).from, 'réseau');
  assert.equal(w.asked.length, 3);
  w.box.online = false;
  assert.equal((await w.get('data/stats.json')).from, 'copie');
  await assert.rejects(w.get('data/jamais-lu.json'), /hors ligne/);
});
test('hors connexion : une ancienne version n’est jamais servie à la place de la nouvelle', async () => {
  const w = worker({ 'programme-v8': [], 'autre-site': [], lectures: [] });
  await w.send('activate');
  assert.deepEqual([...w.stores.keys()], ['autre-site', 'lectures']);
  await w.get('js/app.js?v=v8');
  await w.get('js/app.js?v=v8');
  assert.equal(w.asked.length, 2);
});
test('hors connexion : autres sites et envois laissés tranquilles, lectures limitées', async () => {
  const w = worker();
  for (const p of ['https://data.geopf.fr/x', 'https://x.fr/autre/']) assert.equal(await w.get(p), undefined);
  assert.equal(await w.get('data/x', 'POST'), undefined);
  for (let i = 0; i < 160; i++) await w.get(`data/${i}.json`);
  const kept = [...w.stores.get('lectures').keys()];
  assert.equal(kept.length, 150);
  assert.match(kept.at(-1), /159\.json$/);
  await w.send('message', { data: { keep: ['https://x.fr/carte/fonts/a.woff2', 'https://ailleurs.fr/b'] } });
  assert.deepEqual([...w.stores.get('programme-v9').keys()], ['https://x.fr/carte/fonts/a.woff2']);
});
test('sécurité : la carte et les autres pages ont la même règle, avec la bonne empreinte', () => {
  assert.ok(read('index.html').includes(`content="${POLICY}"`));
  assert.ok(!/unsafe-(inline|eval)/.test(POLICY.match(/script-src [^;]*/)[0]));
  const page = comparePage([['33', '</script>']]);
  assert.ok(page.includes(POLICY) && page.includes('[["33","\\u003c/script>"]]'));
});
