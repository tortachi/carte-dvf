import test from 'node:test';
import assert from 'node:assert/strict';
import { around, town, unsoldBody, unsoldDepartment } from '../scripts/sans-prix.mjs';

const raw = (code, nom, lon, population = 100) => ({
  code,
  nom,
  codesPostaux: ['67000'],
  mairie: null,
  centre: { coordinates: [lon, 48] },
  population,
});
test('commune sans prix publiés : elle dit pourquoi, et ne donne ni prix ni estimation', () => {
  const [a, b, c] = [raw('67001', 'Le <Bourg>', 7), raw('67002', 'Loin', 8), raw('57003', 'Près', 7.1, 1)].map(town);
  assert.deepEqual([a.dep, c.dep, town(raw('97608', 'Mamoudzou', 45)).dep], ['67', '57', '976']);
  assert.deepEqual(around(a, [a, b, c]).map((o) => o.name), ['Près', 'Loin']); // prettier-ignore
  const near = around(a, [a, b, c]).map((o) => ({ ...o, href: `x-${o.code}.html` })),
    html = unsoldBody(a, { title: 'au Bourg', profile: { rows: [] }, risks: null, near });
  assert.match(html, /<h1>Le &lt;Bourg&gt; <span>67000<\/span>/);
  assert.match(html, /100 habitants\. L’État ne publie pas les ventes/);
  assert.match(html, /x-57003\.html">Près<\/a><span>1 habitant</);
  assert.ok(!/€|o=estimer|Aucune vente/.test(html));
});
test('département sans prix publiés : loyers et habitants, sans colonne vide', () => {
  const own = [
    { name: 'A', file: 'a.html', people: 2000, rent: 11.5 },
    { name: 'B', file: 'b.html', people: null, rent: null },
  ];
  const html = unsoldDepartment('67', 'Bas-Rhin', own);
  assert.match(html, /data-tri="loyer"/);
  assert.match(html, /11,5\s€\/m²/);
  assert.equal(html.match(/inconnu/g).length, 2); // ni loyer ni population à zéro
  const bare = unsoldDepartment('976', 'Mayotte', own.slice(1));
  assert.match(bare, /data-tri="habitants"/);
  assert.ok(!/[Ll]oyer/.test(bare));
});
