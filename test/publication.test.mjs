import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FAMILIES, fingerprint, sources } from '../scripts/empreintes.mjs';
import { kept } from '../scripts/editions.mjs';

const root = new URL('../', import.meta.url),
  names = (f) => [...sources(new URL(`scripts/${f}`, root))].map((x) => x.split('/').pop());
test('empreintes : chaque famille suit ses propres fichiers, jamais ceux de l’affichage', () => {
  assert.deepEqual(names('build-data.mjs').sort(), ['base.js', 'build-data.mjs', 'csv.mjs', 'equipe.mjs', 'ventes.mjs']);
  assert.ok(names('build-communes.mjs').includes('climat.mjs'));
  assert.ok(names('build-equipements.mjs').includes('equip.js'));
  for (const f of Object.values(FAMILIES)) {
    for (const x of ['core.js', 'context.js', 'indicators.js', 'ui.js']) assert.ok(!names(f).includes(x), `${f} dépend de ${x}`);
    assert.match(fingerprint(f), /^[0-9a-f]{16}$/);
  }
});
test('publication : chaque famille est restaurée, demandée et gardée', () => {
  const yml = readFileSync(new URL('.github/workflows/deploy.yml', root), 'utf8');
  for (const k of Object.keys(FAMILIES))
    for (const x of [
      `steps.h.outputs.${k} }}`,
      `steps.${k}.outputs.cache-hit != 'true' && '${k}'`,
      `steps.recolte.outputs.${k} == '1'`,
      `steps.${k}.outputs.cache-primary-key`,
    ])
      assert.ok(yml.includes(x), x);
});
test('publication : un envoi direct passe les contrôles d’une PR', () => {
  const read = (f) => readFileSync(new URL(`.github/workflows/${f}`, root), 'utf8');
  assert.match(read('deploy.yml'), /uses: \.\/\.github\/workflows\/test\.yml/);
  assert.match(read('deploy.yml'), /deploy:\n    needs: controle\n/);
  assert.match(read('deploy.yml'), /needs\.controle\.result == 'success' \|\| needs\.controle\.result == 'skipped'/);
  for (const x of ['workflow_call', 'npm test', 'npm run lint', 'npm run parcours']) assert.ok(read('test.yml').includes(x), x);
});
test('récolte : pannes signalées, familles incomplètes non gardées', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rec-')),
    out = join(dir, 'out');
  const run = (fake, ...args) => {
    writeFileSync(join(dir, 'npm'), `#!/bin/bash\ncase "$3" in\n${fake}\n*) echo ok;; esac\n`);
    chmodSync(join(dir, 'npm'), 0o755);
    writeFileSync(out, '');
    let code = 0;
    try {
      execFileSync(fileURLToPath(new URL('scripts/recolte.sh', root)), args, {
        env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, GITHUB_OUTPUT: out },
        stdio: 'pipe',
      });
    } catch (e) {
      code = e.status;
    }
    return [code, readFileSync(out, 'utf8')];
  };
  try {
    assert.deepEqual(run('', 'ventes', 'equip'), [0, 'ventes=1\nequip=1\nalertes<<FIN_ALERTES\nFIN_ALERTES\n']);
    assert.deepEqual(run(''), [0, 'alertes<<FIN_ALERTES\nFIN_ALERTES\n']);
    assert.deepEqual(
      run('data:communes) echo "::warning::Source « eau » indisponible";;\ndata:equipements) exit 1;;', 'communes', 'equip', 'autour'),
      [0, 'autour=1\nalertes<<FIN_ALERTES\nSource « eau » indisponible\nCommerces et services non actualisés\nFIN_ALERTES\n'],
    );
    assert.deepEqual(run('data) exit 1;;', 'ventes', 'autour'), [1, 'autour=1\nalertes<<FIN_ALERTES\nFIN_ALERTES\n']);
  } finally {
    rmSync(dir, { recursive: true });
  }
});
test('INSEE : un fichier coupé n’est jamais gardé, un fichier complet n’est lu qu’une fois', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ins-'));
  let hits = 0;
  const server = createServer((_, r) => {
    hits++;
    r.end('zip');
  }).listen(0);
  await new Promise((ok) => server.on('listening', ok));
  const url = `http://localhost:${server.address().port}/BPE24.zip`;
  try {
    for (let i = 0; i < 2; i++) assert.equal(readFileSync(await kept(url, join(dir, 'x'), join(dir, 'garde')), 'utf8'), 'zip');
    assert.equal(hits, 1);
    assert.deepEqual(readdirSync(join(dir, 'garde')), ['BPE24.zip']);
    assert.equal(await kept(url, join(dir, 'y'), ''), join(dir, 'y'));
    assert.ok(existsSync(join(dir, 'y')));
  } finally {
    server.close();
    rmSync(dir, { recursive: true });
  }
});
