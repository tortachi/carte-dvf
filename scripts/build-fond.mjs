// Écrit fond/ : le style du Plan IGN, ses pictogrammes et ses polices, servis par le site. Seules les tuiles viennent de l'IGN en direct.
// Son service met parfois cinq secondes ou plus à rendre ces fichiers, et aucune carte ne se dessine sans eux.
// Usage : node scripts/build-fond.mjs   Rien n'est écrit si un fichier manque ou ne ressemble pas à ce qui est attendu.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const IGN = 'https://data.geopf.fr/annexes/ressources/vectorTiles/',
  // Lettres latines, accents, tirets et apostrophes, symboles : tout ce que portent les noms de lieux français.
  RANGES = ['0-255', '256-511', '512-767', '8192-8447', '8448-8703'];

/** Style allégé : adresses retirées (la page met les siennes), nom de police sans fichier remplacé, contrôle de la forme. */
export function lighten(style) {
  const { version, layers, sources } = style;
  if (version !== 8 || !(layers?.length > 100) || !sources?.plan_ign?.tiles?.length) throw new Error('Style du Plan IGN inattendu');
  const text = JSON.stringify({ version, sources: { plan_ign: { type: 'vector', tiles: sources.plan_ign.tiles } }, layers });
  return JSON.parse(text.replaceAll('["Source Sans Pro"]', '["Source Sans Pro Regular"]'));
}
/** Polices citées par le style, y compris celles qui changent avec le zoom. */
export const fonts = (style) =>
  [...new Set(style.layers.flatMap((l) => JSON.stringify(l.layout?.['text-font'] ?? '').match(/Source Sans Pro \w+/g) ?? []))].sort();

async function read(path, min) {
  for (let i = 1; ; i++)
    try {
      const r = await fetch(IGN + path, { signal: AbortSignal.timeout(30000) }),
        body = Buffer.from(await r.arrayBuffer());
      if (!r.ok || body.length < min) throw new Error(`${path} : HTTP ${r.status}, ${body.length} octets`);
      return body;
    } catch (e) {
      if (i === 3) throw e;
    }
}
async function main() {
  const style = lighten(JSON.parse(await read('styles/PLAN.IGN/gris.json', 1e5))),
    out = [['plan.json', JSON.stringify(style)]],
    get = async (path, name, min) => out.push([name, await read(path, min)]);
  await Promise.all([
    ...['.json', '.png', '@2x.json', '@2x.png'].map((x) => get(`styles/PLAN.IGN/sprite/PlanIgn${x}`, `pictogrammes${x}`, 1000)),
    ...fonts(style).flatMap((f) => RANGES.map((r) => get(`fonts/${encodeURIComponent(f)}/${r}.pbf`, `polices/${f}/${r}.pbf`, 1000))),
  ]);
  for (const [name, body] of out) {
    const file = fileURLToPath(new URL(`../fond/${name}`, import.meta.url));
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, body);
  }
  console.log(
    `Fond de carte : ${style.layers.length} couches, ${out.length} fichiers, ${Math.round(out.reduce((t, [, b]) => t + b.length, 0) / 1000)} Ko`,
  );
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
