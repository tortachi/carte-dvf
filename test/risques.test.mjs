import test from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { network } from './page.mjs';
import { editions, rents, table, zonesOf } from '../scripts/build-loyers.mjs';
import { dangers, disasterName, inSentence } from '../js/dangers.js';
import { risksSection } from '../scripts/risques.mjs';
import { pack } from '../scripts/build-risques.mjs';
import { disasters, townRisks, wholeCity } from '../js/catnat.js';
const { insist, lastGood, section, sortRisks } = await import('../js/risques.js');
const points = await import('../js/points.js');
const { rentFor, rentText } = await import('../js/loyers.js');
const { clayTile, directory, tileId } = await import('../js/argile.js');

test('risques : ce qui touche l’adresse, puis ce qui n’est connu que pour la commune', () => {
  const r = (libelleStatutAdresse, present = true, libelle = 'Inondation') => ({ present, libelle, libelleStatutAdresse });
  const { here, town } = sortRisks({
    risquesNaturels: {
      seisme: r('Risque Existant - faible', true, 'Séisme'),
      retraitGonflementArgile: r('Risque Existant - important'),
      inondation: r('Risque non Connu'),
      avalanche: r(null, false),
    },
    risquesTechnologiques: { icpe: r('Risque non Concerne'), pollutionSols: r('Risque Concerne') },
  });
  assert.deepEqual(
    here.map((x) => [x.name, x.level]),
    [
      ['Sols argileux (fissures possibles)', 'important'],
      ['Site ou sol pollué à proximité', ''],
      ['Séisme', 'faible'],
    ],
  );
  assert.deepEqual(town, [{ name: 'Inondation' }]);
});
test('catastrophes : regroupées par type, sans doublon, avec la dernière', () => {
  const row = (code, date, type) => ({ code_national_catnat: code, date_debut_evt: date, libelle_risque_jo: type });
  assert.deepEqual(
    disasters([
      row('A', '01/07/2003', 'Sécheresse'),
      row('A', '01/07/2003', 'Sécheresse'),
      row('B', '01/05/2011', 'Sécheresse'),
      row('C', '27/02/2010', 'Submersion'),
    ]),
    [
      ['Sécheresse', 2, '2011-05-01'],
      ['Submersion', 1, '2010-02-27'],
    ],
  );
  assert.deepEqual(['75111', '13201', '69383', '33063'].map(wholeCity), ['75056', '13055', '69123', '33063']);
});
test('Géorisques : on insiste, puis on renonce', async () => {
  let n = 0;
  network(() => (++n < 3 ? undefined : { ok: 1 }));
  assert.deepEqual(await insist('https://x', 4, 1), { ok: 1 });
  network(() => undefined);
  await assert.rejects(insist('https://x', 2, 1));
});
test('loyers : lecture des fichiers des observatoires', () => {
  const rows = table(
    'agglomeration;Zone_calcul;Zone_complementaire;Type_habitat;epoque_construction_homogene;anciennete_locataire_homogene;nombre_pieces_local;nombre_pieces_homogene;loyer_1_quartile;loyer_median;loyer_3_quartile;nombre_observations\n' +
      ';;;;;;;Appart 2P;10;12,5;14;900\n;L1.1.02;;Appartement;;;;;9;11;13;80\n;;;Maison;;;;;8;9;10;12\n;;;;1. Avant 1946;;;Appart 2P;1;2;3;900\n',
  );
  assert.deepEqual(rents(rows), { '': { A2: [10, 12.5, 14, 900] }, 2: { A: [9, 11, 13, 80] } });
  const zones = zonesOf(table('INSEE;LIBCOM;IRIS;ZONE\n33063;B;1;01\n33063;B;2;02\n1004;A;;02\n'));
  assert.deepEqual(zones, { 33063: '', '01004': '2' });
  const url = (y) => ({ url: `https://x/Base_OP_${y}_L1.zip` });
  assert.deepEqual(editions([url(2024), url(2025), { url: 'autre.csv' }])[0][1].map((e) => e[0]), [2025, 2024]); // prettier-ignore
});
test('loyers : la bonne taille, sinon le type entier ; rien sans observatoire', () => {
  const d = { com: { 33063: 'L1', '01004': 'L1-2' }, zones: { L1: { an: 2025, A: [9, 11, 13, 80], A2: [10, 12, 14, 900] }, 'L1-2': { an: 2025, A4: [8, 9, 10, 60, 1] } } }; // prettier-ignore
  const flat = { kind: 'appartement', rooms: 2, area: 50 };
  assert.deepEqual([rentFor(d, '33063', flat).mid, rentFor(d, '33063', { ...flat, rooms: 3 }).mid], [12, 11]);
  assert.equal(rentFor(d, '01004', { ...flat, rooms: 7 }).wide, true);
  assert.equal(rentFor(d, '33063', { ...flat, kind: 'maison' }), null);
  assert.equal(rentFor(d, '99999', flat), null);
  const text = (r) => rentText(r, flat, 144000).map((e) => e.textContent).join(' '); // prettier-ignore
  assert.match(text(rentFor(d, '33063', flat)), /Autour de 600.*500.*700.*5,0\u00a0% par an/);
  assert.match(text(null), /Aucun observatoire/);
  assert.match(
    rentText(null, flat, 144000, '33063')
      .map((e) => e.textContent)
      .join(' '),
    /loyer maximal/,
  );
});
test('argiles : numéros de tuiles et lecture partielle du fichier', async () => {
  assert.deepEqual([tileId(0, 0, 0), tileId(1, 0, 1), tileId(1, 1, 1), tileId(1, 1, 0), tileId(2, 0, 0)], [0, 2, 3, 4, 5]);
  const dir = Uint8Array.from([2, 1, 2, 1, 1, 30, 25, 1, 0]); // tuiles 1 et 3, à la suite l'une de l'autre
  assert.deepEqual(directory(dir), [[1, 1, 30, 0], [3, 1, 25, 30]]); // prettier-ignore
  const tile = gzipSync(Buffer.from('contenu')),
    root = gzipSync(Buffer.from([1, 1, 1, tile.length, 1])),
    head = Buffer.alloc(127);
  head.write('PMTiles', 'latin1');
  head[7] = 3;
  [[8, 127], [16, root.length], [40, 0], [48, 0], [56, 127 + root.length]].forEach(([i, v]) => head.writeBigUInt64LE(BigInt(v), i)); // prettier-ignore
  const file = Buffer.concat([head, root, tile]);
  let partial = false;
  globalThis.fetch = async (_, { headers }) => {
    const [a, b] = headers.Range.match(/\d+/g).map(Number);
    return new Response(partial ? file.subarray(a, b + 1) : file, { status: partial ? 206 : 200 });
  };
  await assert.rejects(clayTile(1, 0, 0), /HTTP 200/); // le fichier entier n'est jamais téléchargé
  partial = true;
  assert.equal(Buffer.from(await clayTile(1, 0, 0)).toString(), 'contenu');
  assert.equal(await clayTile(1, 1, 1), null);
});

