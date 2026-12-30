// Écrit nouveautes/index.html : les entrées de docs/nouveautes.md, puis celles des PR fusionnées
// dans main dont la description contient une section « ## Nouveauté ».
// Usage : node scripts/build-nouveautes.mjs   (après build-pages, qui écrit le plan du site)
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { shell, SITE } from './build-pages.mjs';
import { esc } from './html.mjs';

const REPO = process.env.GITHUB_REPOSITORY || 'tortachi/carte-dvf';
const clean = (s) => s.replace(/<!--[\s\S]*?-->/g, '').trim();

/** Entrées du fichier : « ## 2026-12-27 Titre », puis le texte. */
export const fromFile = (md) =>
  md
    .split(/^## /m)
    .slice(1)
    .map((b) => b.match(/^(\d{4}-\d\d-\d\d) (.+)\n([\s\S]*)$/))
    .filter(Boolean)
    .map(([, date, title, text]) => ({ date, title: title.trim(), text: clean(text) }));

/** Entrées des PR. Une description reste modifiable par son auteur : seules comptent celles de l'équipe. */
export const fromPulls = (list) =>
  list
    .filter((p) => p.merged_at && p.base.ref === 'main' && ['OWNER', 'MEMBER', 'COLLABORATOR'].includes(p.author_association))
    .map((p) => ({
      date: p.merged_at.slice(0, 10),
      at: p.merged_at,
      title: p.title,
      url: p.html_url,
      text: clean((p.body || '').replace(/\r/g, '').match(/^## Nouveauté[ \t]*\n([\s\S]*?)(?=^#{1,2} |^---|(?![\s\S]))/m)?.[1] || ''),
    }))
    .filter((e) => e.text)
    .sort((a, b) => (a.at < b.at ? 1 : -1))
    .map(({ at, ...e }) => e);

async function pulls() {
  const all = [];
  for (let page = 1; ; page++) {
    const r = await fetch(`https://api.github.com/repos/${REPO}/pulls?state=closed&base=main&per_page=100&page=${page}`, {
      signal: AbortSignal.timeout(30000),
      headers: {
        accept: 'application/vnd.github+json',
        ...(process.env.GITHUB_TOKEN && { authorization: `Bearer ${process.env.GITHUB_TOKEN}` }),
      },
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const list = await r.json();
    all.push(...list);
    if (list.length < 100) return fromPulls(all);
  }
}

const long = (d) =>
  new Date(`${d}T12:00Z`)
    .toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .replace(/^1 /, '1er ');
export function page(entries) {
  const days = [...new Set(entries.map((e) => e.date))].sort().reverse();
  const body = `<h1>Nouveautés</h1><p>Ce qui a changé sur le site, du plus récent au plus ancien.</p>${days
    .map(
      (d) =>
        `<section class="news"><h2><time datetime="${d}">${long(d)}</time></h2>${entries
          .filter((e) => e.date === d)
          .map(
            (e) =>
              `<h3>${esc(e.title)}</h3>${e.text
                .split(/\n\s*\n/)
                .map((t) => `<p>${esc(t.replace(/\s+/g, ' '))}</p>`)
                .join('')}${e.url ? `<p class="note"><a href="${esc(e.url)}">Détail sur GitHub</a></p>` : ''}`,
          )
          .join('')}</section>`,
    )
    .join('')}`;
  return shell({
    title: 'Nouveautés | Au m²',
    description: 'Les dernières évolutions de la carte des prix de vente immobiliers.',
    path: 'nouveautes/index.html',
    depth: 1,
    crumbs: [['Nouveautés', null]],
    body,
  });
}

async function main() {
  const root = fileURLToPath(new URL('../', import.meta.url));
  let news;
  try {
    news = await pulls();
  } catch (e) {
    // GitHub ne répond pas : on garde les entrées déjà en ligne.
    console.warn(`::warning::Nouveautés : PR illisibles (${e.message})`);
    news = await fetch(`${SITE}nouveautes/pr.json`, { signal: AbortSignal.timeout(30000) })
      .then((r) => r.json())
      .catch(() => readFile(`${root}nouveautes/pr.json`, 'utf8').then(JSON.parse))
      .catch(() => []);
  }
  await mkdir(`${root}nouveautes`, { recursive: true });
  await writeFile(`${root}nouveautes/pr.json`, JSON.stringify(news));
  const entries = [...news, ...fromFile(await readFile(`${root}docs/nouveautes.md`, 'utf8'))];
  await writeFile(`${root}nouveautes/index.html`, page(entries));
  const map = await readFile(`${root}sitemap.xml`, 'utf8'),
    url = `<url><loc>${SITE}nouveautes/</loc></url>`;
  if (!map.includes(url)) await writeFile(`${root}sitemap.xml`, map.replace('</urlset>', `${url}\n</urlset>`));
  console.log(`${entries.length} nouveautés, dont ${news.length} venues des PR`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
