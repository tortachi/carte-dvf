// Fiche d'une parcelle : ses ventes, puis ses environs.
import { KIND_LABEL, median, usable } from './core.js';
import { day, eur, eurm2, h, m2, pct, plural } from './ui.js';
import { parcelPoint } from './acces.js';
import { isSaved, state, store } from './etat.js';
import { all, communes, status } from './donnees.js';
import { phone, selectParcel } from './carte.js';
import { estimateFrom } from './estimation.js';
import { render } from './panneau.js';
import { describe, SORTS } from './ventes.js';

const NOTES = {
  nature: 'Ce n’est pas une vente classique : elle ne compte pas dans les médianes.',
  symbolique: 'Prix symbolique : elle ne compte pas dans les médianes.',
  groupee: 'Plusieurs biens vendus pour un prix unique : elle ne compte pas dans les médianes.',
  atypique: 'Prix au m² très inhabituel : elle ne compte pas dans les médianes.',
};
/** Prix médian au m² de la commune pour ce type de bien, s'il repose sur dix ventes au moins. */
function cityMedian({ com, kind }) {
  const cut = communes.get(com)?.cut;
  if (cut) return cut.m[kind] ?? null; // commune lue par quartiers : calculé d'avance
  const l = all.filter((o) => o.kind === kind && o.com === com && usable(o));
  return l.length >= 10 ? median(l.map((o) => o.ppm2)) : null;
}
let fiche = null; // module des environs, lu à la première fiche
export const loadFiche = () =>
  (fiche ??= import('./fiche.js').catch((e) => {
    fiche = null;
    throw e;
  }));
