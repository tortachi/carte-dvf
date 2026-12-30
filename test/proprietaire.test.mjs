import test from 'node:test';
import assert from 'node:assert/strict';
import { checkHeader, latest, owner, Towns } from '../scripts/build-proprietaires.mjs';
import { kindOf, ownersOf } from '../js/proprietaire.js';

const line = (dep, dir, com, prefix, section, plot, right, siren, group, form, short, name) =>
  [
    dep,
    dir,
    com,
    'X',
    prefix,
    section,
    plot,
    '',
    '',
    '',
    '',
    '',
    '',
    '10',
    'A',
    'S',
    '10',
    right,
    'PB',
    siren,
    group,
    form,
    short,
    name,
  ].join(';');
const NONE = '0 - Personnes morales non remarquables ';

test('propriétaires : aucun nom de particulier n’est repris', () => {
  const name = (...a) => owner(...a)[1];
  for (const [siren, form, label] of [
    ['410544621', '6540', 'JASMIN'], // société civile : souvent un nom de famille
    ['410544621', '6534', 'GFA HERITIERS ESCURE'],
    ['U27052055', '9900', 'CONSORTS CLAUZEL'],
    ['U27052055', '9900', 'DUPONT JEAN POUR LA SUCCESSION DUPONT EVA'],
    ['U27052055', '9900', 'DUPONT JEAN'],
    ['U27052055', '9900', 'ASS DES HERITIERS DUPONT'],
    ['U27052055', '5710', 'HOLDING GERANT MR DUPONT JEAN'],
    ['410544621', '5710', 'SAS MME DUPONT'],
    ['410544621', '1000', 'DUPONT JEAN'],
  ])
    assert.equal(name(siren, NONE, form, 'X', label), '', label);
  assert.equal(name('318208881', '7 - Copropriétaires', '5710', 'SAS', 'CABINET DUPONT'), '');
  assert.equal(name('781712872', NONE, '5599', 'SA', 'CIE  INDUSTRIELLE  '), 'CIE INDUSTRIELLE');
  assert.equal(name('U27052055', NONE, '9900', 'AUPM', 'SYNDICAT INTERCOM ADDUCTION EAU'), 'SYNDICAT INTERCOM ADDUCTION EAU');
  assert.equal(name('U27052055', '4 - Commune', '7210', 'COM', 'COMMUNE D ABZAC'), 'COMMUNE D ABZAC');
  assert.deepEqual(owner('U1', NONE, '9900', 'AUPM', 'PROPRIETAIRES DU BND 063 YK0051'), [0, '', 'BND']);
  assert.deepEqual(owner('U1', '9 - Établissements publics', '9900', 'AUPM', 'LES COPROPRIETAIRES DE BK 123'), [0, '', 'BND']);
  assert.deepEqual(owner('1', '4 - Commune', '6597', 'SCEA', 'SCEA PAUL DUPONT ET FILS'), [0, '', 'SCEA']);
  assert.deepEqual(owner('U1', '1 - État', '7113', 'ETAT', 'ETAT PAR DIRECTION DE L IMMOBILIER DE L ETAT'), [1, 'ETAT PAR DIRECTION DE L IMMOBILIER DE L ETAT', 'ETAT']); // prettier-ignore
});
test('propriétaires : la fiche retrouve la parcelle dans le fichier de sa commune', () => {
  const t = new Towns(),
    P = 'P - Propriétaire',
    town = ['U1', '4 - Commune', '7210', 'COM', 'COMMUNE D ABZAC'],
    sci = ['1', NONE, '6540', 'SCI', 'JASMIN'];
  t.add(line('33', '0', '001', '', ' B', '0254', P, ...town));
  t.add(line('33', '0', '001', '', ' B', '0254', P, ...town)); // une seconde culture de la même parcelle
  t.add(line('33', '0', '001', '', ' B', '0260', P, ...town));
  t.add(line('33', '0', '001', '', ' B', '0260', P, ...sci));
  t.add(line('33', '0', '001', '', ' B', '0260', P, '2', NONE, '6540', 'SCI', 'LILAS'));
  t.add(line('33', '0', '001', '012', 'ZH', '0012', 'G - Gérant, mandataire, gestionnaire', ...town));
  t.add(line('971', '1', '101', '', 'CR', '0087', P, ...town));
  assert.deepEqual([...t.towns.keys()], ['33001', '97101']);
  const file = JSON.parse(JSON.stringify(t.pack('33001', 2026)));
  assert.deepEqual(file, [2026, [[4, 'COMMUNE D ABZAC', 'COM'], [0, '', 'SCI']], { '0000B': [[0, 254, 6], [1, 260]] }]); // prettier-ignore
  assert.deepEqual(ownersOf(file, '330010000B0254'), [{ kind: 'Commune', name: 'COMMUNE D ABZAC' }]);
  assert.deepEqual(ownersOf(file, '330010000B0260').map((o) => o.kind), ['Commune', 'Société civile immobilière (SCI)']); // prettier-ignore
  assert.deepEqual(ownersOf(file, '330010000B0006'), []);
  assert.deepEqual(ownersOf(file, '33001012ZH0012'), []);
  assert.equal(kindOf([0, 'X', 'SAS']), 'Société');
});
test('propriétaires : dernière édition, et colonnes vérifiées', () => {
  const r = (title) => ({ title, url: title });
  assert.deepEqual(
    latest(['Fichier des parcelles (situation 2025)- dpts 01 à 60.zip', 'fichiers des parcelles dpts 1 à 30 (situation 2026).zip', 'Fichier des parcelles 31 à 60 (situation 2026).zip', 'fichiers des locaux (situation 2027).zip', 'descriptif des parcelles 2027.pdf'].map(r)), // prettier-ignore
    { year: 2026, urls: ['fichiers des parcelles dpts 1 à 30 (situation 2026).zip', 'Fichier des parcelles 31 à 60 (situation 2026).zip'] },
  );
  assert.throws(() => latest([]), /introuvables/);
  assert.throws(() => checkHeader('Département;Code Direction'), /absente/);
});
