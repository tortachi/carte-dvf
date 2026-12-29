// Portrait d'une commune : l'essentiel, puis le détail.
import { h, plural } from './ui.js';
import { grouped, THEMES } from './indicators.js';
import { uncovered } from './couverture.js';
import { depOf, of, pagePath } from './pages.js';
import { imageButton, townImage } from './partager.js';
import { state } from './etat.js';
import { deps, indic, national, portrait, waiting } from './donnees.js';

const unfolded = new Set(); // rubriques dépliées, gardées d'une commune à l'autre
const profileTable = (list) =>
  h(
    'table',
    { class: 'profile' },
    h('thead', {}, h('tr', {}, h('th', {}, 'Indicateur'), h('th', {}, 'Ici'), h('th', {}, 'France'))),
    h(
      'tbody',
      {},
      list.map((r) =>
        h(
          'tr',
          { title: r.note },
          h('td', {}, r.label, r.year ? h('small', {}, ` ${r.year}`) : ''),
          h('td', {}, h('b', {}, r.value)),
          h('td', {}, r.france),
        ),
      ),
    ),
  );
let picture = null; // { code, kids } : le bouton garde sa réponse quand le panneau se redessine
function pictureOf(code, url) {
  if (picture?.code !== code)
    picture = {
      code,
      kids: imageButton(async () => {
        const r = await fetch(url);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return townImage(new DOMParser().parseFromString(await r.text(), 'text/html'));
      }),
    };
  return picture.kids;
}
export function communeView() {
  const p = state.place;
  national();
  if (!p && !waiting())
    return h(
      'div',
      {},
      h('h2', {}, 'Portrait de la commune'),
      h('p', { class: 'sub' }, 'Aucune commune au centre de la carte. Déplacez-la.'),
    );
  const ready = p ? portrait(p.code) : null;
  if (!ready)
    return h(
      'div',
      {},
      h('h2', {}, 'Portrait de la commune'),
      h('p', { class: 'sub' }, ready === null ? 'Chargement…' : 'Les indicateurs communaux ne sont pas disponibles.'),
    );
  const { rows, abc, radon, small, page: has, wines } = indic.profile(p.code),
    dep = deps?.[depOf(p.code)]?.name,
    page = has;
  return h(
    'div',
    {},
    h('h2', {}, p.name),
    p.unsold && h('p', {}, uncovered('ventes', p.code)),
    h('p', { class: 'sub' }, abc || 'Commune au centre de la carte.'),
    dep && page && h('p', {}, h('a', { href: pagePath(p.code, p.name, dep) }, `Ouvrir la page ${of(p.name)}`)),
    dep && page && !p.unsold && pictureOf(p.code, pagePath(p.code, p.name, dep)),
    h('h3', {}, 'L’essentiel pour un achat'),
    profileTable(rows.filter((r) => r.key >= 0).sort((a, b) => a.key - b.key)),
    h('h3', {}, 'Tout le détail'),
    h(
      'div',
      { class: 'folds' },
      grouped(rows).map(([g, list]) =>
        h(
          'details',
          { open: unfolded.has(g), ontoggle: (e) => unfolded[e.target.open ? 'add' : 'delete'](g) },
          h('summary', {}, h('span', {}, g), h('small', {}, plural(list.length, 'chiffre'))),
          profileTable(list),
        ),
      ),
    ),
    small && h('p', {}, h('b', {}, 'Petite ville de demain. '), 'L’État aide la commune à rénover son centre.'),
    wines.length > 0 &&
      h(
        'details',
        {},
        h('summary', {}, `${plural(wines.length, 'appellation')} d’origine`),
        h('p', {}, wines.join(', ')),
        h('p', { class: 'src' }, 'Source : INAO, vins, fromages et autres produits.'),
      ),
    dep && page && h('p', {}, h('a', { href: `acheter/#c=${p.code}` }, 'Comparer avec d’autres communes')),
    dep && page && h('p', {}, h('a', { href: `comparer/#ou=${depOf(p.code)}&c=${p.code}` }, 'Croiser deux données du département')),
    radon &&
      h(
        'p',
        {},
        h(
          'b',
          {},
          `Radon : ${['risque faible', 'risque faible, mais le sol peut le laisser remonter par endroits', 'risque important, à mesurer chez soi'][radon - 1]}. `,
        ),
        'Gaz radioactif naturel du sous-sol, classement officiel par commune.',
      ),
    h(
      'p',
      { class: 'note' },
      'La colonne France donne la commune où vit le Français médian. Une ligne absente signifie que la valeur n’est pas publiée. À Paris, Lyon et Marseille, certaines valeurs sont celles de la ville entière.',
    ),
    h(
      'details',
      {},
      h('summary', {}, 'Comprendre ces chiffres'),
      h(
        'ul',
        { class: 'defs' },
        Object.values(THEMES)
          .filter((t) => t.note)
          .map((t) => h('li', {}, h('b', {}, t.label), `. ${t.note} Source : ${t.src}.`)),
      ),
    ),
  );
}
