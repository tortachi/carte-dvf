import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { COLUMNS, gaps, SaleBuilder } from '../scripts/ventes.mjs';
import { download, request, retry, shrunk, within } from '../scripts/editions.mjs';
import { browserCode, services } from '../scripts/veille.mjs';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
test('DVF : une colonne renommée arrête la fabrication', () => {
  assert.doesNotThrow(() => new SaleBuilder(COLUMNS.join(',')));
  assert.throws(() => new SaleBuilder(COLUMNS.join(',').replace('surface_reelle_bati', 'surface_batie')), /surface_reelle_bati/);
});
test('DVF : toute colonne lue est vérifiée', () => {
  for (const [, k] of read('scripts/ventes.mjs').matchAll(/\bg\(\w+(?:\[0\])?, '(\w+)'\)/g)) assert.ok(COLUMNS.includes(k), k);
});
test('DVF : une année absente est repérée, pas la fin de la période', () => {
  assert.deepEqual(gaps({ 33: [2021, 2022, 2023], 75: [2021, 2023] }), ['2022/75']);
  assert.deepEqual(gaps({ 33: [2021, 2022], 75: [2021, 2022] }), []);
});
test('indicateurs : une source tronquée ne remplace pas la précédente', () => {
  assert.ok(shrunk(5999, 34900));
  assert.ok(!shrunk(34000, 34900));
  assert.ok(!shrunk(300, 0));
});
test('veille : les couches de la carte sont toutes trouvées dans le code', () => {
  const src = browserCode(),
    s = services(src);
  assert.equal(s.wmts.length + s.wms.length, src.match(/tiles: wm(?:s|ts)\('|\.\.\.insee\(/g).length);
  assert.equal(s.wfs.length, new Set(src.match(/'(?!EPSG:|padding:)[\w.-]+:[\w.-]+'(?=,\s)/g)).size);
  assert.ok(s.images.length >= 4);
});
test('téléchargement : une connexion coupée en route est reprise, une panne durable est signalée', async () => {
  let calls = 0,
    cut = 1;
  const body = Buffer.alloc(300000, 'a');
  const server = createServer((q, r) => {
    r.writeHead(200, { 'content-length': body.length });
    if (++calls <= cut) r.write(body.subarray(0, 100000), () => r.destroy());
    else r.end(body);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const dir = mkdtempSync(join(tmpdir(), 'dl-')),
    file = join(dir, 'f'),
    url = `http://127.0.0.1:${server.address().port}/`;
  try {
    await download(url, file, 3, 1);
    assert.equal(calls, 2);
    assert.ok(readFileSync(file).equals(body));
    cut = Infinity;
    calls = 0;
    await assert.rejects(download(url, file, 3, 1));
    assert.equal(calls, 3);
  } finally {
    server.closeAllConnections();
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
test('temps limité : une source qui traîne est coupée, même au milieu d’un fichier, et n’est pas redemandée', async () => {
  let calls = 0;
  const server = createServer((q, r) => {
    calls++;
    r.writeHead(200, { 'content-length': 1000 });
    r.write('a');
  }); // n'envoie jamais la suite
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${server.address().port}/`,
    start = Date.now();
  try {
    await assert.rejects(
      within(200, () => retry(async () => (await request(url)).text(), 4, 1)),
      /trop lent/,
    );
    assert.ok(Date.now() - start < 3000);
    assert.equal(calls, 1);
    await assert.rejects(
      within(5000, async () => {
        throw new Error('autre panne');
      }),
      /autre panne/,
    );
    assert.equal(await within(5000, async () => 7), 7);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