test('risques : la dernière bonne réponse sert quand le service échoue, avec sa date', async () => {
  const had = globalThis.localStorage,
    kept = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) },
  });
  const down = () => Promise.reject(new Error('panne'));
  try {
    await assert.rejects(lastGood('a', down));
    assert.deepEqual(await lastGood('a', async (tries) => tries), [4, null]);
    assert.deepEqual(await lastGood('a', async (tries) => tries), [2, null]); // une copie en réserve : moins d'essais
    const [d, t] = await lastGood('a', down);
    assert.ok(d === 2 && Date.now() - t < 5000);
    await assert.rejects(lastGood('b', down));
    kept.set('risques', JSON.stringify([{ k: 'a', t: Date.now() - 200 * 864e5, d: 1 }]));
    await assert.rejects(lastGood('a', down)); // trop ancienne
    for (let i = 0; i < 60; i++) await lastGood(`k${i}`, async () => i);
    assert.equal(JSON.parse(kept.get('risques')).length, 40);
  } finally {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: had });
  }
});

test('risques préparés : noms écrits une fois, relus par commune, arrondissement compris', () => {
  const row = { code_national_catnat: 'A', date_debut_evt: '01/07/2003', libelle_risque_jo: 'Inondations et/ou Coulées de Boue' };
  const file = pack(
    ['13055', '13001'],
    new Map([['13055', ['Séisme', 'Séisme', 'Radon']]]),
    new Map([['13055', [row, row]]]),
    '2026-12-01',
  );
  assert.deepEqual(townRisks(file, '13208'), {
    risks: ['Séisme', 'Radon'],
    disasters: [['Inondations ou coulées de boue', 1, '2003']],
    date: '2026-12-01',
  });
  assert.deepEqual(townRisks(file, '13001').disasters, []);
  assert.equal(townRisks(file, '13999'), undefined);
});

