import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fromFile, fromPulls, page } from '../scripts/build-nouveautes.mjs';

const pr = (o) => ({
  merged_at: '2027-01-05T10:00:00Z',
  base: { ref: 'main' },
  author_association: 'OWNER',
  title: 'Titre',
  html_url: 'https://github.com/x/y/pull/1',
  body: '## Nouveauté\r\n\r\nTexte visible.\r\n\r\n## Détails\r\n\r\nTechnique.',
  ...o,
});
test('nouveautés : seule la section des PR fusionnées par l’équipe est reprise', () => {
  assert.deepEqual(fromPulls([pr()]), [
    { date: '2027-01-05', title: 'Titre', url: 'https://github.com/x/y/pull/1', text: 'Texte visible.' },
  ]);
  assert.equal(fromPulls([pr({ body: '## Nouveauté\n\nFin de texte.' })])[0].text, 'Fin de texte.');
  assert.deepEqual(
    fromPulls([
      pr({ merged_at: null }),
      pr({ base: { ref: 'autre' } }),
      pr({ author_association: 'CONTRIBUTOR' }),
      pr({ body: null }),
      pr({ body: '## Détails\nx' }),
      pr({ body: '## Nouveauté\n\n<!-- modèle -->\n\n## Détails\nx' }),
    ]),
    [],
  );
});
test('nouveautés : texte échappé, modèle de PR vide, fichier d’origine lisible', () => {
  assert.ok(!page(fromPulls([pr({ title: '<script>x</script>', body: '## Nouveauté\n<img src=x onerror=1>' })])).match(/<script>x|<img/));
  assert.deepEqual(fromPulls([pr({ body: readFileSync(new URL('../.github/pull_request_template.md', import.meta.url), 'utf8') })]), []);
  assert.ok(fromFile(readFileSync(new URL('../docs/nouveautes.md', import.meta.url), 'utf8')).length >= 6);
});
