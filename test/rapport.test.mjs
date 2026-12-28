import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { radius, roundPrice } from '../js/rapport.js';

const root = new URL('../', import.meta.url);
test('rapport : arrondis et rayon', () => {
  assert.deepEqual([roundPrice(313200), roundPrice(153400)], [315000, 153000]);
  assert.deepEqual([radius(500), radius(2000)], ['500 m', '2 km']);
});
test('site installable : icônes présentes, aux tailles annoncées', () => {
  const m = JSON.parse(readFileSync(new URL('manifest.webmanifest', root), 'utf8'));
  for (const i of m.icons) {
    const png = readFileSync(new URL(i.src, root));
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, i.sizes);
  }
  assert.ok(m.icons.some((i) => i.purpose === 'maskable'));
  assert.ok(existsSync(new URL('icons/apple-180.png', root)));
});
