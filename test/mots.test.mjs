import test from 'node:test';
import assert from 'node:assert/strict';
import './page.mjs';
const { LAYERS } = await import('../js/context.js');
const { EXTRA, PROFILE, THEMES } = await import('../js/indicators.js');

// Le site s'adresse à des curieux : ces mots d'administration ont tous un équivalent simple, déjà employé ailleurs.
const JARGON =
  /servitude|immatriculé|artificialis|carreau|sous-dense|encours|unité de consommation|cadastrale|‰|logements classés F ou G, %/i;

test('vocabulaire : ni les couches, ni les chiffres des communes ne parlent comme l’administration', () => {
  const said = [
    ...LAYERS.flatMap((c) => [c.label, c.hint, ...(c.key ?? []).map(([, t]) => t)]),
    ...[...Object.values(THEMES), ...Object.values(EXTRA)].flatMap((t) => [t.label, t.legend, t.note, t.f?.(1.5)]),
  ].filter(Boolean);
  assert.ok(said.length > 150);
  assert.deepEqual(said.filter((t) => JARGON.test(t)), []); // prettier-ignore
});

test('vocabulaire : chaque chiffre d’une commune a son explication et sa source', () => {
  for (const k of Object.values(PROFILE).flat()) {
    const { label, note, src } = THEMES[k] || EXTRA[k];
    assert.ok(note && src, label);
  }
});
