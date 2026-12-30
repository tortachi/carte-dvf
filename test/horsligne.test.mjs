import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { comparePage, POLICY, THEME } from '../scripts/build-pages.mjs';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
/** Exécute sw.js avec des caches et un réseau simulés. */
function worker(others = {}) {
  const on = {},
    asked = [],
    stores = new Map(Object.entries(others).map(([k, v]) => [k, new Map(v)]));
  const key = (r) => r.url ?? r,
    box = { online: true, waits: [] };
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
    setTimeout: (f, ms) => (box.waits.push(ms), box.mute ? (f(), 0) : setTimeout(f, ms)), // réseau muet : la patience est tout de suite à bout
    clearTimeout,
    location: { origin },
    registration: { scope: `${origin}/carte/` },
    clients: { claim: async () => {} },
    skipWaiting: () => {},
    caches: { open, keys: async () => [...stores.keys()], delete: async (k) => stores.delete(k) },
    addEventListener: (k, f) => (on[k] = f),
    fetch: async (r) => {
      if (!box.online) throw new Error('hors ligne');
      asked.push(key(r));
      if (box.mute) await box.mute;
      const status = box.status ?? 200,
        answer = { ok: status < 400, status, from: 'réseau', clone: () => ({ from: 'copie' }) };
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
test('site en panne : la copie sert à la place de l’erreur, mais une page absente reste absente', async () => {
  const w = worker();
  await w.get('data/stats.json');
  w.box.status = 503;
  assert.equal((await w.get('data/stats.json')).from, 'copie');
  assert.equal((await w.get('data/jamais-lu.json')).status, 503);
  w.box.status = 404;
  assert.equal((await w.get('data/stats.json')).status, 404);
});
test('réseau qui cale : la copie sert sans attendre, et la réponse tardive est gardée', async () => {
  const w = worker();
  await w.get('data/stats.json');
  let arrive;
  w.box.mute = new Promise((ok) => (arrive = ok));
  const kept = w.stores.get('lectures'),
    old = [...kept.values()][0];
  let first;
  const seen = w.get('data/stats.json').then((r) => (first = r)),
    never = w.get('data/jamais-lu.json');
  setTimeout(arrive, 20);
  await seen;
  assert.equal(first, old);
  assert.notEqual([...kept.values()][0], old); // lue plus tard, pour la prochaine fois

  assert.equal((await never).from, 'réseau'); // sans copie, on attend le réseau
});
test('réseau muet : seule la première lecture patiente, jusqu’à la prochaine réponse', async () => {
  const w = worker();
  await w.get('data/a.json');
  let arrive;
  w.box.mute = new Promise((ok) => (arrive = ok));
  const one = w.get('data/a.json');
  await new Promise(setImmediate);
  const two = w.get('data/a.json');
  await new Promise(setImmediate);
  arrive();
  await Promise.all([one, two]);
  w.box.mute = null;
  await w.get('data/a.json');
  assert.deepEqual(w.box.waits, [5000, 5000, 300, 5000]);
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
  // L'empreinte vaut pour le script écrit dans chaque page : une copie différente serait bloquée.
  assert.ok(read('index.html').includes(`<script>${THEME}</script>`));
  assert.ok(!/unsafe-(inline|eval)/.test(POLICY.match(/script-src [^;]*/)[0]));
  const page = comparePage([['33', '</script>']]);
  assert.ok(page.includes(POLICY) && page.includes('[["33","\\u003c/script>"]]'));
});
