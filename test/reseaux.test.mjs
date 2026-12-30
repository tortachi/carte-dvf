import test from 'node:test';
import assert from 'node:assert/strict';
import { chain, dam, lift, middle, network, packed, plant, railway, reactors, voltage, waterway } from '../scripts/build-reseaux.mjs';
import { NETS, pipesAt, readView, shapes, unpack, writeView } from '../js/reseaux.js';
import { nearest, reachOf, track } from '../js/voisinage.js';
import { centre } from '../js/direct.js';
import { networksLink } from '../scripts/html.mjs';
import { shell } from '../scripts/build-pages.mjs';
import { networkPage } from '../scripts/explorer.mjs';
import { existsSync } from 'node:fs';
import * as points from '../js/points.js';

test('réseaux : les tronçons qui se suivent forment une ligne, sauf à un embranchement', () => {
  const a = [[0, 0], [1, 0]], b = [[2, 0], [1, 0]], c = [[2, 0], [3, 0]]; // prettier-ignore
  assert.deepEqual(chain([b, a, c]).map((l) => l.length), [4]); // prettier-ignore
  const [line] = chain([b, a, c]);
  assert.deepEqual([line[0], line.at(-1)].map((p) => p[0]).sort(), [0, 3]);
  assert.equal(chain([a, b, c, [[2, 0], [2, 1]]]).length, 3); // prettier-ignore
  assert.equal(chain([[[0, 0], [1, 0], [0, 0]]]).length, 1, 'une boucle ne tourne pas sans fin'); // prettier-ignore
});
test('réseaux : un tracé rangé se relit à dix mètres près', () => {
  const path = [[-0.57921, 44.83791], [-0.57922, 44.83792], [-0.5, 44.9], [2.35, 48.85]]; // prettier-ignore
  const { kind, path: back } = unpack(packed(1, path));
  assert.equal(kind, 1);
  assert.equal(back.length, 3, 'deux points confondus n’en font qu’un');
  for (const [i, p] of [path[0], path[2], path[3]].entries()) for (const k of [0, 1]) assert.ok(Math.abs(back[i][k] - p[k]) < 0.0001);
});
test('réseaux : tensions, trains et centrales sont rangés par sorte', () => {
  assert.deepEqual(['400 kV', '225 kV', '63 kV', '<63 kV', 'Inconnue', 'Hors tension'].map((v) => voltage({ voltage: v })), [2, 1, 0, 0, 0, null]); // prettier-ignore
  const run = (nature, etat_de_l_objet = 'En service', usage = null) => railway({ nature, etat_de_l_objet, usage });
  assert.deepEqual([run('LGV'), run('Voie ferrée principale'), run('LGV', 'En projet'), run('Voie ferrée principale', 'En service', 'Vélo-rail')], [1, 0, null, null]); // prettier-ignore
  const kind = (nature_detaillee, toponyme = null) => plant({ nature_detaillee, toponyme });
  assert.deepEqual(
    [
      kind('Centrale hydroélectrique'),
      kind('Centrale photovoltaïque flottante'),
      kind('Centrale thermique'),
      kind('Centrale géothermique'),
      kind('Centrale marémotrice'),
      kind(null),
    ],
    [2, 3, 4, 5, 6, 0],
  );
  assert.equal(kind('Parc éolien'), null);
  assert.equal(kind(null, 'Poste Électrique du Chesnoy'), null);
});
test('réseaux : seules les centrales nucléaires en service sont retenues', () => {
  const at = (name) => `<gml:pos>45.25 -0.69</gml:pos><ms:insee_com>1</ms:insee_com><ms:nom_inst>${name}</ms:nom_inst>`;
  assert.deepEqual(
    reactors(
      ['Centrale nucléaire du Blayais', 'Centrale nucléaire de Fessenheim', 'Centrale nucléaire du Bugey (Réacteur 1)', 'Osiris-Isis']
        .map(at)
        .join('\n'),
    ),
    [[-0.69, 45.25, 'Centrale nucléaire du Blayais']],
  );
});
test('réseaux : chaque fichier devient des objets de la carte', () => {
  const net = (id) => NETS.find((n) => n.id === id);
  assert.deepEqual(shapes(net('trains'), [[1, 10000, 450000, 5, 0]])[0], { type: 'Feature', geometry: { type: 'LineString', coordinates: [[1, 45], [1.0005, 45]] }, properties: { k: 1, name: '' } }); // prettier-ignore
  assert.deepEqual(shapes(net('centrales'), [[10000, 450000, 1, 'Ici']])[0].properties, { k: 1, name: 'Ici' });
  assert.deepEqual(shapes(net('eoliennes'), [[10000, 450000, 150]])[0].properties, { k: 0, name: '150 m de haut' });
  assert.deepEqual(shapes(net('postes'), [[10000, 450000, 0]])[0].properties, { k: 0, name: '' });
});
test('réseaux : l’adresse de la page se relit, et une adresse abîmée montre la France', () => {
  const back = readView(writeView({ lat: 44.84, lng: -0.57 }, 11, new Set(['trains', 'postes'])));
  assert.deepEqual([[...back.on], back.at], [['trains', 'postes'], { center: [-0.57, 44.84], zoom: 11 }]);
  assert.deepEqual([...readView('').on], ['electricite', 'trains']);
  assert.deepEqual([...readView('#r=').on], []);
  assert.deepEqual([[...readView('#c=x,y&r=inconnu').on], readView('#c=x,y').at], [[], null]);
});
test('réseaux : une canalisation en plusieurs morceaux n’est citée qu’une fois', async () => {
  const pipe = { properties: { cat_fluide: 'Gaz naturel', transporteur: 'A' } };
  globalThis.fetch = async (url) => {
    assert.match(String(url), /BBOX=-63502\.\d,5596\d+\.\d,-63402\.\d,/);
    return Response.json({ features: [pipe, pipe] });
  };
  assert.deepEqual(await pipesAt([-0.57, 44.84]), [['Gaz naturel', 'A']]);
  globalThis.fetch = async () => new Response('\n');
  assert.deepEqual(await pipesAt([-0.57, 44.84]), [], 'Géorisques rend une page vide quand rien ne passe là');
  globalThis.fetch = async () => new Response('', { status: 503 });
  await assert.rejects(pipesAt([-0.57, 44.84]), /503/);
  let calls = 0;
  globalThis.fetch = async () => (calls++ ? Response.json({ features: [pipe] }) : new Response('', { status: 400 }));
  assert.equal((await pipesAt([-0.57, 44.84])).length, 1, 'une erreur passagère est redemandée une fois');
  assert.equal(calls, 2);
});
test('trains et réseaux : distance à une voie, à un terrain, et dedans', () => {
  assert.ok(Math.abs(reachOf([0, 45], { type: 'LineString', coordinates: [[-1, 45.001, 9], [1, 45.001, 9]] }) - 110.5) < 1); // prettier-ignore
  const square = [[[0, 45, 1], [0.01, 45, 1], [0.01, 45.01, 1], [0, 45.01, 1], [0, 45, 1]]]; // prettier-ignore
  assert.equal(reachOf([0.005, 45.005], { type: 'Polygon', coordinates: square }), 0);
  assert.ok(Math.abs(reachOf([0.005, 45.011], { type: 'MultiPolygon', coordinates: [square] }) - 110.5) < 1);
  assert.equal(reachOf([0, 45], { type: 'Point', coordinates: [0, 45] }), Infinity);
});
test('carte : le point d’un terrain ne dépend pas de l’altitude de ses angles', () => {
  const ring = [[1, 45, 80], [3, 45, 81], [3, 47, 82], [1, 45, 80]]; // prettier-ignore
  assert.deepEqual(centre({ type: 'MultiPolygon', coordinates: [[ring]] }), [2, 46]);
  assert.deepEqual(centre({ type: 'Point', coordinates: [2, 46, 12] }), [2, 46]);
});
test('trains et réseaux : seules les voies qui servent comptent, la plus proche de chaque sorte', () => {
  const way = (nature, level = '0', usage = null) => track({ nature, usage, position_par_rapport_au_sol: level });
  assert.deepEqual(
    [way('LGV'), way('Voie ferrée principale'), way('Voie ferrée principale', '-1'), way('Tramway'), way('Tramway', '-1'), way('Métro', '1'), way('Métro', '-1')], // prettier-ignore
    ['lgv', 'train', 'tunnel', 'tram', null, 'aerien', 'metro'],
  );
  assert.deepEqual([way('Voie de service'), way('Sans objet'), way('Voie ferrée principale', '0', 'Vélo-rail')], [null, null, null]);
  const rail = (lat, nature = 'LGV') => ({ geometry: { type: 'LineString', coordinates: [[-1, lat], [1, lat]] }, properties: { nature } }); // prettier-ignore
  const near = nearest([0, 45], [rail(45.004), rail(45.002), rail(45.02, 'Tramway')], track, 1000);
  assert.deepEqual([Object.keys(near), Math.round(near.lgv)], [['lgv'], 221]);
});
test('trains et réseaux : le résumé ne signale que ce qui est vraiment proche', () => {
  const said = (x) => points.networks(x).map((p) => p.text);
  assert.deepEqual(said({ train: Infinity, post: null, plant: null }), []);
  assert.deepEqual(said({ train: 301, post: 101, plant: 501 }), []);
  assert.equal(said({ train: 120, post: 0, plant: 400 }).length, 3);
  assert.deepEqual(said({ train: null, post: undefined, plant: undefined }), []);
});
test('réseaux : la page n’annonce que des fichiers qui existent', () => {
  const files = [...shell(networkPage()).matchAll(/modulepreload" href="\.\.\/([^"]+)"/g)].map((m) => m[1]);
  assert.ok(files.includes('vendor/maplibre-gl.mjs'));
  for (const f of files) assert.ok(existsSync(new URL(`../${f}`, import.meta.url)), f);
});
test('réseaux : une rivière garde son nom, et ne se mêle pas à la suivante', () => {
  const part = (a, b, name, nature = 'Ecoulement naturel') => ({ geometry: { type: 'LineString', coordinates: [[a, 45, 3], [b, 45, 3]] }, properties: { nature, etat_de_l_objet: 'En service', name } }); // prettier-ignore
  const rows = network(
    [part(0, 1, 'la Loire'), part(1, 2, 'la Loire'), part(2, 3, 'l’Allier'), part(3, 4, null, 'Canal')],
    waterway,
    (p) => p.name,
  );
  assert.deepEqual(rows.map((r) => [r[0], unpack(r).name]), [[0, 'la Loire'], [0, 'l’Allier'], [1, '']]); // prettier-ignore
  assert.deepEqual(unpack(rows[0]).path.at(-1), [2, 45]);
});
test('réseaux : barrages, remontées et milieux', () => {
  const wall = (lon, toponyme = null) => ({ geometry: { type: 'LineString', coordinates: [[0, 45], [lon, 45]] }, properties: { toponyme } }); // prettier-ignore
  assert.deepEqual([dam(wall(0.001)), dam(wall(0.001, 'Barrage du Lac')), dam(wall(0.004))], [false, true, true]);
  const run = (nature, etat_de_l_objet = 'En service') => lift({ nature, etat_de_l_objet });
  assert.deepEqual([run('Télécabine, téléphérique'), run('Télésiège'), run('Téléski'), run('Téléski', 'Non exploité')], [2, 1, 0, null]);
  assert.deepEqual(middle(wall(0.004).geometry), [20, 450000]);
  assert.deepEqual(middle({ type: 'MultiPolygon', coordinates: [[[[1, 45, 9], [3, 47, 9]]]] }), [20000, 460000]); // prettier-ignore
});
test('page de commune : lien vers la carte des réseaux, sauf sans position', () => {
  assert.match(networksLink({ lat: 41.9267, lon: 8.7369 }, 'à Ajaccio'), /reseaux\/#c=41\.927,8\.737,12">.* à Ajaccio</);
  assert.equal(networksLink({ lat: null, lon: null }, 'à X'), '');
});
