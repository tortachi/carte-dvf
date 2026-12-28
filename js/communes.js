// Liste des communes et de leurs indicateurs, pour les pages hors de la carte.
import { SLOW } from './core.js';
import { h } from './ui.js';
import { depOf, slug, pagePath } from './pages.js';
import { Indicators } from './indicators.js';

export const once = (fn) => {
  let p;
  return () =>
    (p ??= fn().catch((e) => {
      p = null;
      throw e;
    }));
};
export const json = async (u) => {
  const r = await fetch(u, { signal: AbortSignal.timeout(SLOW) });
  if (!r.ok) throw new Error(`${u} : HTTP ${r.status}`);
  return r.json();
};
const indexed = (url) =>
  once(async () => {
    const d = await json(url);
    d.by = new Map(d.communes.map((c) => [c[1], c]));
    return d;
  });
export const list = indexed('../acheter/communes.json');
/** Noms seulement, trois fois plus légers : pour une recherche. */
export const names = indexed('../prix/communes.json');
const own = new Map();
/** Communes d'un seul département, avec leurs prix. */
export function department(code) {
  if (!own.has(code)) own.set(code, indexed(`../comparer/${code}.json`));
  return own.get(code)();
}
export const resume = once(async () => new Indicators(await json('../data/indicateurs/resume.json'), {})),
  slices = new Map();
/** Indicateurs des communes comparées : seuls leurs départements sont chargés. */
export async function indicators(codes) {
  const ind = await resume();
  await Promise.all(
    [...new Set(codes.map((c) => `d-${depOf(c)}`))].map((d) => {
      if (!slices.has(d))
        slices.set(
          d,
          once(async () => ind.add(d, await json(`../data/indicateurs/${d}.json`))),
        );
      return slices.get(d)();
    }),
  );
  return ind;
}
export const nice = (c) => c[0].replace(/ Arrondissement$/, ' arrondissement');
export const link = (d, c) => h('a', { href: `../${pagePath(c[1], c[0], d.deps[c[2]])}` }, nice(c));
export const failed = (retry) =>
  h(
    'p',
    { role: 'alert' },
    'Les données des communes ne répondent pas. ',
    h('button', { type: 'button', class: 'link', onclick: retry }, 'Réessayer'),
  );
/** Recherche d'une commune par son nom. */
export function picker(id, label, value, pick, source = list) {
  const hits = h('ul', { class: 'near found', hidden: true }),
    input = h('input', { type: 'search', id, autocomplete: 'off', placeholder: 'Soulac-sur-Mer', value });
  let hurry = false; // Entrée touchée avant l'arrivée de la liste : la première réponse sera la bonne
  input.addEventListener('input', async () => {
    hurry = false;
    const q = slug(input.value);
    if (q.length < 2) {
      hits.hidden = true;
      return;
    }
    let d;
    try {
      d = await source();
    } catch {
      hits.hidden = false;
      hits.replaceChildren(h('li', {}, 'Les communes ne répondent pas. Réessayez dans un instant.'));
      return;
    }
    if (q !== slug(input.value)) return;
    const rank = (k) => (k === q ? 0 : k.startsWith(q) ? 1 : k.includes(`-${q}`) ? 2 : 3);
    const found = d.communes
      .map((c) => [rank(slug(c[0])), c])
      .filter(([r]) => r < 3)
      .sort((a, b) => a[0] - b[0] || a[1][0].length - b[1][0].length)
      .slice(0, 6);
    hits.replaceChildren(
      ...(found.length
        ? found.map(([, c]) =>
            h(
              'li',
              {},
              h(
                'button',
                {
                  type: 'button',
                  class: 'link',
                  onclick: () => {
                    hits.hidden = true;
                    pick(c, input);
                  },
                },
                nice(c),
              ),
              h('span', {}, d.deps[c[2]]),
            ),
          )
        : [h('li', {}, 'Aucune commune de ce nom avec assez de ventes.')]),
    );
    hits.hidden = false;
    if (hurry) hits.querySelector('button')?.click();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (hits.hidden) hurry = true;
      else hits.querySelector('button')?.click();
    }
  });
  return [h('label', { class: 'wide' }, label, input), hits];
}
