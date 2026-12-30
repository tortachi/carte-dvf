// Recherche et tri dans les listes de communes (pages prix/). Sans script, la liste reste lisible.
import { slug, pagePath } from './pages.js';
const body = document.querySelector('.list tbody'),
  box = document.querySelector('.tools');
const kind = box.dataset.tri; // département sans prix publiés : « loyer » ou « habitants »
const rows = [...body.rows].map((tr) => ({
  tr,
  key: slug(tr.cells[0].textContent),
  price: num(tr.cells[1]),
  sales: num(tr.cells[tr.cells.length - 1]),
}));
function num(td) {
  return +td.textContent.replace(/[^\d,]/g, '').replace(',', '.');
}
const el = (tag, props, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};
const national = box.dataset.communes,
  rents = kind === 'loyer';
const found = el('ul', { className: 'near found', hidden: true }),
  none = el('p', { hidden: true, role: 'status' });
const input = el('input', { type: 'search', autocomplete: 'off', placeholder: national ? 'Soulac-sur-Mer' : 'Nom de la commune' });
const SORT = {
  az: ['De A à Z', null],
  cher: [rents ? 'Loyer décroissant' : 'Prix décroissant', (a, b) => b.price - a.price],
  bas: [rents ? 'Loyer croissant' : 'Prix croissant', (a, b) => (a.price || Infinity) - (b.price || Infinity)],
  n: [kind ? 'Nombre d’habitants' : 'Nombre de ventes', (a, b) => b.sales - a.sales],
};
if (kind === 'habitants') {
  delete SORT.cher;
  delete SORT.bas;
}
const sort = el(
  'select',
  { onchange: () => body.append(...(SORT[sort.value][1] ? [...rows].sort(SORT[sort.value][1]) : rows).map((r) => r.tr)) },
  ...Object.entries(SORT).map(([value, [t]]) => el('option', { value }, t)),
);
let all = null;
const list = () =>
  (all ??= fetch(national, { signal: AbortSignal.timeout(30000) })
    .then((r) => {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    })
    .catch((e) => {
      all = null;
      throw e;
    }));
// Les noms qui commencent par la saisie passent devant ceux qui la contiennent.
const rank = (key, q) => (key === q ? 0 : key.startsWith(q) ? 1 : key.includes(`-${q}`) ? 2 : 3);
input.oninput = async () => {
  const q = slug(input.value);
  if (!national) {
    let n = 0;
    for (const r of rows) {
      r.tr.hidden = !!q && rank(r.key, q) === 3;
      n += !r.tr.hidden;
    }
    none.hidden = n > 0;
    none.textContent = kind
      ? 'Aucune commune de ce nom dans ce département.'
      : 'Aucune commune de ce nom avec assez de ventes dans ce département.';
    return;
  }
  if (q.length < 2) {
    found.hidden = none.hidden = true;
    return;
  }
  let data;
  try {
    data = await list();
  } catch {
    none.hidden = false;
    none.textContent = 'La liste des communes ne répond pas. Réessayez dans un instant.';
    return;
  }
  if (q !== slug(input.value)) return;
  const hits = [...data.communes, ...(data.sans ?? [])]
    .map((c) => [rank(slug(c[0]), q), c])
    .filter(([r]) => r < 3)
    .sort((a, b) => a[0] - b[0] || a[1][0].length - b[1][0].length)
    .slice(0, 8);
  found.replaceChildren(
    ...hits.map(([, [name, code, d]]) =>
      el(
        'li',
        {},
        el('a', { href: `../${pagePath(code, name, data.deps[d])}` }, name.replace(' Arrondissement', ' arrondissement')),
        el('span', {}, data.deps[d]),
      ),
    ),
  );
  found.hidden = !hits.length;
  none.hidden = hits.length > 0;
  none.textContent = 'Aucune commune de ce nom avec assez de ventes. Vérifiez l’orthographe ou cherchez-la sur la carte.';
};
input.onkeydown = (e) => {
  if (e.key === 'Enter')
    (national ? found.querySelector('a') : rows.find((r) => !r.tr.hidden && input.value)?.tr.querySelector('a'))?.click();
};
box.append(
  el('label', {}, 'Trouver une commune', input),
  el('label', { className: 'sort' }, national ? 'Trier les départements' : 'Trier', sort),
);
box.after(found, none);
