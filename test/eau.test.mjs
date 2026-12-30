import test from 'node:test';
import assert from 'node:assert/strict';
import './page.mjs';
import { water } from '../scripts/eau.mjs';
const { EXTRA, PROFILE } = await import('../js/indicators.js');

const q = (...c) => c.map((x) => `"${x}"`).join(',');
const tables = {
  PLV: [
    'cddept,cdreseau,referenceprel,plvconformitebacterio,plvconformitechimique',
    ...[1, 2, 3, 4].map((i) => q('033', 'A', `a${i}`, 'C', 'C')),
    q('033', 'A', 'usine', 'C', 'N'),
    q('033', 'B', 'usine', 'C', 'N'),
  ],
  RESULT: [
    'cddept,referenceprel,cdparametresiseeaux,cdparametre,libmajparametre,valtraduite',
    q('033', 'a1', 'NO3', '1340', 'NITRATES', '10.000000'),
    q('033', 'usine', 'NO3', '1340', 'NITRATES', '20.000000'),
    q('033', 'a1', 'PESTOT', '6276', 'TOTAL', '0.000000'),
    q('033', 'a2', 'PESTOT', '6276', 'TOTAL', '0.123400'),
    q('033', 'a2', 'PH', '1302', 'PH', '7.500000'),
    q('033', 'a3', 'TH', '7972', 'TITRE', ''),
    q('033', 'a3', 'TH', '7972', 'TITRE', '2367.000000'),
    q('033', 'a1', 'SPFAS', '8847', 'SOMME', '0.000100'),
    q('033', 'inconnu', 'SPFAS', '8847', 'SOMME', '9.000000'),
  ],
  COM_UDI: [
    'inseecommune,nomcommune,quartier,cdreseau',
    q('33063', 'X', 'Nord', 'A'),
    q('33063', 'X', 'Sud', 'A'),
    q('33063', 'X', '-', 'B'),
    q('33001', 'Y', '-', 'B'),
    q('33002', 'Z', '-', 'inconnu'),
  ],
};

test('eau : une usine compte pour chaque réseau, un réseau une fois par commune', async () => {
  const out = await water((name) => tables[name]);
  // 33063 : 5 contrôles sur le réseau A et 1 sur B, dont 4 conformes ; 33001 a trop peu de contrôles.
  assert.deepEqual(out.eau, { 33063: 66.7 });
  assert.deepEqual(out.nitr, { 33001: 20, 33063: 16.7 });
  assert.deepEqual(out.pest, { 33063: 0.062 });
  assert.deepEqual(out.pfas, { 33063: 0.001 }, 'des traces infimes ne sont pas « non détectés »');
  assert.deepEqual(out.dur, {}, 'sans analyse, ou avec une faute de saisie, rien n’est affiché');
});
test('eau : une colonne disparue arrête la source', async () => {
  await assert.rejects(
    water((name) => (name === 'RESULT' ? ['autre'] : tables[name])),
    /colonne referenceprel absente/,
  );
});
test('eau : zéro veut dire non détecté, et chaque limite est dite', () => {
  assert.equal(EXTRA.pest.f(0), 'non détectés');
  assert.equal(EXTRA.pest.f(0.062), '0,062 µg/L');
  assert.equal(EXTRA.nitr.f(16.7), '16,7 mg/L');
  assert.equal(EXTRA.dur.f(32.4), '32 °f', 'une valeur courte : le tableau tient dans le panneau');
  for (const k of ['nitr', 'pest', 'pfas']) assert.match(EXTRA[k].note, /limite est de/);
  assert.deepEqual(PROFILE['Eau du robinet'], ['eau', 'nitr', 'pest', 'pfas', 'dur']);
});
