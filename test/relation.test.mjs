import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { middle, outliers, ranks, relation, span, strength, ticks } from '../js/relation.js';
import { stampHtml } from '../scripts/version.mjs';

const line = (n, f) => Array.from({ length: n }, (_, i) => ({ x: i, y: f(i) }));
test('rangs : les ex aequo partagent le leur', () => {
  assert.deepEqual(ranks([30, 10, 20, 20]), [1, 0, 0.5, 0.5]);
  assert.deepEqual(ranks([5]), [0]);
});
test('lien : une valeur énorme ne le change pas, une donnée fixe n’en a pas', () => {
  assert.ok(Math.abs(relation(line(20, (i) => (i === 19 ? 1e9 : i))).r - 1) < 1e-9);
  assert.ok(Math.abs(relation(line(20, (i) => -(i ** 3))).r + 1) < 1e-9);
  assert.equal(relation(line(20, () => 4)).r, 0);
});
test('lien : les mots tiennent compte du nombre de communes', () => {
  assert.deepEqual([strength(0.3, 400), strength(-0.5, 400), strength(0.8, 400)], ['faible', 'net', 'fort']);
  assert.equal(strength(0.1, 400), null);
  assert.equal(strength(0.5, 10), null); // dix communes ne suffisent pas
});
test('écarts : le bien le moins cher pour son niveau sort en premier', () => {
  const points = line(40, (i) => (i === 30 ? 2 : i === 5 ? 38 : i)),
    [low, high] = outliers(points, relation(points));
  assert.equal(low[0].x, 30);
  assert.equal(high[0].x, 5);
});
test('axes : repères ronds, valeurs extrêmes au bord', () => {
  assert.deepEqual(ticks([950, 4100]), [1000, 2000, 3000, 4000]);
  assert.deepEqual(ticks([0, 0.45]), [0, 0.1, 0.2, 0.3, 0.4]);
  const [lo, hi] = span([...line(300, (i) => i).map((p) => p.y), 1e6]);
  assert.ok(lo < 5 && hi < 400);
  assert.ok(span([3, 3])[0] < span([3, 3])[1]);
  assert.equal(middle(line(60, (i) => 2 * i)).length, 6);
  assert.deepEqual(middle(line(10, (i) => i)), []);
});
test('serveur privé : adresse propre dans les pages, port fermé au réseau', () => {
  assert.match(stampHtml('<link href="https://nas.exemple.ts.net/pages.css">', 'v1'), /pages\.css\?v=v1/);
  assert.match(stampHtml('<link href="https://tortachi.github.io/carte-dvf/pages.css">', 'v1'), /pages\.css\?v=v1/);
  const compose = readFileSync(new URL('../serveur/compose.yaml', import.meta.url), 'utf8');
  assert.match(compose, /ports: \['127\.0\.0\.1:/);
});
