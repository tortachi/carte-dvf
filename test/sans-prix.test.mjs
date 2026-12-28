import test from 'node:test';
import assert from 'node:assert/strict';
import { stale } from '../scripts/veille.mjs';
import { digest, livingSection } from '../scripts/vivre.mjs';
import { around, town, unsoldBody, unsoldDepartment, unsoldPictures } from '../scripts/sans-prix.mjs';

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

test('aperçus des liens : départements, puis communes les plus peuplées, sans prix', () => {
  const list = [raw('67001', 'Petite', 7, 10), raw('67002', 'Grande', 7, 5000), raw('67003', 'Vide', 7, null)].map(town),
    far = [town(raw('97608', 'Mamoudzou', 45, 900))],
    cards = unsoldPictures({ 67: list, 976: far }, { 67: 'Bas-Rhin', 976: 'Mayotte' }, 2);
  assert.deepEqual(cards.map(([id]) => id), ['67', '976', '67002', '97608']); // prettier-ignore
  assert.match(cards[2][1].big, /^5\s000 habitants$/);
  assert.ok(cards[2][1].at && !cards[3][1].at); // Mayotte n'est pas sur le fond de carte
  assert.ok(!JSON.stringify(cards).includes('€'));
});
test('veille : une récolte trop ancienne se voit', () => {
  const now = Date.parse('2026-12-28');
  assert.deepEqual(['2026-12-01', '2026-11-01', '2026-10-01', undefined].map((d) => stale(d, now)), [false, false, true, true]); // prettier-ignore
});

test('vivre dans la commune : rubriques repliées, chacune avec son chiffre clé', () => {
  const row = (group, label, value, france = '') => ({ group, label, value, france });
  const rows = [
    row('Marché', 'Logements vacants', '7,8 %'),
    row('Marché', 'Loyer des maisons', '15,5 €/m²', '10,6 €/m²'),
    row('Autre', 'Chômage', '12 %'),
  ];
  const html = livingSection({ rows, abc: null }, 'à X');
  assert.match(html, /<summary>Marché<small>Loyer 15,5\u00a0€\/m²<\/small>/);
  assert.match(html, /<summary>Autre<small>1 chiffre<\/small>/);
  assert.equal(html.match(/<details>/g).length, 2); // fermées à l'arrivée
  assert.match(html, /10,6 €\/m²/);
  assert.equal(digest([row('H', 'Habitants', '1')]), '1 habitant');
  assert.equal(livingSection({ rows: [] }, 'à X'), '');
});
