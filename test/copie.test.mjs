import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import './page.mjs';
import { latest, permit, schools } from '../scripts/build-copie.mjs';
import { COPIES, FAMILIES } from '../scripts/empreintes.mjs';
import { columns, communeOf, LISTS } from '../js/sitadel.js';

// La page annonce une copie : à poser avant la première lecture, qui la retient.
document.querySelector = () => ({ getAttribute: () => 'ecoles=2026-12-28 permis=2026-11' });
const { copyOf, first, servedBy } = await import('../js/copie.js');
const { schoolsAround, kept } = await import('../js/ecoles.js');
const { permitsAround } = await import('../js/permis.js');

const csv = {
  annuaire: [
    { uai: 'E1', nom: 'École du Port', type: 'Ecole', statut: 'Public', position: '44.84, -0.575' },
    { uai: 'C1', nom: 'Collège Proche', type: 'Collège', statut: 'Privé', position: '44.841, -0.576' },
    { uai: 'C2', nom: 'Collège du Secteur', type: 'Collège', statut: 'Public', position: '44.95, -0.575' }, // à 12 km
    { uai: 'X1', nom: 'Sans adresse', type: 'Ecole', statut: 'Public', position: '' },
  ],
  secteurs: [
    { code_insee: '33063', type_et_libelle: 'RUE DU PORT', n_de_voie_debut: '1', n_de_voie_fin: '99', parite: 'I', code_rne: 'C2', secteur_unique: 'N' },
    { code_insee: '33063', type_et_libelle: 'RUE DU PORT', n_de_voie_debut: '2', n_de_voie_fin: '98', parite: 'P', code_rne: 'C1', secteur_unique: 'N' },
    { code_insee: '97411', type_et_libelle: '', n_de_voie_debut: '', n_de_voie_fin: '', parite: '', code_rne: 'R1', secteur_unique: 'O' },
  ], // prettier-ignore
  ipsEcoles: [
    { uai: 'E1', ips: '99.6', rentree_scolaire: '2024-2025' },
    { uai: 'E1', ips: '90', rentree_scolaire: '2022-2023' },
  ],
  ipsColleges: [{ uai: 'C2', ips: 'NS', rentree_scolaire: '2024-2025' }],
  brevet: [
    { uai: 'C2', an: '2024', n: '80', taux: '70.0', va: '0.0' },
    { uai: 'C2', an: '2025', n: '90', taux: '88.0', va: '2.0' },
    { uai: 'C1', an: '2025', n: '4', taux: '100.0', va: '' }, // trop peu de candidats
  ],
  bac: [],
};
const { tiles, zones } = schools(csv);
let files = {},
  asked = [];
const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
globalThis.fetch = async (url) => {
  asked.push(String(url));
  if (url.includes('geocodage/reverse'))
    return reply({ features: [{ properties: { citycode: '33063', distance: 5, street: 'Rue du Port', housenumber: '7' } }] });
  if (url.startsWith('data/')) return url in files ? reply(files[url]) : reply(null, 404);
  return reply({ results: [] });
};

