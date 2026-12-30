import test from 'node:test';
import assert from 'node:assert/strict';
import './page.mjs';
import { crimes, dbf, particles, toSea } from '../scripts/milieu.mjs';
import { capped } from '../js/plafond.js';
import { livingSection } from '../scripts/vivre.mjs';

test('sécurité : dernière année, un indicateur par fait, rien quand l’effectif est masqué', async () => {
  const row = (code, year, what, diff, rate) => `"${code}";${year};"${what}";"${diff}";${rate}`;
  const out = await crimes([
    'CODGEO_2026;annee;indicateur;est_diffuse;taux_pour_mille',
    row('33063', 2024, 'Vols dans les véhicules', 'diff', '9,99'),
    row('33063', 2025, 'Vols dans les véhicules', 'diff', '20,94'),
    row('33514', 2025, 'Cambriolages de logement', 'ndiff', 'NA'),
    row('33514', 2025, 'Violences physiques hors cadre familial', 'diff', '5,5'),
    row('33514', 2025, 'Violences sexuelles', 'diff', '1'),
  ]);
  assert.deepEqual(out, { year: 2025, camb: {}, vols: {}, viol: { 33514: 5.5 }, degr: {}, vehi: { 33063: 20.9 } });
  await assert.rejects(crimes(['autre;chose']), /format/);
});
test('air : particules les plus fines de la dernière année, même si le nom contient une virgule', async () => {
  const head = 'date_mesure,geocode_commune,libelle_commune,polluant,valeur';
  const out = await particles([
    head,
    '2023-01-01,33063,Bordeaux,PM2.5,9',
    '2024-01-01,33063,Bordeaux,PM10,13.8',
    '2024-01-01,33063,Bordeaux,PM2.5,8.3338',
    '2024-01-01,2A004,"A, B",PM2.5,7',
  ]);
  assert.deepEqual(out, { year: 2024, pm25: { 33063: 8.3, '2A004': 7 } });
  await assert.rejects(particles(['a,b']), /format/);
});
test('mer : colonne d’un fichier dBase, puis distance à la commune du littoral la plus proche', () => {
  const field = (name, size) => {
    const b = Buffer.alloc(32);
    b.write(name, 'latin1');
    b[16] = size;
    return b;
  };
  const rows = Buffer.from(' ab33514 cd17306', 'latin1'),
    head = Buffer.alloc(32);
  head.writeUInt32LE(2, 4);
  head.writeUInt16LE(32 * 3 + 1, 8);
  head.writeUInt16LE(8, 10);
  const file = Buffer.concat([head, field('ID', 2), field('INSEE_COM', 5), Buffer.from([13]), rows]);
  assert.deepEqual(dbf(file, 'INSEE_COM'), ['33514', '17306']);
  assert.throws(() => dbf(file, 'AUTRE'), /absente/);
  const at = (code, lon) => ({ code, lon, lat: 45 });
  assert.deepEqual(toSea([at('a', 0), at('b', 1), at('c', 0.001)], new Set(['a'])), { a: 0, b: 79, c: 1 });
});
test('loyers plafonnés : la commune, ses arrondissements, ou une partie seulement', () => {
  assert.match(capped('75111').url, /paris/);
  assert.match(capped('69383').url, /rhone/);
  assert.match(capped('93059').url, /plaine-commune/); // réunie à Saint-Denis, mais a encore sa page
  assert.match(capped('38151').text, /une partie de cette commune/);
  assert.equal(capped('33514'), null);
  assert.equal(capped(undefined), null);
});
test('page d’une commune : recul de la côte et loyers plafonnés sont dits, seulement où il le faut', () => {
  const rows = [{ group: 'Habitants', label: 'Habitants', value: '10', france: '' }];
  assert.match(livingSection({ rows, coast: true }, 'à X', '64024'), /Recul de la côte.*Loyers plafonnés.*pyrenees-atlantiques/);
  assert.doesNotMatch(livingSection({ rows, coast: false }, 'à X', '33514'), /Recul|plafonnés/);
});
