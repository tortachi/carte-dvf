// Accueil : prix par département et biens enregistrés.
import { KINDS } from './core.js';
import { $, h, n0, plural } from './ui.js';
import { THEMES } from './indicators.js';
import { locate, map, natMetric, state, store, writeHash } from './etat.js';
import { fromFile, merge, summary, toFile } from './carnet.js';
import { deps, indic, stats, status, themed } from './donnees.js';
import { entries } from './entrees.js';
import { areaClass, areaValue, drawTarget, family, paintNational, selectParcel } from './carte.js';
import { openSheet, render } from './panneau.js';
import { refreshNotes, toggleSaved } from './parcelle.js';
import { follow, freshSales } from './voisines.js';

function setThemeKey(k) {
  state.theme = k;
  paintNational();
  render();
  writeHash();
}
export function nationalView() {
  const m = natMetric(),
    label = KINDS[['logement', 'maison', 'appartement'][m]].label.toLowerCase(),
    th = themed() && THEMES[state.theme];
  const out = [
    h('h2', {}, 'Combien se vendent vraiment les biens, rue par rue'),
    h(
      'p',
      { class: 'sub' },
      'Cherchez une adresse, ou zoomez jusqu’aux parcelles pour lire chaque vente publiée par l’administration fiscale.',
    ),
    entries({
      around: () => {
        openSheet(false);
        locate.trigger();
      },
      estimate: () => {
        state.tab = 'estimer';
        drawTarget();
        render(true);
        openSheet(true);
      },
    }),
    savedView(),
  ];
  if (stats) {
    out.push(
      h(
        'label',
        { class: 'theme' },
        'Colorer la carte selon',
        h(
          'select',
          {
            id: 'theme-select',
            onchange: (e) => {
              setThemeKey(e.target.value);
              $('theme-select')?.focus();
            },
          },
          Object.entries(THEMES)
            .filter(([k]) => k === 'prix' || k === 'tend' || !indic || indic.has(k))
            .map(([k, x]) => h('option', { value: k, selected: k === state.theme }, x.label)),
        ),
      ),
    );
    if (th) out.push(h('p', { class: 'note' }, `${th.note} Source : ${th.src}.`));
    else if (!['logement', 'maison', 'appartement'].includes(state.f.type))
      out.push(
        h(
          'p',
          { class: 'flag' },
          `À cette échelle, la carte montre les logements. Zoomez pour voir : ${KINDS[state.f.type].label.toLowerCase()}.`,
        ),
      );
    const rows = Object.keys(family() === 'b' ? indic.departments(state.theme) : stats.dep)
      .map((c) => [c, areaValue('dep', c)])
      .filter(([c, v]) => v !== null && deps?.[c])
      .sort((a, b) => b[1] - a[1]);
    out.push(
      h('h3', {}, th ? `${th.label} par département` : `Prix médian des ${label} par département`),
      h(
        'table',
        {},
        h(
          'thead',
          {},
          h(
            'tr',
            {},
            ['Département', family() === 'e' ? 'Variation' : th ? 'Moyenne' : '€/m²', ...(th ? [] : ['Ventes'])].map((x) => h('th', {}, x)),
          ),
        ),
        h(
          'tbody',
          {},
          rows.map(([c, v]) =>
            h(
              'tr',
              {},
              h(
                'td',
                {},
                h('i', { class: 'swatch', style: `background:var(--${family()}${areaClass('dep', c, v)})` }),
                h('button', { onclick: () => goDep(c) }, deps[c].name),
              ),
              h('td', {}, th ? th.f(v) : n0(v)),
              th ? null : h('td', {}, n0(stats.dep[c][m + 3])),
            ),
          ),
        ),
      ),
      family() === 'e'
        ? null
        : h(
            'p',
            { class: 'note' },
            th ? 'Moyenne des communes, pondérée par leur population.' : `Ventes de ${stats.years[0]} à ${stats.years.at(-1)}.`,
          ),
    );
  }
  out.push(
    h('h3', {}, 'Outre-mer'),
    h(
      'p',
      { class: 'links' },
      ['971', '972', '973', '974'].map((c) =>
        h(
          'button',
          { class: 'link', onclick: () => goDep(c) },
          { 971: 'Guadeloupe', 972: 'Martinique', 973: 'Guyane', 974: 'La Réunion' }[c],
        ),
      ),
    ),
  );
  return out;
}
/** Télécharge le carnet : le seul moyen de le garder ailleurs, puisqu'il n'y a pas de compte. */
function backup() {
  const url = URL.createObjectURL(new Blob([toFile(store.get('saved'))], { type: 'application/json' }));
  h('a', { href: url, download: `au-m2-biens-${new Date().toLocaleDateString('sv-SE')}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
async function restore(file) {
  if (!file) return;
  try {
    if (file.size > 5e6) throw new Error('Ce fichier est trop gros pour une sauvegarde de vos biens.');
    const { list, added, updated } = merge(store.get('saved'), fromFile(await file.text()));
    if (!store.set('saved', list)) throw new Error('Votre navigateur bloque l’enregistrement sur cet appareil.');
    refreshNotes();
    follow(render);
    render();
    status(
      added || updated
        ? `${[added && plural(added, 'bien ajouté', 'biens ajoutés'), updated && plural(updated, 'bien mis à jour', 'biens mis à jour')].filter(Boolean).join(', ')}.`
        : 'Tous ces biens étaient déjà là.',
    );
  } catch (e) {
    status(e.message);
  }
}
const restoreButton = (label) => {
  const take = () => {
    const [file] = input.files;
    input.value = ''; // sans cela, reprendre le même fichier après une erreur ne ferait rien
    restore(file);
  };
  const input = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: take });
  return [h('button', { class: 'link', onclick: () => input.click() }, label), input];
};
let followed = false; // une fois par visite
const open = ({ parcel, at }) => {
  map.jumpTo({ center: at, zoom: 17.5 });
  selectParcel(parcel, null, at);
};
function savedView() {
  const list = store.get('saved');
  if (!list.length)
    return h('p', { class: 'note' }, 'Un bien enregistré s’affiche ici, avec vos notes. ', ...restoreButton('Reprendre une sauvegarde'));
  if (!followed) {
    followed = true;
    follow(render);
  }
  return h(
    'div',
    {},
    h('h3', {}, 'Vos biens enregistrés'),
    h(
      'ul',
      { class: 'saved' },
      list.map((x) =>
        h(
          'li',
          {},
          h(
            'span',
            {},
            h(
              'button',
              {
                class: 'link',
                onclick: () => open({ parcel: x.id, at: x.at }),
              },
              x.label,
            ),
            summary(x) && h('small', {}, summary(x)),
            freshSales(x.id, open, render),
          ),
          h('button', { class: 'link quiet', 'aria-label': `Retirer ${x.label}`, onclick: () => toggleSaved(x.id) }, 'Retirer'),
        ),
      ),
    ),
    list.length > 1 && h('p', {}, h('a', { href: 'comparer/#biens' }, 'Comparer ces biens')),
    h(
      'p',
      { class: 'note' },
      'L’État publie de nouvelles ventes deux fois par an. Celles qui se sont faites à moins de 300 m d’un bien s’affichent alors sous son adresse.',
    ),
    h('p', { class: 'note' }, 'Gardés sur cet appareil seulement. Une sauvegarde les protège et les transfère sur un autre.'),
    h(
      'p',
      { class: 'links' },
      h('button', { class: 'link', onclick: backup }, 'Sauvegarder mes biens'),
      ...restoreButton('Reprendre une sauvegarde'),
    ),
  );
}
function goDep(c) {
  const d = deps?.[c];
  if (d) {
    state.tab = 'marche';
    map.fitBounds(d.box, { padding: 30, minZoom: 8 });
    openSheet(false);
  }
}
