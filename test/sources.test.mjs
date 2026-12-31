import test from 'node:test';
import assert from 'node:assert/strict';
import { sources } from '../scripts/empreintes.mjs';
import { readFileSync, readdirSync } from 'node:fs';
import { incomes, latestFile, latestIrve } from '../scripts/editions.mjs';
import { floodLevels } from '../js/terrain.js';

test('INSEE : la dernière édition est choisie, selon la date et non l’ordre de la page', () => {
  const html = ['dossier_complet_31_12_2025.zip', 'dossier_complet_15_01_2026.zip', 'autre.zip']
    .map((f) => `<a href="/fr/statistiques/fichier/5359146/${f}">`)
    .join('');
  const re = /^dossier_complet_(\d\d)_(\d\d)_(\d{4})\.zip$/,
    rank = (m) => m[3] + m[2] + m[1];
  assert.match(latestFile(html, 5359146, re, rank), /15_01_2026\.zip$/);
  assert.throws(() => latestFile('<p>maintenance</p>', 5359146, re, rank));
});
test('bornes de recharge : couche la plus récente', () => {
  const xml = '<Name>irve_geojson_30-09-2026_wfs:irve</Name><Name>irve_geojson_02-01-2027_wfs:irve</Name>';
  assert.equal(latestIrve(xml), 'irve_geojson_02-01-2027_wfs:irve');
});
test('revenus : communes seulement, valeurs secrètes ignorées', () => {
  const r = (GEO, GEO_OBJECT, FILOSOFI_MEASURE, OBS_VALUE) => ({ GEO, GEO_OBJECT, FILOSOFI_MEASURE, OBS_VALUE, TIME_PERIOD: '2021' });
  assert.deepEqual(
    incomes([
      r('33063', 'BV2022', 'MED_SL', '24770'),
      r('33063', 'COM', 'MED_SL', '24870'),
      r('33063', 'COM', 'PR_MD60', '17'),
      r('14226', 'COM', 'MED_SL', ''),
    ]),
    { year: 2021, rev: { 33063: 24870 }, pauv: { 33063: 17 } },
  );
});
test('inondation : hauteur la plus basse par station', () => {
  const z = (lbstationhydro, hauteurstation) => ({ lbstationhydro, hauteurstation });
  assert.deepEqual(floodLevels([z('Agen', 9000), z('Agen', 8000), z('Paris', 7300), z('Agen', 0)]), [
    ['Agen', 8],
    ['Paris', 7.3],
  ]);
  assert.deepEqual(floodLevels([]), []);
});
test('chaque module de la carte est préchargé', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const f of readdirSync(new URL('../js/', import.meta.url)))
    if (
      ![
        'app.js',
        'worker.js',
        'listes.js',
        'achat.js',
        'pret.js',
        'atelier.js',
        'outils.js',
        'fiche.js',
        'terrain.js',
        'logement.js',
        'quotidien.js',
        'direct.js',
        'permis.js',
        'proprietaire.js',
        'sitadel.js',
        'points.js',
        'ecoles.js',
        'immeuble.js',
        'argile.js',
        'risques.js',
        'loyers.js',
        'catnat.js',
        'dangers.js',
        'communes.js',
        'horsligne.js',
        'comparer.js',
        'explorer.js',
        'trouver.js',
        'criteres.js',
        'projet.js',
        'cout.js',
        'image.js',
        'ville.js',
        'jeu.js',
        'partie.js',
        'decouvrir.js',
        'relation.js',
        'voisinage.js',
        'carte-reseaux.js',
        'autrefois.js',
        'epoques.js',
        'lieu.js',
        'soleil.js',
        'lumiere.js',
        'ombres.js',
        'navette.js',
        'travail.js',
        'horaires.js',
      ].includes(f)
    )
      assert.ok(html.includes(`modulepreload" href="js/${f}"`), f);
});
test('aucun fichier du navigateur ne dépasse 600 lignes : au-delà, il fait plusieurs métiers', () => {
  const dir = new URL('../js/', import.meta.url);
  for (const f of readdirSync(dir)) assert.ok(readFileSync(new URL(f, dir), 'utf8').split('\n').length <= 600, f);
});
test('chaque nom importé entre modules est bien exporté', () => {
  const dir = new URL('../js/', import.meta.url),
    read = (f) => readFileSync(new URL(f, dir), 'utf8');
  const exported = (src) =>
    [...src.matchAll(/^export (?:async )?(?:function|class) ([$\w]+)/gm)]
      .map((m) => m[1])
      .concat(
        // Une déclaration peut tenir sur une ligne ou en réunir plusieurs, chacune sur la sienne.
        [...src.matchAll(/^export (?:const|let) ([\s\S]*?)(?=^\S|(?![\s\S]))/gm)].flatMap((m) =>
          [...m[1].matchAll(/(?:^|, |\n {2})([$\w]+)(?= =|,|;)/g)].map((x) => x[1]),
        ),
      );
  for (const f of readdirSync(dir))
    for (const [, names, mod] of read(f).matchAll(/^import \{([^}]*)\} from '\.\/([^']+)'/gm)) {
      const src = read(mod),
        have = exported(src).concat([...src.matchAll(/^export \* from '\.\/([^']+)'/gm)].flatMap((m) => exported(read(m[1]))));
      for (const n of names
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean))
        assert.ok(have.includes(n), `${f} : ${n} absent de ${mod}`);
    }
});

test('la fiche demande tous ses fichiers d’un coup, sans attendre de les découvrir', () => {
  const url = (f) => new URL(`../js/${f}`, import.meta.url),
    asked = [...readFileSync(url('avance.js'), 'utf8').matchAll(/import\('\.\/([^']+)'\)/g)].map((m) => m[1]),
    html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const needed = [...sources(url('fiche.js'))]
    .map((f) => f.split('/').pop())
    .filter((f) => !html.includes(`modulepreload" href="js/${f}"`));
  assert.deepEqual(asked.sort(), needed.sort());
});
