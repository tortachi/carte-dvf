import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cellOf, cellsIn, note, openBase } from '../scripts/bases.mjs';
import { gather, prepare } from '../scripts/build-adresses.mjs';
import { store } from '../scripts/build-dpe.mjs';
import { understand } from '../scripts/lire-adresses.mjs';
import { answers } from '../serveur/api.mjs';

const HEAD = 'id;id_fantoir;numero;rep;nom_voie;code_postal;code_insee;nom_commune;code_insee_ancienne_commune;nom_ancienne_commune;x;y;lon;lat'; // prettier-ignore
const line = (no, rep, street, cp, code, town, lon, lat, old = '') =>
  `i;f;${no};${rep};${street};${cp};${code};${town};;${old};0;0;${lon};${lat}`;
const GIRONDE = [
  line(1, '', 'Rue de l’Église', '33000', '33063', 'Bordeaux', -0.57, 44.84),
  line(12, '', 'Rue de l’Église', '33000', '33063', 'Bordeaux', -0.571, 44.841),
  line(12, 'bis', 'Rue de l’Église', '33000', '33063', 'Bordeaux', -0.5711, 44.841),
  line(12, 'bis', 'Rue de l’Église', '33000', '33063', 'Bordeaux', 0, 0), // seconde position de la même adresse
  line(8, '', 'Place Saint-Michel', '33000', '33063', 'Bordeaux', -0.565, 44.834),
  line(3, '', 'Rue du 8 Mai 1945', '33000', '33063', 'Bordeaux', -0.58, 44.85),
  line(7, '', 'Rue de l’Église', '33780', '33514', 'Soulac-sur-Mer', -1.12, 45.51),
  ...Array.from({ length: 200 }, (_, i) => line(i + 1, '', 'Avenue de la Plage', '33780', '33514', 'Soulac-sur-Mer', -1.12, 45.51)),
  line('', '', '', '33780', '33514', 'Soulac-sur-Mer', -1.12, 45.51),
];
const PARIS = [
  line(5, '', 'Rue de l’Église', '75015', '75115', 'Paris 15e Arrondissement', 2.29, 48.84),
  line(9, '', 'Rue de Bordeaux', '75015', '75115', 'Paris 15e Arrondissement', 2.291, 48.841),
];
const DPE =
  'numero_dpe,etiquette_dpe,etiquette_ges,surface_habitable_logement,type_batiment,periode_construction,date_etablissement_dpe,adresse_ban,cout_total_5_usages,_geopoint';
const rating = (no, letter, day, lat, lon) => `"${no}","${letter}","C",62.5,"appartement","avant 1948","${day}","12 Rue de l’Église, ""Le Port"" 33000 Bordeaux",950,"${lat},${lon}"`; // prettier-ignore
const page = (...l) => [DPE.split(',').map((x) => `"${x}"`).join(), ...l].join('\n'); // prettier-ignore

const dir = mkdtempSync(join(tmpdir(), 'bases-')),
  api = answers(dir);
test.after(() => {
  api.close();
  rmSync(dir, { recursive: true });
});
const ask = (path, q) => api.get(`/api/${path}?${new URLSearchParams(q)}`);
const labels = (q, near) => ask('adresse', { q, ...near })[1].features.map((f) => f.properties.label);