test('risques d’une commune : des noms simples, et une section qui se tait sans données', () => {
  const names = [
    'Inondation',
    "Par une crue à débordement lent de cours d'eau",
    'Par submersion marine',
    'Tassements différentiels',
    'Autre risque',
    'Inconnu <b>',
  ];
  assert.deepEqual(dangers(names), ['Inondation', 'Submersion par la mer', 'Sols argileux (fissures possibles)', 'Inconnu <b>']);
  assert.equal(inSentence(['Séisme', 'Feu de forêt']), 'séisme, feu de forêt');
  assert.equal(disasterName('Sécheresse'), 'Sécheresse');
  const row = { code_national_catnat: 'A', date_debut_evt: '01/07/2003', libelle_risque_jo: 'Sécheresse' },
    file = pack(['75056', '33001'], new Map([['75056', names]]), new Map([['75056', [row]]]), '2026-12-01');
  const paris = risksSection(file, '75111', 'à Paris', '../');
  assert.match(paris, /1 catastrophe naturelle reconnue</);
  assert.match(paris, /ville entière.*lue en décembre 2026/);
  assert.ok(!paris.includes('Inconnu <b>'));
  assert.match(risksSection(file, '33001', 'à Abzac', ''), /ne dit rien des risques.*Aucune catastrophe/s);
  assert.equal(risksSection(null, '33001', '', '') + risksSection(file, '33002', '', ''), '');
});

test('commune fusionnée : risques de la commune nouvelle, catastrophes de l’ancienne', () => {
  const row = (code) => ({ code_national_catnat: code, date_debut_evt: '28/02/2010', libelle_risque_jo: 'Sécheresse' }),
    former = new Map([
      ['85307', ['85001', "L'Aiguillon"]],
      ['12076', ['12218', 'Conques']],
    ]),
    file = pack(
      ['85001', '85307', '12076', '12218'],
      new Map([['85001', ['Séisme']]]),
      new Map([
        ['85001', [row('A'), row('B')]],
        ['85307', [row('A')]],
        ['12076', [row('C')]],
      ]),
      '2026-12-01',
      former,
    );
  const old = townRisks(file, '85307');
  assert.deepEqual([old.risks, old.disasters, old.now], [['Séisme'], [['Sécheresse', 1, '2010']], "L'Aiguillon"]);
  assert.equal(townRisks(file, '85001').now, undefined);
  assert.equal(townRisks(file, '85001').disasters[0][1], 2);
  assert.equal(townRisks(file, '12218').disasters[0][1], 1); // pas encore dans la base : histoire de l'ancienne
  assert.match(risksSection(file, '85307', '', ''), /commune nouvelle « L&#39;Aiguillon »|commune nouvelle « L'Aiguillon »/);
});

test('risques : ceux de la commune d’abord, quand l’adresse se fait attendre', () => {
  const town = { declared: ['Inondation', 'Séisme'], catnat: [['Sécheresse', 2, '2022']], ready: { date: '2026-12-28' } };
  const read = (l) => l.map((x) => x.textContent ?? x).join(' ');
  const wait = read(section({ ...town, pending: true }));
  assert.match(wait, /^2 risques dans la commune .*Le détail à cette adresse est demandé….*2 catastrophes naturelles reconnues/);
  assert.match(read(section(town)), /ne répond pas en ce moment/);
  assert.match(read(section({ ...town, report: { here: [], town: [] } })), /^aucun connu à l’adresse/);
});

test('risques : un même risque porte le même nom à l’adresse et dans la commune', () => {
  const r = { present: true, libelle: 'Intitulé officiel', libelleStatutAdresse: 'Risque Existant - modéré' };
  const { here } = sortRisks({
    risquesNaturels: {
      risqueCotier: r,
      mouvementTerrain: r,
      radon: r,
      cyclone: r,
      retraitGonflementArgile: r,
      feuForet: r,
      reculTraitCote: r,
    },
    risquesTechnologiques: { nucleaire: r, risqueMinier: r },
  });
  const town = [
    'Par submersion marine',
    'Mouvement de terrain',
    'Radon',
    'Cyclone/ouragan (vent)',
    'Tassements différentiels',
    'Feu de forêt',
    'Recul du trait de côte et de falaises',
    'Nucléaire',
    'Risques miniers',
  ];
  assert.deepEqual(here.map((x) => x.name).sort(), dangers(town).sort());
  assert.ok(!points.risks({ here, town: [] }, null).some((x) => /Radon/.test(x.text ?? x))); // un radon modéré n'est pas un point à vérifier
});
