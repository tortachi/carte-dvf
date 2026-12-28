import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { stampHtml, stampJs } from '../scripts/version.mjs';
import { missing } from '../scripts/build-infos.mjs';

const root = new URL('../', import.meta.url),
  read = (f) => readFileSync(new URL(f, root), 'utf8');
test('version : tous les scripts et styles d’une page sont marqués', () => {
  for (const html of [read('index.html'), missing(), '<link href="../../pages.css"><script src="../../js/listes.js">']) {
    const refs = stampHtml(html, 'abc').match(/(?:href|src)="[^"]*\.(?:m?js|css)(?:\?[^"]*)?"/g);
    assert.ok(refs.length);
    for (const r of refs) assert.match(r, /\?v=abc"$/);
  }
});
test('version : aucun import entre modules n’est oublié', () => {
  for (const f of readdirSync(new URL('js/', root))) {
    const s = stampJs(read(`js/${f}`), 'abc');
    for (const [ref] of s.matchAll(/'\.\.?\/[^']*\.m?js(?!on)[^']*'/g)) assert.match(ref, /\?v=abc'$/, `${f} : ${ref}`);
  }
});