test('bases : absentes, le service le dit, et le site interroge les services publics', () => {
  assert.equal(ask('dpe', { autour: '-0.57,44.84,300' })[0], 503);
  assert.equal(ask('autre', {})[0], 404);
  assert.equal(api.get('/api/../etc/passwd')[0], 404);
  assert.equal(ask('constructor', {})[0], 404);
  for (const url of ['//', '//[/api/x', 'http://[']) assert.equal(api.get(url)[0], 400, url); // sans arrêter le service
});
test('bases : cases voisines, à l’ouest comme à l’est de Greenwich', () => {
  assert.notEqual(cellOf(-0.001, 45), cellOf(0.001, 45));
  const box = [-0.012, 44.991, 0.004, 45.012],
    ranges = cellsIn(box);
  for (const [x, y] of [[-0.0119, 44.9911], [0.0039, 45.0119], [0, 45]]) assert.ok(ranges.some(([a, b]) => cellOf(x, y) >= a && cellOf(x, y) <= b)); // prettier-ignore
});
test('adresses : lecture du texte saisi', () => {
  assert.deepEqual(understand('12 bis, rue de l’Église'), { number: 12, rep: 'bis', terms: ['rue', 'eglise'] });
  assert.deepEqual(understand('33780'), { number: null, rep: '', terms: ['33780'] });
  assert.deepEqual(understand('5 allée b').number, 5);
  assert.deepEqual(understand('de la').terms, ['de', 'la']);
});
test('adresses : recherche tolérante, numéro, proximité, communes', async () => {
  const db = openBase(join(dir, 'neuve.sqlite')),
    { save, finish } = prepare(db);
  assert.equal(save(await gather([HEAD, ...GIRONDE]), '33, Gironde'), 206);
  save(await gather([HEAD, ...PARIS]), '75, Paris');
  finish();
  note(db, 'date', '2026-12-28');
  db.close();
  renameSync(join(dir, 'neuve.sqlite'), join(dir, 'adresses.sqlite')); // le service voit la base sans redémarrer

  assert.equal(labels('12 bis r. de l eglise bordeaux')[0], '12 bis Rue de l’Église 33000 Bordeaux');
  assert.equal(labels('7 rue de l’EGLISE')[0], '7 Rue de l’Église 33780 Soulac-sur-Mer'); // la seule qui a un numéro 7
  assert.equal(labels('rue eglise', { lon: -1.1, lat: 45.5 })[0], 'Rue de l’Église 33780 Soulac-sur-Mer');
  assert.equal(labels('pl st mich')[0], 'Place Saint-Michel 33000 Bordeaux');
  assert.equal(labels('8 mai 1945')[0], 'Rue du 8 Mai 1945 33000 Bordeaux');
  assert.deepEqual(labels('bordeaux').slice(0, 2), ['Bordeaux', 'Rue de Bordeaux 75015 Paris']);
  assert.equal(labels('paris')[0], 'Paris');
  assert.equal(labels('33780')[0], 'Soulac-sur-Mer');
  assert.deepEqual(labels('introuvable'), []);
  assert.deepEqual(labels('"église* OR (rue'), []); // la syntaxe de recherche de la base ne s'atteint pas
  assert.equal(ask('adresse', { q: ' - ' })[0], 400);
  const [code, r] = ask('lieu', { lon: -0.57105, lat: 44.84101 });
  assert.equal(code, 200);
  assert.equal(r.copie, '2026-12-28');
  const p = r.features[0].properties;
  assert.deepEqual([p.citycode, p.street, p.type], ['33063', 'Rue de l’Église', 'housenumber']);
  assert.ok(p.distance < 10);
  assert.deepEqual(ask('lieu', { lon: 5, lat: 45 })[1].features, []);
});
test('diagnostics : enregistrés, corrigés, relus autour d’un point ou dans un cadre', () => {
  const file = join(dir, 'neuve.sqlite'),
    db = openBase(file),
    save = store(db);
  assert.equal(save(page(rating('A', 'G', '2022-01-01', 44.84, -0.57), rating('B', 'D', '2024-01-01', 44.841, -0.571), rating('C', 'A', '2023-01-01', -5.98, -1.36))), 3); // prettier-ignore
  save(page(rating('A', 'C', '2025-01-01', 44.8401, -0.5702))); // corrigé, et déplacé
  assert.throws(() => save('"autre"\n"x"'), /colonnes inattendues/);
  note(db, 'date', '2026-12-09');
  db.close();
  renameSync(file, join(dir, 'dpe.sqlite'));
  const [code, r] = ask('dpe', { autour: '-0.57,44.84,300' });
  assert.equal(code, 200);
  assert.equal(r.copie, '2026-12-09');
  assert.deepEqual([r.total, r.results.map((x) => x.etiquette_dpe)], [2, ['C', 'D']]);
  assert.equal(r.results[0].adresse_ban, '12 Rue de l’Église, "Le Port" 33000 Bordeaux');
  assert.equal(r.results[0]._geopoint, '44.8401,-0.5702');
  assert.equal(ask('dpe', { autour: '-0.57,44.84,30' })[1].total, 1);
  assert.equal(ask('dpe', { cadre: '-0.58,44.83,-0.56,44.85', limite: 1 })[1].results.length, 1);
  for (const limite of [-1, -5, 'x']) assert.equal(ask('dpe', { cadre: '-0.58,44.83,-0.56,44.85', limite })[1].results.length, limite === 'x' ? 2 : 1); // prettier-ignore
  assert.equal(ask('dpe', { autour: '1e300,0,100' })[0], 400);
  // Une coordonnée hors du globe faisait tourner le service sans fin.
  for (const cadre of ['', '1,2,3', '0,40,5,45', 'a,b,c,d', '1e300,0,1e300,0', '0,1e300,0,1e300'])
    assert.equal(ask('dpe', { cadre })[0], 400, cadre);
});
test('bases : service fermé à l’extérieur, mot saisi jamais gardé sur l’appareil', () => {
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const service = read('serveur/compose.yaml').split('\n  service:')[1].split('\nvolumes:')[0];
  assert.doesNotMatch(service, /ports:/);
  assert.match(service, /public:\/srv:ro/);
  assert.match(read('sw.js'), /pathname\.includes\('\/api\/'\)/);
  assert.doesNotMatch(read('.github/workflows/deploy.yml'), /BASES|base:/);
});