let around = null; // { id, el } de la fiche ouverte
function surroundings(id, at) {
  if (around?.id === id) return around.el;
  const mine = (around = { id, el: h('p', { class: 'sub' }, 'Chargement des environs…') });
  loadFiche().then(
    (m) => {
      const el = m.parcelContext(id, at);
      el.querySelector('h3').ariaLevel = phone() ? 2 : 3;
      mine.el.replaceWith(el);
      mine.el = el;
    },
    (e) => {
      console.warn(e);
      if (around === mine) around = null;
      mine.el.replaceChildren(
        'Les environs n’ont pas pu être chargés. ',
        h('button', { class: 'link', onclick: () => render() }, 'Réessayer'),
      );
    },
  );
  return mine.el;
}
export function parcelView() {
  const id = state.parcel,
    sales = all.filter((s) => s.parcels.includes(id)).sort(SORTS.date[1]);
  const code = id.slice(0, 5),
    c = communes.get(code),
    s0 = sales[0];
  const at = state.parcelAt || (s0 && s0.lon !== null ? [s0.lon, s0.lat] : null);
  const label = s0?.addr
    ? `${s0.addr}, ${s0.city}`
    : `Parcelle ${id.slice(8, 10).replace(/^0/, '')} ${+id.slice(10)}${c ? `, ${c.name}` : ''}`;
  if (!at && state.locating !== id) {
    // Lien partagé vers une parcelle sans vente : on retrouve sa position par le cadastre.
    state.locating = id;
    parcelPoint(id)
      .catch(() => null)
      .then((pt) => {
        if (pt && state.parcel === id && !state.parcelAt) {
          state.parcelAt = pt;
          render();
        }
      });
  }
  const loading = !c || c.status === 'loading';
  const area = state.parcelInfo?.contenance;
  const out = [
    h(
      'p',
      { class: 'ficheTop' },
      h('button', { class: 'back', onclick: () => selectParcel(null) }, 'Résultats'),
      at &&
        h(
          'button',
          { class: 'btn save', 'aria-pressed': String(isSaved(id)), onclick: () => toggleSaved(id, label, at) },
          isSaved(id) ? 'Enregistré' : 'Enregistrer',
        ),
    ),
    h('h2', { 'aria-level': phone() ? 1 : null }, label), // sur téléphone, le titre du site est masqué par la fiche
    h(
      'p',
      { class: 'sub' },
      `Section ${id.slice(8, 10).replace(/^0/, '')}, parcelle ${+id.slice(10)}${area ? `, ${m2(area)}` : ''}. Référence ${id}.`,
    ),
    at &&
      h(
        'p',
        { class: 'links' },
        h(
          'a',
          {
            href: `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${at[1]},${at[0]}`,
            target: '_blank',
            rel: 'noopener noreferrer',
          },
          'Voir la rue',
        ),
        h(
          'a',
          {
            href: `https://www.geoportail.gouv.fr/carte?c=${at[0]},${at[1]}&z=19&permalink=yes`,
            target: '_blank',
            rel: 'noopener noreferrer',
          },
          'Géoportail',
        ),
        h('button', { class: 'link', style: 'padding:0', onclick: () => estimateFrom(s0, at) }, 'Estimer ici'),
      ),
  ];
  if (!sales.length)
    out.push(
      h(
        'p',
        { class: 'flag' },
        loading
          ? 'Chargement des ventes…'
          : c.status === 'error'
            ? 'Les ventes de cette commune n’ont pas pu être chargées.'
            : 'Aucune vente publiée pour cette parcelle sur la période disponible.',
      ),
    );
  // Revente du même bien : même type et même surface.
  sales.forEach((s, i) => {
    const prev =
      usable(s) &&
      sales.slice(i + 1).find((o) => usable(o) && o.kind === s.kind && o.area === s.area && o.rooms === s.rooms && s.kind === 'maison');
    const { ppm2 } = s,
      mid = usable(s) ? cityMedian(s) : null,
      gap = mid ? ppm2 / mid - 1 : null;
    const items = new Map();
    for (const it of s.items) {
      const k = [KIND_LABEL[it.type], it.area ? m2(it.area) : '', it.rooms ? plural(it.rooms, 'pièce') : ''].filter(Boolean).join(', ');
      items.set(k, (items.get(k) || 0) + 1);
    }
    // Un seul logement et ses dépendances : une phrase suffit, pas de liste.
    const annex = s.items.filter((i) => i.type !== 'dependance').length === 1 && s.items.length - 1;
    out.push(
      h(
        'article',
        { class: 'deed' },
        h('div', { class: 'price' }, eur(s.price)),
        h('p', { class: 'sub' }, `${s.nature}, le ${day(s.date)}`),
        h('p', {}, h('b', {}, describe(s)), annex > 0 && `, avec ${plural(annex, 'dépendance')}`, ppm2 ? `, soit ${eurm2(ppm2)}` : ''),
        gap !== null &&
          h(
            'p',
            {},
            Math.abs(gap) < 0.03
              ? `Dans la médiane de ${s.city}.`
              : `${pct(Math.abs(gap)).slice(1)} ${gap > 0 ? 'au-dessus' : 'en dessous'} de la médiane de ${s.city} pour ce type de bien.`,
          ),
        prev && h('p', {}, `${pct(s.price / prev.price - 1)} depuis la vente du ${day(prev.date)}.`),
        !(annex > 0) &&
          s.items.length > 1 &&
          h(
            'ul',
            {},
            [...items].map(([k, n]) => h('li', {}, n > 1 ? `${n} × ${k}` : k)),
          ),
        s.land && s.kind !== 'terrain' ? h('p', { class: 'sub' }, `Terrain : ${m2(s.land)}`) : null,
        s.parcels.length > 1 && h('p', { class: 'sub' }, `Vente portant sur ${s.parcels.length} parcelles.`),
        s.note && h('span', { class: 'flag' }, NOTES[s.note]),
      ),
    );
  });
  if (at) out.push(surroundings(id, at));
  return out;
}
export function toggleSaved(id, label, at) {
  const list = store.get('saved');
  const ok = store.set('saved', isSaved(id) ? list.filter((x) => x.id !== id) : [{ id, label, at }, ...list].slice(0, 50));
  if (!ok) status('Votre navigateur bloque l’enregistrement sur cet appareil.');
  render();
}
