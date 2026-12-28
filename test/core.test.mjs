import test from 'node:test';
import { estimate } from '../js/estimer.js';
import assert from 'node:assert/strict';
import {
  breaks,
  histogram,
  trend,
  inPolygon,
  toCsv,
  mergeSales,
  matches,
  distance,
  unpackSales,
  communesIn,
  partsIn,
  tilesIn,
  tileOf,
} from '../js/core.js';
import { splitCsv } from '../scripts/csv.mjs';
import { addToIndex, cutSales, packSales, parseSales } from '../scripts/ventes.mjs';

const HEADER =
  'id_mutation,date_mutation,numero_disposition,nature_mutation,valeur_fonciere,adresse_numero,adresse_suffixe,adresse_nom_voie,adresse_code_voie,code_postal,code_commune,nom_commune,code_departement,ancien_code_commune,ancien_nom_commune,id_parcelle,ancien_id_parcelle,numero_volume,lot1_numero,lot1_surface_carrez,lot2_numero,lot2_surface_carrez,lot3_numero,lot3_surface_carrez,lot4_numero,lot4_surface_carrez,lot5_numero,lot5_surface_carrez,nombre_lots,code_type_local,type_local,surface_reelle_bati,nombre_pieces_principales,code_nature_culture,nature_culture,code_nature_culture_speciale,nature_culture_speciale,surface_terrain,longitude,latitude';
const row = (o) => {
  const d = {
    id_mutation: '2024-1',
    date_mutation: '2024-03-02',
    numero_disposition: '000001',
    nature_mutation: 'Vente',
    valeur_fonciere: '200000',
    adresse_numero: '12',
    adresse_nom_voie: 'RUE DE LA PLAGE',
    code_postal: '33780',
    code_commune: '33514',
    nom_commune: 'Soulac-sur-Mer',
    id_parcelle: '33514000AH0138',
    nombre_lots: '0',
    longitude: '-1.12',
    latitude: '45.51',
    ...o,
  };
  return HEADER.split(',')
    .map((k) => d[k] ?? '')
    .join(',');
};
const parse = (...rows) => parseSales([HEADER, ...rows.map(row)].join('\n') + '\n');
const house = { code_type_local: '1', surface_reelle_bati: '100', nombre_pieces_principales: '4' };

