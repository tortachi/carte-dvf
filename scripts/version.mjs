// Marque chaque script et feuille de style publiés du numéro de version (js/core.js?v=1a2b3c4d).
// Sans cela, un navigateur peut garder dix minutes un ancien fichier et le mêler aux nouveaux : la carte ne démarre plus.
// Usage : node scripts/version.mjs <dossier du site assemblé> <version>
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const stampHtml = (s, v) =>
  s.replace(
    /((?:href|src)="(?:https?:\/\/[\w.:-]+\/(?:[\w-]+\/)*?|(?:\.\.\/)*)(?:js\/[\w-]+\.js|vendor\/[\w-]+\.(?:mjs|css)|(?:style|pages)\.css))"/g,
    `$1?v=${v}"`,
  );
export const stampJs = (s, v) => s.replace(/(\bfrom |\bimport[ (]|\bnew URL\()'(\.\.?\/[\w./-]+\.m?js)'/g, `$1'$2?v=${v}'`);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , dir, v] = process.argv;
  if (!dir || !/^\w+$/.test(v || '')) throw new Error('Usage : version.mjs <dossier> <version>');
  const all = (await readdir(dir, { recursive: true })).filter((f) => f.endsWith('.html') || /^(js[\\/][\w-]+|sw)\.js$/.test(f));
  let n = 0;
  await Promise.all(
    Array.from({ length: 16 }, async () => {
      while (all.length) {
        const f = join(dir, all.pop()),
          old = await readFile(f, 'utf8'),
          s = f.endsWith('sw.js')
            ? old.replace("VERSION = 'dev'", `VERSION = '${v}'`)
            : f.endsWith('.js')
              ? stampJs(old, v)
              : stampHtml(old, v);
        if (s !== old) {
          await writeFile(f, s);
          n++;
        }
      }
    }),
  );
  // Copies locales présentes (installation privée) : la page l'annonce, et le site les lit au lieu des services publics.
  const held = [];
  for (const f of await readdir(join(dir, 'data/copie')).catch(() => []))
    if (/^[a-z]+\.txt$/.test(f))
      held.push(`${f.slice(0, -4)}=${(await readFile(join(dir, 'data/copie', f), 'utf8')).replace(/[^\d-]/g, '')}`);
  // Bases du serveur (serveur/api.mjs) : elles donnent leur date avec chaque réponse.
  if (process.env.BASES === 'oui') held.push('adresses=serveur', 'dpe=serveur');
  if (held.length) {
    const f = join(dir, 'index.html');
    await writeFile(f, (await readFile(f, 'utf8')).replace('name="copie" content=""', `name="copie" content="${held.sort().join(' ')}"`));
  }
  if (!n) throw new Error('Aucun fichier marqué');
  console.log(`${n} fichiers marqués ${v}`);
}
