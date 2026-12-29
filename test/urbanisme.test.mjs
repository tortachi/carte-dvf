import test from 'node:test';
import assert from 'node:assert/strict';
import { planOf } from '../js/terrain.js';
import { planning } from '../js/points.js';

const text = (p) => p[1].map((l) => l.slice(0, 2).join(' ')).join(' ');
test('urbanisme : zone d’un plan local, avec son règlement', () => {
  const z = { libelle: 'UB', typezone: 'U', partition: 'DU_1' },
    [short, lines] = planOf({ zones: [z], old: true });
  assert.equal(short, 'zone UB');
  assert.equal(lines[0][2], z);
  assert.match(text([short, lines]), /^Zone UB\. Zone urbaine/);
});
test('urbanisme : quartier historique, que son plan soit publié ou non', () => {
  for (const z of [
    { libelle: 'US', typezone: 'U', partition: 'PSMV_75056_A' },
    { libelle: 'PSMV', typezone: 'U', partition: 'DU_24520' },
  ])
    assert.equal(planOf({ zones: [z] })[0], 'plan de sauvegarde');
  const p = planOf({ zones: [], old: true, rnu: false });
  assert.equal(p[0], 'quartier historique protégé');
  assert.match(text(p), /un plan de sauvegarde peut s’y appliquer.*Bâtiments de France/);
});
test('urbanisme : carte communale, règles nationales, ou rien de connu', () => {
  assert.equal(planOf({ zones: [], sectors: [{ typesect: '01' }], rnu: true })[0], 'carte communale, constructible');
  assert.match(text(planOf({ zones: [], sectors: [{ typesect: '03' }] })), /fermé à la construction, sauf exceptions/);
  assert.equal(planOf({ zones: [], sectors: [{ typesect: '99' }], rnu: true })[0], 'règles nationales');
  assert.equal(planOf({ zones: [], rnu: true, old: true })[0], 'règles nationales'); // le certain avant le possible
  assert.equal(planOf({ zones: [] })[0], 'plan absent des données');
  assert.equal(planning(['secteur 03'], new Map()).length, 1);
  assert.equal(planning(['secteur 01'], new Map()).length, 0);
});
