import test from 'node:test';
import assert from 'node:assert/strict';
import { network, until } from './page.mjs';

console.warn = () => {}; // les pannes simulées sont attendues
const { parcelContext } = await import('../js/fiche.js');
const { NUM_KEYS, readHash, setMap, state, store, writeHash } = await import('../js/etat.js');
const { basis } = await import('../js/rapport.js');
const { suggest } = await import('../js/recherche.js');

const facts = (el) =>
  Object.fromEntries(
    el.all('summary').map((s) =>
      s
        .all('span')
        .concat(s.all('small'))
        .map((x) => x.textContent),
    ),
  );

test('fiche : quand tous les services sont en panne, chaque rubrique le dit et propose de réessayer', async () => {
  network(() => undefined);
  const el = parcelContext('33514000AA0001', [-1.12, 45.51]);
  await until(() => !Object.values(facts(el)).includes('…'));
  const f = facts(el);
  assert.equal(Object.keys(f).length, 14);
  assert.equal(f['Permis de construire'], 'à ouvrir');
  assert.equal(f['Écoles'], 'ne répond pas');
  assert.ok(el.all('button').some((b) => b.textContent === 'Réessayer'));
});
test('fiche : la panne d’un service n’empêche pas les autres de répondre', async () => {
  network((url) => {
    if (url.includes('zone_urba')) return { features: [{ properties: { libelle: 'UB', typezone: 'U' } }] };
    if (url.includes('assiette_sup')) return { features: [{ properties: { suptype: 'ac1' } }] };
    if (url.includes('elevation')) return { elevations: [12, 12, 12, 12, 12] };
    if (url.includes('VIGINOND')) return { features: [{ properties: { lbstationhydro: 'Pont', hauteurstation: 5200 } }] };
    if (url.includes('data/mobile/')) return [['Opérateur', -1.121, 45.51, 5]];
  });
  const el = parcelContext('33514000AA0002', [-1.12, 45.51]);
  await until(() => !Object.values(facts(el)).includes('…'));
  const f = facts(el);
  assert.equal(f.Urbanisme, 'zone UB, 1 contrainte');
  assert.equal(f['Inondation et pente'], 'zone inondable');
  assert.match(f['Réseau mobile'], /^5G à 80/);
  assert.equal(f['Énergie'], 'ne répond pas');
  assert.match(el.textContent, /quand le cours d’eau monte à 5,2\u00a0m à la station de mesure Pont/);
});
test('fiche : la même parcelle rouverte n’est pas redemandée', () => {
  network(() => assert.fail('aucune requête attendue'));
  assert.equal(parcelContext('33514000AA0002', [-1.12, 45.51]), parcelContext('33514000AA0002', [-1.12, 45.51]));
});
test('adresse de la page : ce qui est écrit se relit à l’identique', () => {
  setMap({ getCenter: () => ({ lat: 44.84, lng: -0.575 }), getZoom: () => 15 });
  Object.assign(state, { tab: 'commune', parcel: '33063000KJ0034', sat: true, zone: [[-0.57, 44.84], [-0.56, 44.84], [-0.56, 44.85]] }); // prettier-ignore
  state.f = { type: 'maison', priceMin: 100000, priceMax: 300000 };
  state.layers = new Set(['plu', 'dpe']);
  writeHash();
  const { hash } = location,
    before = structuredClone(state);
  Object.assign(state, { tab: 'marche', parcel: null, sat: false, zone: null, f: { type: 'logement' }, layers: new Set() });
  const at = readHash();
  assert.deepEqual(structuredClone(state), before);
  assert.deepEqual([at.center, at.zoom], [[-0.575, 44.84], 15]);
  writeHash();
  assert.equal(location.hash, hash);
});
test('adresse de la page : une valeur inventée est ignorée', () => {
  Object.assign(state, { tab: 'marche', parcel: null, zone: null, sat: false, theme: 'prix', f: { type: 'logement' }, layers: new Set() });
  location.hash = '#type=<b>&p=xx&o=inconnu&t=rien&l=plu.faux&priceMin=abc&z=1,2';
  assert.equal(readHash(), null);
  assert.deepEqual(
    [state.f, state.tab, state.parcel, state.theme, [...state.layers]],
    [{ type: 'logement' }, 'marche', null, 'prix', ['plu']],
  );
  assert.ok(!state.zone && NUM_KEYS.every((k) => state.f[k] === undefined));
});
test('mémoire locale : contenu abîmé ou refusé par le navigateur', () => {
  localStorage.setItem('saved', '{abîmé');
  assert.deepEqual(store.get('saved'), []);
  const good = { id: 'a', label: 'A', at: [1, 2] };
  assert.ok(store.set('saved', [good]) && store.get('saved')[0].id === 'a');
  // Une ligne abîmée est écartée, les autres restent.
  store.set('saved', [null, 3, { id: 'b' }, { ...good, at: [1] }, good]);
  assert.deepEqual(store.get('saved'), [good]);
  for (const bad of [{ a: 1 }, 'x', true]) {
    store.set('recent', bad);
    assert.deepEqual(store.get('recent'), []);
  }
  store.set('record', 4200);
  assert.equal(store.get('record'), 4200);
  const { setItem } = localStorage;
  localStorage.setItem = () => {
    throw new Error('plein');
  };
  assert.equal(store.set('saved', []), false);
  localStorage.setItem = setItem;
});
test('estimation : l’écart habituel est annoncé avec la fiabilité', () => {
  const text = basis({ ppm2: 4402, comps: Array(60).fill({}), radius: 1000, confidence: 'moyenne', error: 13 }).textContent;
  assert.match(text, /60 ventes comparables à moins de 1 km\. Fiabilité moyenne : .*environ 13 %/);
});
test('recherche : liste des adresses, choix au clavier', async () => {
  network(() => ({
    features: [
      { geometry: { coordinates: [-1.12, 45.51] }, properties: { type: 'municipality', label: 'Soulac-sur-Mer', context: '33, Gironde' } },
      { geometry: { coordinates: [2, 48] }, properties: { type: 'street', label: 'Rue de Soulac', context: '75, Paris' } },
    ],
  }));
  const input = document.createElement('input'),
    list = document.createElement('ul');
  let picked = null;
  suggest(input, list, (x) => (picked = x));
  input.value = 'soulac';
  await input.fire('keydown', { key: 'Enter' });
  assert.deepEqual([picked.label, picked.zoom], ['Soulac-sur-Mer', 13]);
  await input.fire('keydown', { key: 'ArrowDown' });
  assert.equal(list.hidden, true);
});
test('indicateurs : une commune sans aucune valeur publiée a un portrait vide, pas une erreur', async () => {
  const { Indicators } = await import('../js/indicators.js');
  const ind = new Indicators({ fields: ['loyA', 'pop'], years: {}, fr: {} }, {});
  assert.deepEqual(ind.profile('2A330').rows, []);
});

