// Jeu « Devinez le prix » : cinq communes, une carte, des indices et un curseur.
import { failed, indicators, json, nice, once } from './communes.js';
import { CODE, DEP, LAT, LON, NAME, PEOPLE, PRICE, SALES } from './decouvrir.js';
import { address, spot } from './image.js';
import { EXTRA, THEMES } from './indicators.js';
import { store } from './memoire.js';
import { pagePath } from './pages.js';
import { imageButton } from './partager.js';
import { draw, LEVELS, points, priceAt, replay, ROUNDS, TOP, word } from './partie.js';
import { eurm2, h, n0, pct, plural, s } from './ui.js';

const box = document.getElementById('jeu'),
  DEPS = JSON.parse(document.getElementById('deps').textContent),
  CLUES = ['mais', 'sec', 'evol', 'temp'],
  START = 45; // le curseur part du milieu, vers 2 400 €/m²
const data = once(() => Promise.all([json('../explorer/communes.json'), json('../explorer/carte.json')]));
const best = () => +store.get('record') || 0;
let level = 'connues',
  game = null; // { towns, answers }

const place = (c) => `${nice(c)}, ${DEPS[c[DEP]][1]}`;
function france(map, c) {
  const { x, y } = spot(map, c[LON], c[LAT]);
  return s(
    'svg',
    { viewBox: `0 0 ${map.w} ${map.h}`, class: 'france where', role: 'img', 'aria-label': `${place(c)}, sur la carte de France` },
    ...Object.values(map.deps).map(([, d]) => s('path', { d })),
    s('circle', { cx: x, cy: y, r: 11 }),
  );
}
/** Indices de la commune ; ils arrivent après la question, dans une place déjà réservée. */
async function clues(c, list) {
  const row = (label, value) => h('li', {}, `${label} : `, h('b', {}, value));
  const first = c[PEOPLE] ? [row('Habitants', n0(c[PEOPLE]))] : [];
  list.replaceChildren(...first);
  try {
    const ind = await indicators([c[CODE]]);
    list.replaceChildren(
      ...first,
      ...CLUES.flatMap((k) => {
        const v = ind.has(k) ? ind.value(k, c[CODE]) : null,
          t = THEMES[k] || EXTRA[k];
        return v === null ? [] : [row(t.label, t.f(v))];
      }),
    );
  } catch {
    if (!first.length) list.replaceChildren(h('li', {}, 'Pas d’indice pour cette commune.'));
  }
}
function round(map) {
  const n = game.answers.length,
    c = game.towns[n];
  const out = h('output', { for: 'prix' }, eurm2(priceAt(START))),
    list = h('ul', { class: 'facts clues' }),
    title = h('h2', { tabindex: -1 }, nice(c), h('small', {}, ` ${DEPS[c[DEP]][1]}`)),
    answer = h('div', { class: 'answer' });
  const range = h('input', {
    id: 'prix',
    type: 'range',
    min: 0,
    max: 100,
    step: 1,
    value: START,
    'aria-valuetext': eurm2(priceAt(START)),
    oninput: () => {
      out.textContent = eurm2(priceAt(+range.value));
      range.setAttribute('aria-valuetext', out.textContent);
    },
  });
  const check = h('button', { type: 'button', class: 'btn main', onclick: () => reveal() }, 'Valider mon prix');
  const reveal = () => {
    const guess = priceAt(+range.value),
      won = points(guess, c[PRICE]),
      gap = guess / c[PRICE] - 1,
      last = n + 1 === ROUNDS,
      next = h(
        'button',
        { type: 'button', class: 'btn main', onclick: () => (last ? finish() : round(map)) },
        last ? 'Voir mon score' : 'Commune suivante',
      );
    game.answers.push({ guess, won });
    range.disabled = true;
    check.remove();
    answer.append(
      h(
        'div',
        { role: 'status' },
        h('p', { class: 'verdict' }, h('b', {}, `${word(won)} : ${plural(won, 'point')}`)),
        h(
          'p',
          {},
          'Le prix médian est de ',
          h('b', {}, eurm2(c[PRICE])),
          `, d’après ${plural(c[SALES], 'vente')}. `,
          Math.abs(gap) < 0.005
            ? 'Vous avez trouvé.'
            : `Vous étiez ${pct(Math.abs(gap)).slice(1)} ${gap > 0 ? 'au-dessus' : 'en dessous'}.`,
        ),
      ),
      h('p', { class: 'actions' }, next),
    );
    next.focus({ preventScroll: true });
    answer.scrollIntoView({ block: 'nearest' });
  };
  answer.append(check);
  box.replaceChildren(
    h('p', { class: 'note' }, `Commune ${n + 1} sur ${ROUNDS}. Score : ${n0(total())}.`),
    title,
    h('div', { class: 'round' }, france(map, c), list),
    h('div', { class: 'form' }, h('label', { class: 'wide' }, 'Votre prix : ', out, range)),
    answer,
  );
  if (n) {
    title.focus({ preventScroll: true });
    box.scrollIntoView({ block: 'start' });
  }
  clues(c, list);
}
const total = () => game.answers.reduce((t, a) => t + a.won, 0);
function finish() {
  const score = total(),
    old = best(),
    said = h('p', { class: 'note', role: 'status' }),
    title = h('h2', { tabindex: -1 }, `Votre score : ${n0(score)} sur ${n0(ROUNDS * TOP)}`);
  if (score > old) store.set('record', score);
  const url = `${location.origin}${location.pathname}#villes=${game.towns.map((c) => c[CODE]).join('.')}`,
    text = `J’ai fait ${n0(score)} points sur ${n0(ROUNDS * TOP)} à « Devinez le prix ». À vous, avec les mêmes communes :`;
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ text, url });
      else {
        await navigator.clipboard.writeText(`${text} ${url}`);
        said.textContent = 'Lien copié : collez-le où vous voulez.';
      }
    } catch (e) {
      if (e.name !== 'AbortError') said.replaceChildren('Copiez ce lien : ', h('a', { href: url }, url));
    }
  };
  // Ni commune ni prix sur l'image : qui relève le défi ne doit rien y lire.
  const [picture, told] = imageButton(async () => [
    {
      title: 'Devinez le prix',
      sub: 'Le prix au m² de cinq communes de France',
      big: `${n0(score)} points`,
      under: `sur ${n0(ROUNDS * TOP)}`,
      rows: game.answers.map((a, i) => ({ left: `Commune ${i + 1}`, bar: a.won / TOP, right: n0(a.won) })),
      link: address('deviner/'),
      foot: 'À vous de jouer. Sans compte ni publicité.',
    },
    'mon score',
  ]);
  box.replaceChildren(
    title,
    h(
      'p',
      {},
      score > old
        ? old
          ? `C’est votre record. L’ancien était de ${n0(old)}.`
          : 'C’est votre premier score.'
        : `Votre record reste de ${n0(old)}.`,
    ),
    h(
      'ol',
      { class: 'ranks' },
      game.towns.map((c, i) =>
        h(
          'li',
          {},
          h('span', {}, h('a', { href: `../${pagePath(c[CODE], c[NAME], DEPS[c[DEP]][1])}` }, nice(c)), h('small', {}, DEPS[c[DEP]][1])),
          h(
            'span',
            {},
            h('b', {}, eurm2(c[PRICE])),
            h('small', {}, `vous : ${eurm2(game.answers[i].guess)}, ${plural(game.answers[i].won, 'point')}`),
          ),
        ),
      ),
    ),
    picker(),
    h(
      'p',
      { class: 'actions' },
      h('button', { type: 'button', class: 'btn main', onclick: () => play() }, 'Rejouer'),
      h('button', { type: 'button', class: 'btn', onclick: share }, 'Défier quelqu’un'),
      picture,
    ),
    said,
    told,
    h('p', { class: 'note' }, 'Votre record reste sur cet appareil. Le lien de défi contient les cinq communes, rien d’autre.'),
  );
  title.focus({ preventScroll: true });
  box.scrollIntoView({ block: 'start' });
}
const picker = () =>
  h(
    'div',
    { class: 'form' },
    h(
      'label',
      {},
      'Communes de la prochaine partie',
      h(
        'select',
        { id: 'niveau', onchange: (e) => (level = e.target.value) },
        Object.entries(LEVELS).map(([k, [t]]) => h('option', { value: k, selected: k === level }, t)),
      ),
    ),
  );
/** « shared » : communes d'un défi reçu, lues dans l'adresse. */
async function play(shared) {
  try {
    const [{ communes }, map] = await data(),
      same = replay(communes, shared);
    if (!shared && location.hash) history.replaceState(null, '', location.pathname);
    game = { towns: same ?? draw(communes, level), answers: [] };
    round(map);
    if (shared && !same) box.prepend(h('p', { role: 'status' }, 'Ce défi n’est plus disponible : voici une nouvelle partie.'));
  } catch (e) {
    console.warn('Jeu', e);
    box.replaceChildren(failed(() => play(shared)));
  }
}
const invited = () => new URLSearchParams(location.hash.slice(1)).get('villes');
addEventListener('hashchange', () => invited() && play(invited()));
play(invited());
