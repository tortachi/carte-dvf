import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { summarize, at, MIN } from '../scripts/build-pages.mjs';
import { departmentBody, extremes } from '../scripts/departement.mjs';
import { placing, standing, trend } from '../scripts/situer.mjs';
import { slug, of, pagePath, depOf } from '../js/pages.js';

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
  assert.equal(src.match(/picture: `partage\//g).length, 4); // communes et départements, avec ou sans prix
});

test('situer une commune : la phrase ne force jamais le trait, la courbe s’interrompt sans ventes', () => {
  const prices = Array.from({ length: 21 }, (_, i) => 1000 + i * 100),
    of = (p, o = {}) => standing(p, prices, o);
  assert.match(of(3000), /^La commune la plus chère du département\.$/);
  assert.match(of(1000), /^La commune la moins chère/);
  assert.match(of(2700), /^Plus chère que 8 communes sur 10/); // 17 sur 20
  assert.match(of(1100), /^Moins chère que 9 communes sur 10/);
  assert.match(of(2000), /^Dans la moyenne/);
  assert.equal(of(2700, { paris: true, district: true }), 'Plus cher que 8 arrondissements sur 10 à Paris.');
  assert.equal(of(1000, { district: true }), 'Moins cher que 9 communes sur 10 dans le département.');
  assert.equal(standing(2000, prices.slice(0, 10)), '');
  const y = (...m) => m.map((med, i) => ({ y: String(2021 + i), med, n: 20 }));
  assert.equal(trend(y(1000, null, 1100)), '');
  const cut = trend(y(1000, 1050, null, 1100, 1200));
  assert.equal(cut.match(/M\d/g).length, 2);
  assert.equal(cut.match(/<b[ >]/g).length, 4);
  // Prix presque stables : la ligne reste presque plate.
  const tops = [...trend(y(1000, 1010, 1005)).matchAll(/top:([\d.]+)%/g)].map((m) => +m[1]);
  assert.ok(Math.max(...tops) - Math.min(...tops) < 5);
});

test('page de département : place en France, extrêmes sans petites communes, liste complète', () => {
  const prices = Array.from({ length: 20 }, (_, i) => 1000 + i * 100);
  assert.equal(placing(2900, prices), 'Le département le plus cher de France.');
  assert.equal(placing(2700, prices), 'Le 3e département le plus cher de France.');
  assert.equal(placing(1100, prices), 'Le 2e département le moins cher de France.');
  assert.equal(placing(1100, prices.slice(0, 5)), '');
  const own = Array.from({ length: 12 }, (_, i) => ({
    name: `V<${i}`,
    file: `v-${i}.html`,
    all: 1000 + i,
    n: i === 11 ? 20 : 60,
    lon: 1,
    lat: 45,
  }));
  const [top, low] = extremes(own);
  assert.deepEqual([top[0].all, low[0].all], [1010, 1000]); // 1 011 n'a que 20 ventes
  assert.equal(extremes(own.slice(3)), null);
  const html = departmentBody({
    code: '33',
    name: 'Gironde',
    all: 1500,
    n: 700,
    recent: null,
    years: [],
    prices,
    own,
    span: 'de 2021 à 2025',
  });
  assert.equal(html.match(/<tr><th scope="row">/g).length, 12);
  assert.ok(!html.includes('V<'));
  assert.deepEqual(['Ajaccio', 'Bordeaux', 'Le Havre', 'Les Lilas'].map(of), ['d’Ajaccio', 'de Bordeaux', 'du Havre', 'des Lilas']);
});