test('copie : écoles rangées par carreau, dernier résultat, secteurs par département', () => {
  assert.deepEqual([...tiles.keys()], ['-3_224']);
  const [port, , far] = tiles.get('-3_224');
  assert.deepEqual(port, ['E1', 'École du Port', 'Ecole', 'Public', -0.575, 44.84, 100, null]);
  assert.deepEqual(far.slice(6), [null, ['brevet', '2025', 88, 2]]);
  assert.deepEqual(Object.keys(zones).sort(), ['33', '974']);
  assert.equal(latest(csv.brevet, 'an').get('C2').an, '2025');
});
test('copie : la fiche lit les écoles sur place, collège de secteur éloigné compris', async () => {
  files = { 'data/copie/ecoles/-3_224.json': tiles.get('-3_224'), 'data/copie/ecoles/secteur-33.json': zones[33] };
  asked = [];
  const { near, mine } = await schoolsAround([-0.575, 44.84]);
  assert.deepEqual(mine, ['C2']);
  assert.deepEqual(near.map((r) => r.uai), ['E1', 'C1', 'C2']); // prettier-ignore
  assert.equal(near[2].exam, 'brevet 2025 : 88 % de réussite, 2 points au-dessus de l’attendu');
  assert.ok(!asked.some((u) => u.includes('data.education')), 'aucune question à l’Éducation nationale');
  assert.equal(servedBy('ecoles'), '2026-12-28');
  assert.equal((await kept([-0.58, 44.8, -0.57, 44.9])).length, 2);
});
test('copie : permis rangés par commune et section, arrondissements compris', async () => {
  assert.equal(communeOf('75056', '07510721V0001'), '75107');
  assert.equal(communeOf('13055', '01305521V0001', '13008'), '13208');
  assert.equal(communeOf('33063', '03306321V0001', '33000'), '33063');
  const r = { COMM: '33063', ADR_CODPOST_TER: '33000' };
  for (const c of columns(LISTS.logement)) r[c] = '';
  Object.assign(r, {
    NUM_DAU: '03306321V0001',
    ETAT_DAU: '6',
    DATE_REELLE_AUTORISATION: '2021-05-04',
    NB_LGT_TOT_CREES: '3',
    NATURE_PROJET_COMPLETEE: '1',
  });
  Object.assign(r, { ADR_NUM_TER: '5', ADR_LIBVOIE_TER: 'RUE DU PORT', SEC_CADASTRE1: '0D', NUM_CADASTRE1: '0325' });
  const [com, section, row] = permit(r, 'logement');
  assert.deepEqual([com, section], ['33063', 'D']);
  files = { 'data/copie/permis/33063.json': { D: [row] } };
  asked = [];
  const text = (await permitsAround([0, 0], '330630000D0325')).map((x) => x?.textContent ?? x).join(' ');
  assert.match(
    text,
    /^1 sur cette parcelle .*3 logements, construction neuve, sur cette parcelle5 Rue du Port, accordé le 4 mai 2021, travaux terminés/,
  );
  assert.equal(asked.length, 1);
});
test('copie : illisible, elle laisse la place au service en direct', async () => {
  const warn = console.warn;
  console.warn = () => {};
  try {
    assert.equal(await first('permis', async () => { throw new Error('HTTP 404'); }, async () => 'direct'), 'direct'); // prettier-ignore
  } finally {
    console.warn = warn;
  }
  assert.equal(copyOf('permis'), '2026-11');
  assert.equal(servedBy('permis'), null);
  assert.equal(await first('argile', assert.fail, async () => 'direct'), 'direct'); // pas de copie annoncée
});
test('copie : jamais demandée par la publication publique, annoncée par la page d’une installation privée', () => {
  const root = new URL('../', import.meta.url),
    read = (f) => readFileSync(new URL(f, root), 'utf8');
  assert.ok(!Object.keys(COPIES).some((k) => k in FAMILIES));
  assert.doesNotMatch(read('.github/workflows/deploy.yml'), /--copies|data:(?:argile|ecoles|permis)|build-copie/);
  assert.match(read('.gitignore'), /^data\/copie\/$/m);
  assert.match(read('index.html'), /<meta name="copie" content="">/);
  const dir = mkdtempSync(join(tmpdir(), 'copie-'));
  try {
    mkdirSync(join(dir, 'data/copie'), { recursive: true });
    writeFileSync(join(dir, 'index.html'), read('index.html'));
    writeFileSync(join(dir, 'data/copie/permis.txt'), '2026-11');
    writeFileSync(join(dir, 'data/copie/argile.txt'), '2026-04-01\n"><script>');
    execFileSync(process.execPath, [fileURLToPath(new URL('scripts/version.mjs', root)), dir, 'abc123']);
    assert.match(readFileSync(join(dir, 'index.html'), 'utf8'), /<meta name="copie" content="argile=2026-04-01 permis=2026-11">/);
  } finally {
    rmSync(dir, { recursive: true });
  }
});
