import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
test('copie privée : une récolte réussie n’est jamais refaite, le site servi reste entier', { skip: process.platform !== 'linux' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'nuc-')),
    PUBLIC = join(dir, 'public'),
    bin = join(dir, 'bin');
  let n = 0;
  /** Un conteneur neuf : le programme seul, sans données. « broken » : la fabrication des pages échoue. */
  const start = (broken) => {
    const site = join(dir, `site${n++}`);
    cpSync(join(root, 'scripts'), join(site, 'scripts'), { recursive: true });
    cpSync(join(root, 'js'), join(site, 'js'), { recursive: true });
    mkdirSync(join(site, 'data'));
    writeFileSync(join(site, 'package.json'), '{"type":"module"}');
    writeFileSync(join(site, 'scripts/controle.sh'), '');
    writeFileSync(join(site, 'scripts/assembler.sh'), 'mkdir "$1"; cp -r data "$1/"');
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(bin, 'npm'), `#!/bin/bash\ncase "$3" in data*) echo "$3" >> ${dir}/recoltes; echo x > "data/\${3/:/-}";; base*) echo "$3" >> ${dir}/bases; echo x > "$5";; pages) ${broken ? 'exit 1' : ':'};; esac\n`); // prettier-ignore
    chmodSync(join(bin, 'npm'), 0o755);
    const r = spawnSync('bash', [join(site, 'scripts/serveur.sh'), '--une-fois'], {
      env: { ...process.env, PUBLIC, PATH: `${bin}:${process.env.PATH}`, GITHUB_OUTPUT: '' },
      encoding: 'utf8',
    });
    return r.status;
  };
  const harvests = () => readFileSync(join(dir, 'recoltes'), 'utf8').trim().split('\n').length;
  try {
    assert.equal(start(true), 1);
    assert.equal(readlinkSync(join(PUBLIC, 'courant')), 'attente'); // la page d'attente reste
    assert.equal(harvests(), 10);
    assert.equal(start(false), 0);
    assert.equal(harvests(), 10);
    const first = readlinkSync(join(PUBLIC, 'courant'));
    assert.equal(readdirSync(join(PUBLIC, 'courant/data')).length, 10);
    assert.ok(!existsSync(join(PUBLIC, 'reprise')));
    // Chaque base est faite une fois, puis gardée jusqu'à la prochaine échéance, hors du dossier servi.
    assert.equal(readFileSync(join(dir, 'bases'), 'utf8'), 'base:adresses\nbase:dpe\n');
    assert.deepEqual(readdirSync(join(PUBLIC, 'bases')), ['adresses.sqlite', 'dpe.sqlite']);
    assert.equal(start(true), 1); // une mise à jour ratée laisse le site en place
    assert.equal(readlinkSync(join(PUBLIC, 'courant')), first);
    assert.equal(harvests(), 10);
  } finally {
    rmSync(dir, { recursive: true });
  }
});