test('fiche : une réponse absente est redemandée d’office, tant que la fiche est à l’écran', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const pass = async (seconds) => {
    for (let i = 0; i < seconds * 2; i++) {
      t.mock.timers.tick(500);
      for (let k = 0; k < 5; k++) await new Promise((ok) => setImmediate(ok));
    }
  };
  let up = false,
    asked = 0;
  network((url) => {
    if (url.includes('ligne_electrique')) return { features: [] };
    if (!url.includes('georisques')) return undefined;
    asked++;
    if (!up) return undefined;
    return url.includes('resultats_rapport')
      ? { risquesNaturels: { seisme: { present: true, libelle: 'Séisme', libelleStatutAdresse: 'Risque Existant - faible' } } }
      : { data: [], total_pages: 1 };
  });
  const el = parcelContext('33514000AA0003', [-1.13, 45.52]),
    risks = () => el.all('details')[0].textContent;
  el.isConnected = true;
  await pass(6);
  assert.match(risks(), /ne répond pas.*Réessayer/);
  el.isConnected = false; // fiche fermée : on ne demande plus rien
  asked = 0;
  await pass(90);
  assert.equal(asked, 0);
  el.isConnected = true;
  up = true;
  parcelContext('33514000AA0003', [-1.13, 45.52]); // fiche rouverte
  await pass(6);
  assert.match(risks(), /1 risque connu.*Séisme : faible/);
  assert.doesNotMatch(risks(), /Réessayer/);
});
