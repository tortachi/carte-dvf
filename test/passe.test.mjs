import { test } from 'node:test';
import assert from 'node:assert/strict';
import { around, curve, drawable, every, points, tale } from '../js/passe.js';
import { DEFAULTS, ERAS, PLACES, era, readView, sample, tiles, writeView } from '../js/epoques.js';
import { chosen, history, latest, sheet } from '../scripts/build-population.mjs';
import { markup, pastSection, since68, withColumn } from '../scripts/histoire.mjs';
import { growth } from '../js/indicators.js';

const plain = (s) => s.replace(/[\u202f\u00a0]/g, ' ');
const file = { years: [1876, 1886, 1901, 1921, 1954, 1968, 1999, 2025], com: { 33001: [100, 120, 110, 90, 80, 60, 90, 150], 33002: [900, 800, 700, 600, 500, 400, 300, 200], '2A001': [null, null, null, null, 50, 60, 70, 65], 55307: [253, 265, 200, 0, 0, 0, 0, 0] } }; // prettier-ignore
test('population : points connus, phrases justes', () => {
  assert.deepEqual(points(file, '2A001')[0], [1954, 50]);
  assert.deepEqual([points(null, 'x'), points(file, 'x')], [[], []]);
  const say = (c) => plain(tale(points(file, c)).join(' '));
  assert.equal(say('33001'), '100 habitants en 1876, 150 en 2025. Jamais autant d’habitants qu’en 2025. Le plus bas : 60, en 1968.');
  assert.equal(say('33002'), '900 habitants en 1876, 200 en 2025. C’est moins de la moitié d’autrefois.');
  assert.match(say('2A001'), /Le plus haut : 70, en 1999\.$/);
  assert.match(say('55307'), /Le plus haut : 265, en 1886\./);
});
test('population : le recensement d’une époque, jamais à plus de dix ans', () => {
  const l = points(file, '33001');
  assert.deepEqual([around(l, 1954)[0], around(l, Infinity)[0], around(l, 1990)[0]], [1954, 2025, 1999]);
  assert.deepEqual([around(l, null), around(l, 1937), around([], 1954)], [null, null, null]);
});
test('population : une courbe dessinée une fois pour la carte et pour les pages', () => {
  const l = points(file, '33001'),
    svg = markup(curve(l));
  assert.match(svg, /^<svg class="pop" viewBox="0 0 400 190" role="img" aria-label="Habitants de 1876 à 2025">/);
  assert.doesNotMatch(svg, /NaN|undefined/);
  assert.doesNotMatch(markup(curve(points(file, '55307'))), /NaN/);
  assert.equal(drawable(points(file, '2A001')), false);
  assert.match(plain(every(l)), /^1876 : 100, 1886 : 120/);
  const page = pastSection(file, { code: '33001', lat: 45, lon: -1 }, 'à X');
  assert.match(page, /<h2>Autrefois à X<\/h2>.*Tous les recensements.*autrefois\/#c=45\.0000,-1\.0000,14/s);
  assert.match(pastSection(null, { code: '97601', lat: -12, lon: 45 }, 'à Y'), /^<h2>Autrefois à Y<\/h2><p><a/);
  assert.equal(pastSection(null, { code: '1', lat: null, lon: null }, 'à Z'), '');
});
test('population : évolution depuis 1968, sans les très petites communes', () => {
  assert.deepEqual(since68([file]), { 33001: 150, 33002: -50, '2A001': 8.3 });
  const raw = withColumn({ fields: ['pop'], years: {}, com: { 33001: [150], 33009: [7] } }, 'p68', 2025, { 33001: 150 });
  assert.deepEqual([raw.fields, raw.years.p68, raw.com], [['pop', 'p68'], 2025, { 33001: [150, 150], 33009: [7, null] }]);
  assert.equal(withColumn(null, 'p68', 1, { a: 1 }), null);
  assert.deepEqual(withColumn({ fields: ['pop'] }, 'p68', undefined, {}), { fields: ['pop'] });
  assert.deepEqual(
    [-12.4, 0, 45, 420].map((x) => plain(growth(x))),
    ['−12 %', '0 %', '+45 %', '× 5,2'],
  );
});
test('population : le classeur de l’INSEE, lu sans dépendance', () => {
  const strings = '<sst><si><t>CODGEO</t></si><si><t>PMUN2025</t></si><si><t>PSDC1968</t></si><si><t>PTOT1876</t></si><si><t>01001</t></si><si><t>2A001</t></si><si><t>PMUN2024</t></si></sst>', // prettier-ignore
    xml = '<row r="1"><c r="A1" s="1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>6</v></c><c r="D1" t="s"><v>2</v></c><c r="E1" t="s"><v>3</v></c></row><row r="2"><c r="A2" t="s"><v>4</v></c><c r="B2" t="n"><v>889</v></c><c r="C2" t="n"><v>1</v></c><c r="D2"><v>347</v></c><c r="E2"><v>604</v></c></row><row r="3"><c r="A3" t="s"><v>5</v></c><c r="B3"><v>9</v></c></row><row r="4"></row>'; // prettier-ignore
  assert.deepEqual(history(sheet(xml, strings)), {
    '01': { years: [1876, 1968, 2025], com: { '01001': [604, 347, 889] } },
    '2A': { years: [1876, 1968, 2025], com: { '2A001': [null, null, 9] } },
  });
  assert.throws(() => history([]), /en-tête/);
  assert.deepEqual([1999, 2006, 2010, 2024, 2025].filter((y) => chosen(y, 2025)), [1999, 2010, 2025]); // prettier-ignore
  assert.match(latest('x/base-pop-historiques-1876-2024.xlsx y/base-pop-historiques-1876-2025.xlsx'), /3698339\/base-pop-historiques-1876-2025\.xlsx$/); // prettier-ignore
  assert.throws(() => latest(''), /aucun fichier/);
});
test('époques : tuiles, adresse et lieux', () => {
  assert.equal(new Set(ERAS.map((e) => e.id)).size, ERAS.length);
  assert.match(tiles(era('1950')), /LAYER=ORTHOIMAGERY\.ORTHOPHOTOS\.1950-1965&STYLE=BDORTHOHISTORIQUE&FORMAT=image\/png$/);
  assert.match(sample(era('auj'), [2.2385, 48.8915]), /TILEMATRIX=14&TILEROW=5634&TILECOL=8293/);
  assert.match(sample(era('cassini'), [0, 45], 3), /TILEMATRIX=6&/);
  for (const [name, , lat, lon, zoom] of PLACES) assert.ok(lat > 0 && lat < 52 && lon > -53 && lon < 10 && zoom < 18, name);
  assert.deepEqual(readView(''), { ...DEFAULTS, at: null });
  const hash = writeView({ lat: 45.5, lng: -1.1 }, 15, { avant: '1965', apres: 'cassini' });
  assert.deepEqual(readView(hash), { avant: '1965', apres: 'cassini', at: { center: [-1.1, 45.5], zoom: 15 } });
  assert.deepEqual(readView('#c=99,0,5&a=toString&b=1700'), { ...DEFAULTS, at: null });
});