test('une maison sur deux natures de culture ne compte ni deux fois son prix ni sa surface', () => {
  const [s, ...rest] = parse(
    { ...house, code_nature_culture: 'S', surface_terrain: '300' },
    { ...house, code_nature_culture: 'J', surface_terrain: '200' },
    { code_type_local: '3', code_nature_culture: 'S', surface_terrain: '300' },
  );
  assert.equal(rest.length, 0);
  assert.deepEqual([s.kind, s.price, s.area, s.land, s.ppm2, s.note], ['maison', 200000, 100, 500, 2000, null]);
  assert.equal(s.addr, '12 Rue de la Plage');
});
test('deux appartements identiques vendus ensemble : vente groupée', () => {
  const apt = { code_type_local: '2', surface_reelle_bati: '40', nombre_pieces_principales: '2' };
  const [s] = parse(apt, apt);
  assert.deepEqual([s.kind, s.area, s.note], ['appartement', 80, 'groupee']);
});
test('terrain, mixte, nature hors vente, prix symbolique, prix absent', () => {
  assert.deepEqual((({ kind, ppm2 }) => [kind, ppm2])(parse({ surface_terrain: '1000', code_nature_culture: 'AB' })[0]), ['terrain', 200]);
  const m = parse(house, { code_type_local: '4', surface_reelle_bati: '50' })[0];
  assert.deepEqual([m.kind, m.ppm2], ['mixte', null]);
  assert.equal(parse({ ...house, nature_mutation: 'Echange' })[0].note, 'nature');
  assert.equal(parse({ ...house, valeur_fonciere: '1' })[0].note, 'symbolique');
  assert.equal(parse({ ...house, valeur_fonciere: '' }).length, 0);
});
test('vente sur plan : ni terrain, ni prix au m²', () => {
  const [s] = parse({ nature_mutation: "Vente en l'état futur d'achèvement", surface_terrain: '900', code_nature_culture: 'S' });
  assert.deepEqual([s.kind, s.ppm2, s.price], ['plan', null, 200000]);
  assert.ok(matches(s, { type: 'autre' }) && !matches(s, { type: 'terrain' }));
  assert.equal(unpackSales(JSON.parse(JSON.stringify(packSales([s]))))[0].kind, 'plan');
});
test('export : décimales à la française, lisibles par un tableur', () => {
  const line = toCsv(parse({ ...house, valeur_fonciere: '200050' }))
    .split('\n')[1]
    .split(';');
  assert.deepEqual([line[3], line[7], line[14]], ['200050', '2000,5', '-1,12']);
});
test('les dispositions distinctes s’additionnent', () => {
  assert.equal(parse(house, { surface_terrain: '10', numero_disposition: '000002', valeur_fonciere: '5000' })[0].price, 205000);
});
test('format compact : aller-retour sans perte, doublons entre communes écartés', () => {
  const list = parse(
    house,
    { id_mutation: '2024-2', surface_terrain: '10', longitude: '', latitude: '' },
    { ...house, id_mutation: '2024-3', nature_mutation: 'Echange', id_parcelle: '33514000AB0001' },
    { id_mutation: '2024-3', nature_mutation: 'Echange', id_parcelle: '33544000AB0002', surface_terrain: '9' },
  );
  const back = unpackSales(JSON.parse(JSON.stringify(packSales(list))));
  assert.deepEqual(
    back.map((s) => ({ ...s, items: s.items })),
    list.sort((a, b) => (a.id < b.id ? -1 : 1)),
  );
  assert.equal(mergeSales([list, back]).length, 3);
});
test('numéro cadastral fictif ignoré', () => assert.equal(parse({ ...house, adresse_numero: '9003' })[0].addr, 'Rue de la Plage'));
test('CSV avec guillemets', () => assert.deepEqual(splitCsv('a,"b,""c""",d'), ['a', 'b,"c"', 'd']));
test('filtres', () => {
  const [s] = parse(house);
  const f = { type: 'logement', from: 2023, to: 2024 };
  assert.ok(matches(s, f));
  assert.ok(!matches(s, { ...f, priceMax: 100000 }));
  assert.ok(!matches(s, { ...f, type: 'terrain' }));
});
test('statistiques', () => {
  assert.deepEqual(breaks([100, 200, 300, 400, 500, 600]), [200, 300, 400, 500]);
  const v = Array.from({ length: 300 }, (_, i) => 1000 + i * 10),
    h = histogram(v);
  assert.equal(
    h.counts.reduce((a, b) => a + b),
    300,
  );
  assert.equal(
    trend([
      { date: '2024-01-01', ppm2: 1 },
      { date: '2025-01-01', ppm2: 1 },
    ]).points.length,
    3,
  );
  assert.ok(
    inPolygon(1, 1, [
      [0, 0],
      [2, 0],
      [2, 2],
      [0, 2],
    ]),
  );
  assert.ok(
    !inPolygon(3, 1, [
      [0, 0],
      [2, 0],
      [2, 2],
      [0, 2],
    ]),
  );
  assert.ok(Math.abs(distance(0, 45, 0, 46) - 111195) < 100);
});
test('estimation : retrouve le prix local et refuse sans comparables', () => {
  const [s] = parse(house);
  const near = Array.from({ length: 30 }, (_, i) => ({ ...s, id: 'n' + i, ppm2: 2900 + i * 7, lon: -1.12 + i * 1e-5 }));
  const far = Array.from({ length: 30 }, (_, i) => ({ ...s, id: 'f' + i, ppm2: 9000, lon: -1.09 }));
  const e = estimate([...near, ...far], { kind: 'maison', area: 100, lon: -1.12, lat: 45.51 });
  assert.ok(e.ok && e.ppm2 > 2900 && e.ppm2 < 3110 && e.low <= e.mid && e.mid <= e.high);
  assert.equal(estimate(near, { kind: 'appartement', area: 100, lon: -1.12, lat: 45.51 }).ok, false);
});
test('format compact : locaux multiples, numéros bis, parcelle hors commune', () => {
  const list = parse(
    { ...house, adresse_numero: '4', adresse_suffixe: 'B' },
    { code_type_local: '3', surface_reelle_bati: '0' },
    { id_mutation: '2025-77', code_type_local: '1', surface_reelle_bati: '80' },
    { id_mutation: '2025-77', code_type_local: '4', surface_reelle_bati: '30', id_parcelle: '33544000ZZ0001' },
  );
  const back = unpackSales(JSON.parse(JSON.stringify(packSales(list))));
  const bag = (s) => ({ ...s, parcels: [...s.parcels].sort(), items: s.items.map((i) => JSON.stringify(i)).sort() });
  assert.deepEqual(back.map(bag), list.map(bag));
  assert.equal(back[0].addr, '4b Rue de la Plage');
});
test('grande commune : chaque quartier contient toutes les ventes de son cadre et de ses parcelles', () => {
  const [s] = parse(house);
  const at = (i) => ({ lon: -1.2 + (i % 97) * 1e-3, lat: 45.4 + (i % 89) * 1e-3 }),
    id = (i) =>
      `33514000${String.fromCharCode(65 + (i % 97) / 10)}${String.fromCharCode(65 + (i % 89) / 10)}${String(i % 1000).padStart(4, '0')}`;
  const sales = Array.from({ length: 9000 }, (_, i) => ({
    ...s,
    ...(i % 500 ? at(i) : { lon: null, lat: null }),
    id: `2025-${i}`,
    ppm2: 1000 + i,
    parcel: id(i),
    parcels: i % 7 ? [id(i)] : [id(i), id(i + 40), '33544000AB0001'],
  }));
  assert.equal(cutSales(sales.slice(0, 4000), '33514'), null);
  const { parts, cut } = cutSales(sales, '33514');
  assert.ok(parts.length > 3 && parts.length === cut.p.length && parts.every((l) => l.length < 4000));
  assert.equal(cut.m.maison, 5499.5);
  const read = (box, parcel) =>
    new Set(
      partsIn('33514', cut, box, parcel).flatMap((p) => {
        const [v, i] = p.split('-');
        assert.equal(v, cut.v);
        return parts[i].map((x) => x.id);
      }),
    );
  for (const box of [
    [-1.17, 45.42, -1.165, 45.43],
    [-1.2, 45.4, -1.1, 45.5],
    [-1.1501, 45.4499, -1.15, 45.45],
  ]) {
    const got = read(box),
      want = sales.filter((x) => x.lon !== null && x.lon >= box[0] && x.lon <= box[2] && x.lat >= box[1] && x.lat <= box[3]);
    assert.ok(want.every((x) => got.has(x.id)));
  }
  for (const p of [id(40), id(47), '33544000AB0001']) {
    const got = read([1, 1, 0, 0], p);
    assert.ok(sales.filter((x) => x.parcels.includes(p)).every((x) => got.has(x.id)));
  }
  assert.deepEqual(partsIn('33514', cut, [2, 48, 3, 49]), []);
  assert.deepEqual(partsIn('33514', undefined, [2, 48, 3, 49]), ['']);
});
test('repérage des communes du cadre, la plus proche du centre en tête', () => {
  const [a] = parse(house),
    b = { ...a, com: '33544', city: 'Vensac', lon: -1.05, lat: 45.41 },
    index = {};
  addToIndex(index, [a, b]);
  assert.deepEqual(Object.keys(index).sort(), [tileOf(-1.05, 45.41)]);
  assert.notEqual(tileOf(-1.05, 45.41), tileOf(-0.95, 45.41));
  const box = [-1.13, 45.4, -1.04, 45.52],
    found = communesIn(
      tilesIn(box).map((k) => index[k] || {}),
      box,
    );
  assert.deepEqual(found.map((c) => c.code).sort(), ['33514', '33544']);
  assert.deepEqual(
    communesIn(Object.values(index), [-1.125, 45.505, -1.115, 45.515]).map((c) => c.name),
    ['Soulac-sur-Mer'],
  );
});
