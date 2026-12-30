// Une empreinte par famille de données : elle change quand le script, ou un fichier qu'il importe, change.
// La publication ne refait ainsi que les familles touchées. Usage : node scripts/empreintes.mjs >> "$GITHUB_OUTPUT"
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const FAMILIES = {
  ventes: 'build-data.mjs',
  communes: 'build-communes.mjs',
  immeubles: 'build-immeubles.mjs',
  autour: 'build-autour.mjs',
  proprios: 'build-proprietaires.mjs',
  equip: 'build-equipements.mjs',
  loyers: 'build-loyers.mjs',
  risques: 'build-risques.mjs',
  reseaux: 'build-reseaux.mjs',
  population: 'build-population.mjs',
  transports: 'build-transports.mjs',
};
/** Copies locales de services publics, faites seulement par une installation privée : « --copies » les ajoute. */
export const COPIES = { argile: 'build-copie.mjs', ecoles: 'build-copie.mjs', permis: 'build-copie.mjs' };
/** Le script et tous les fichiers du projet qu'il importe, de proche en proche. */
export function sources(url, seen = new Set()) {
  if (seen.has(url.href)) return seen;
  seen.add(url.href);
  for (const [, ref] of readFileSync(url, 'utf8').matchAll(/(?:\bfrom|\bimport)\s*\(?\s*'(\.\.?\/[^']+)'/g))
    sources(new URL(ref, url), seen);
  return seen;
}
export function fingerprint(script) {
  const hash = createHash('sha256');
  for (const f of [...sources(new URL(script, import.meta.url))].sort()) hash.update(readFileSync(new URL(f))).update('\0');
  return hash.digest('hex').slice(0, 16);
}
if (process.argv[1] === fileURLToPath(import.meta.url))
  for (const [k, f] of Object.entries({ ...FAMILIES, ...(process.argv.includes('--copies') && COPIES) }))
    console.log(`${k}=${fingerprint(f)}`);
