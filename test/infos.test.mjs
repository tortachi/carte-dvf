import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { mentions, missing } from '../scripts/build-infos.mjs';

test('page 404 : aucun lien relatif, hors des moteurs de recherche', () => {
  const html = missing();
  for (const [, url] of html.matchAll(/(?:href|src)="([^"]+)"/g)) assert.match(url, /^https:\/\//);
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.ok(!html.includes('rel="canonical"'));
});
test('mentions : tout service interrogé par le navigateur est annoncé', () => {
  const known = {
      'data.geopf.fr': 'IGN',
      'geo.api.gouv.fr': 'service officiel des communes',
      'data.ademe.fr': 'ADEME',
      'www.georisques.gouv.fr': 'Géorisques',
      'static.data.gouv.fr': 'data.gouv.fr',
      'data.education.gouv.fr': 'Éducation nationale',
      'data.statistiques.developpement-durable.gouv.fr': 'ministère de la Transition écologique',
    },
    html = mentions();
  const links = [
    'www.google.com',
    'www.service-public.gouv.fr',
    'www.geoportail.gouv.fr',
    'geoservices.ign.fr',
    'github.com',
    'www.data.gouv.fr',
  ]; // simples liens
  const dir = new URL('../js/', import.meta.url);
  for (const f of readdirSync(dir).filter((x) => x !== 'plafond.js'))
    // pages officielles des loyers plafonnés : simples liens
    for (const [, host] of readFileSync(new URL(f, dir), 'utf8').matchAll(/https:\/\/([\w.-]+)/g)) {
      assert.ok(known[host] || links.includes(host), `${host} (${f}) : à annoncer dans les mentions`);
      if (known[host]) assert.ok(html.includes(known[host]));
    }
});
