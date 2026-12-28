import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { summarize, at, MIN } from '../scripts/build-pages.mjs';
import { slug, pagePath, depOf } from '../js/pages.js';

const sale = (i, o = {}) => ({
  id: `2025-${i}`,
  date: '2025-03-02',
  com: '33514',
  city: 'Soulac-sur-Mer',
  zip: '33780',
  kind: 'maison',
  price: 200000 + i,
  area: 100,
  rooms: 4,
  ppm2: 2000 + i,
  note: null,
  lon: -1.1,
  lat: 45.5,
  addr: `${i} Rue Secrète`,
  parcel: '33514000AH0138',
  ...o,
});
test('pages : adresses et prépositions', () => {
  assert.equal(slug('L’Haÿ-les-Roses'), 'l-hay-les-roses');
  assert.equal(pagePath('33514', 'Soulac-sur-Mer', 'Gironde'), 'prix/gironde/soulac-sur-mer-33514.html');
  assert.deepEqual([depOf('2A004'), depOf('97411')], ['2A', '974']);
  assert.deepEqual(['Le Havre', 'Les Lilas', 'La Rochelle', 'Lens'].map(at), ['au Havre', 'aux Lilas', 'à La Rochelle', 'à Lens']);
});
test('pages : aucun chiffre fondé sur moins de dix ventes, aucune adresse', () => {
  const many = Array.from({ length: 25 }, (_, i) => sale(i + 1));
  const few = Array.from({ length: MIN - 1 }, (_, i) =>
    sale(100 + i, { kind: 'appartement', date: '2023-01-05', rooms: 2, price: 777777, ppm2: 7777 }),
  );
  const c = summarize('33514', [...many, ...few]);
  assert.deepEqual(
    c.kinds.map((k) => k.label),
    ['Maisons'],
  );
  assert.equal(c.years.find((y) => y.y === '2023').med, null);
  assert.deepEqual(
    c.rooms.map((r) => r.r),
    [4],
  );
  assert.ok(!/777|Secr|33514000/.test(JSON.stringify(c)));
  assert.equal(summarize('33514', many.slice(0, 19)), null);
});

test('aperçu d’un lien : chaque page de commune ou de département nomme une image', async () => {
  const src = readFileSync(new URL('../scripts/build-pages.mjs', import.meta.url), 'utf8');
  const { shell } = await import('../scripts/build-pages.mjs');
  const page = { title: 'T', description: 'D', path: 'x/index.html', crumbs: [['X', null]], body: '' };
  assert.match(shell(page), /og:image" content="https:[^"]+\/apercu\.jpg"/);
  assert.match(shell({ ...page, picture: 'partage/33.jpg' }), /og:image" content="https:[^"]+\/partage\/33\.jpg"/);
  assert.equal(src.match(/picture: `partage\//g).length, 2);
});
