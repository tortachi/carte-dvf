// Fiche d'une parcelle : ce que les services publics disent de ses environs. Module lu à la première fiche ouverte.
import { copyOf, servedBy } from './copie.js';
import { day, h } from './ui.js';
import * as points from './points.js';
import { area, energy, estate, phones } from './logement.js';
import { land, risks, urbanism } from './terrain.js';
import { moving, nearby, schools } from './quotidien.js';
import { ownership } from './proprietaire.js';
import { officialRisks } from './risques.js';
import { permitsAround } from './permis.js';
import { sunlight } from './lumiere.js';
import { networks } from './voisinage.js';

/**
 * Rubriques de la fiche, de la plus utile à un acheteur à la plus rare. Toutes sont repliées : l'essentiel se lit sur leur titre.
 * Chaque fonction rend d'abord ce résumé, puis le détail. « later » : service lent, interrogé seulement quand on déplie.
 * Chaque fonction signale aussi au résumé ce qu'elle a trouvé (mark), si sa lecture est complète, et si elle est à refaire.
 * « mute » : rien à y signaler.
 */
const SECTIONS = [
  { title: 'Risques connus', src: 'Géorisques (BRGM, ministère de la Transition écologique), IGN', fn: officialRisks },
  { title: 'Inondation et pente', src: 'Vigicrues, IGN, Géoportail de l’urbanisme', fn: risks },
  { title: 'Urbanisme', src: 'Géoportail de l’urbanisme', fn: urbanism },
  { title: 'Énergie', src: 'ADEME', fn: energy, copy: 'dpe' },
  { title: 'Bâtiment', src: 'IGN et DGFiP, Anah', fn: estate },
  { title: 'Propriétaire', src: 'DGFiP, parcelles des personnes morales', fn: ownership, mute: true },
  { title: 'Écoles', src: 'Éducation nationale', fn: schools, copy: 'ecoles' },
  { title: 'Services', src: 'INSEE, ANCT, ADEME', fn: nearby },
  { title: 'Déplacements', src: 'IGN, ministère de l’Intérieur, Geovelo et OpenStreetMap, transport.data.gouv.fr', fn: moving },
  { title: 'Soleil', src: 'calcul d’après IGN, BD TOPO et RGE ALTI', fn: sunlight, later: true, mute: true, wait: 'Calcul des ombres…' },
  { title: 'Trains et réseaux', src: 'IGN, Géorisques', fn: networks },
  { title: 'Niveau de vie', src: 'INSEE', fn: area, mute: true },
  { title: 'Réseau mobile', src: 'Arcep', fn: phones, mute: true },
  { title: 'Champs et friches', src: 'IGN, INAO, Cerema (Cartofriches)', fn: land },
  {
    title: 'Permis de construire',
    src: 'Sitadel, ministère de la Transition écologique',
    fn: permitsAround,
    copy: 'permis',
    later: true,
    mute: true,
  },
];
/** « 2026-12-28 » → « du 28 décembre 2026 » ; « 2026-11 » → « de novembre 2026 ». */
const edition = (d) => {
  if (d.length > 7) return `du ${day(d)}`;
  const month = day(`${d}-15`).replace(/^\d+\s/, '');
  return /^[ao]/.test(month) ? `d’${month}` : `de ${month}`;
};
/** Une réponse absente ou partielle est redemandée d'office, tant que la fiche est à l'écran ; ensuite, il reste le bouton. */
const AGAIN = [20000, 60000];
const cache = new Map(); // parcelle → { el, resume }
export const parcelContext = (id, at) => context(id, at, 'Autour de cette parcelle', SECTIONS);
/** Ce qu'un acheteur doit vérifier à une adresse, sans connaître la parcelle. */
export const placeContext = (at) => context(`@${at}`, at, null, SECTIONS.slice(0, 3));
/** Résumé des rubriques : il s'affiche d'un coup, une fois les services lus, pour ne pas bouger sous le doigt. */
function brief(boxes) {
  const el = h('div', { class: 'brief' }, h('p', { class: 'sub', role: 'status' }, 'Lecture des données publiques…')),
    found = new Map(),
    missing = new Set(),
    names = (l) => [...l].join(', ').toLowerCase();
  let shown = false;
  const item = ([title, p]) =>
    h(
      'li',
      {},
      h(
        'button',
        {
          class: 'link',
          onclick: () => {
            const box = boxes.get(title);
            box.open = true;
            box.scrollIntoView({ block: 'start' });
            box.querySelector('summary').focus({ preventScroll: true });
          },
        },
        p.text,
      ),
    );
  const paint = () => {
    shown = true;
    const level = +(el.parentElement?.querySelector('h3')?.ariaLevel ?? 3) + 1; // sur téléphone, les titres montent d'un cran
    const waiting = [...boxes.keys()].filter((t) => !found.has(t) && !missing.has(t));
    const all = [...boxes.keys()].flatMap((t) => (found.get(t) ?? []).map((p) => [t, p])),
      group = (name, l) => l.length > 0 && [h('h4', { 'aria-level': level }, name), h('ul', {}, l.map(item))];
    el.replaceChildren(
      ...[
        h('p', { role: 'status' }, h('b', {}, points.headline(all.map(([, p]) => p)), '.')),
        group(
          'À vérifier',
          all.filter(([, p]) => p.see),
        ),
        group(
          'Points forts',
          all.filter(([, p]) => !p.see),
        ),
        waiting.length > 0 && h('p', { class: 'note' }, `Encore en lecture : ${names(waiting)}.`),
        missing.size > 0 && h('p', { class: 'note' }, `Résumé incomplet, réponse absente ou partielle : ${names(missing)}.`),
        h('p', { class: 'note' }, 'D’après les données publiques seulement. Rien ne remplace une visite.'),
      ]
        .flat()
        .filter(Boolean),
    );
  };
  return {
    el,
    paint,
    set(title, list, whole) {
      if (list) found.set(title, list);
      if (whole) missing.delete(title);
      else missing.add(title);
      if (shown) paint(); // une rubrique relancée après une panne
    },
  };
}
/** Blocs repliables ; chacun se charge à part, une panne n'affecte pas les autres. */
function context(id, at, heading, sections) {
  const old = cache.get(id);
  if (old) {
    old.resume();
    return old.el;
  }
  const el = h('section', { class: 'context' }, heading && h('h3', {}, heading)),
    boxes = new Map(),
    sum = heading && brief(boxes),
    runs = [],
    poor = new Set(); // rubriques à redemander
  if (sum) el.append(sum.el);
  for (const { title, src, fn, copy, mute, later: slow, wait } of sections) {
    const later = slow && !copyOf(copy);
    const body = h('div', { class: 'body' }),
      fact = h('small', {}, later ? 'à ouvrir' : '…');
    let busy = false,
      timer = 0,
      waits = [...AGAIN];
    /** « quiet » : reprise d'office ; ce qui est affiché reste en place tant qu'il n'y a pas mieux. */
    const run = async (quiet = false) => {
      if (busy) return;
      busy = true;
      clearTimeout(timer);
      if (!quiet)
        body.replaceChildren(
          h(
            'p',
            { class: 'sub', role: 'status' },
            wait ?? (later ? 'Chargement… Ce registre met quelques secondes à répondre.' : 'Chargement…'),
          ),
        );
      let redo = false;
      const draw = ([main, ...rest]) => {
        fact.textContent = main;
        body.replaceChildren(
          ...rest.flat().filter(Boolean),
          redo ? h('p', {}, 'Réponse incomplète. ', retry()) : '',
          h('p', { class: 'src' }, `Source : ${src}${copy && servedBy(copy) ? `, copie ${edition(servedBy(copy))}` : ''}`),
        );
      };
      // Première version, en attendant : jamais à la place d'une réponse déjà affichée.
      const early = (l) => quiet || draw(l);
      try {
        let found = [[], true];
        const answer = await fn(
          at,
          id,
          (list, whole = true, stale = false) => {
            found = [list, whole];
            redo = !whole || stale;
          },
          early,
        );
        if (!mute) sum?.set(title, ...found);
        draw(answer);
      } catch (e) {
        console.warn(title, e);
        redo = true;
        if (!quiet) {
          if (!mute) sum?.set(title, null, false);
          fact.textContent = 'ne répond pas';
          body.replaceChildren(h('p', { class: 'sub' }, 'Ce service public ne répond pas. '), retry());
        }
      }
      busy = false;
      if (redo) {
        poor.add(resume);
        plan();
      } else poor.delete(resume);
    };
    const plan = () => {
      if (later || !waits.length) return;
      timer = setTimeout(() => el.isConnected && !document.hidden && run(true), waits.shift());
      timer.unref?.(); // hors du navigateur, dans les tests
    };
    const resume = () => {
      waits = [...AGAIN];
      if (!later) run(true);
    };
    const retry = () =>
      h(
        'button',
        {
          class: 'link',
          onclick: () => {
            waits = [...AGAIN];
            box.querySelector('summary').focus({ preventScroll: true }); // le bouton va disparaître
            run();
          },
        },
        'Réessayer',
      );
    const box = h('details', {}, h('summary', {}, h('span', {}, title), fact), body);
    if (later) box.addEventListener('toggle', () => run(), { once: true });
    else {
      const done = run();
      if (!mute) runs.push(done);
    }
    if (!mute) boxes.set(title, box);
    el.append(box);
  }
  // Un service très lent ne retient pas le résumé plus de huit secondes.
  if (sum) Promise.race([Promise.all(runs), new Promise((ok) => setTimeout(ok, 8000))]).then(sum.paint);
  if (cache.size > 30) cache.delete(cache.keys().next().value);
  // Fiche rouverte : ce qui manquait est redemandé.
  cache.set(id, { el, resume: () => [...poor].forEach((again) => again()) });
  return el;
}
