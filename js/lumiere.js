// Soleil à un endroit : lecture des bâtiments et du relief, puis ce qu'on en dit, sur la page et dans la fiche d'une parcelle.
import { GEO, wfsBox } from './acces.js';
import { around, blocks, dayOf, facades, FLOOR, inside, length, nearest, plane, said, SEASONS, skyline, spells, total } from './soleil.js';
import { h } from './ui.js';

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export const dayName = (d) => `${+d.slice(-2)} ${MONTHS[+d.slice(-5, -3) - 1]}`;
export const full = (md, now = new Date()) => (md ? `${now.getFullYear()}-${md}` : now.toLocaleDateString('sv-SE'));

/** Altitudes de l'IGN ; null en cas de panne : le calcul se passe alors du relief. */
async function altitudes(list) {
  try {
    const col = (i) => list.map((p) => p[i].toFixed(5)).join('|'),
      r = await fetch(`${GEO}/altimetrie/1.0/calcul/alti/rest/elevation.json`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ lon: col(0), lat: col(1), resource: 'ign_rge_alti_wld', delimiter: '|', zonly: 'true' }),
        signal: AbortSignal.timeout(15000),
      });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const { elevations } = await r.json();
    return elevations.length === list.length ? elevations : null;
  } catch (e) {
    console.warn('Relief', e);
    return null;
  }
}
/** Tout ce qui peut cacher le soleil autour d'un point : { origin, plane, list, line, ground }. « half » : mètres de chaque côté. */
export async function surroundings(origin, half = 350) {
  const { from } = plane(origin),
    [w, s] = from([-half, -half]),
    [e, n] = from([half, half]);
  const [features, z] = await Promise.all([
    wfsBox('BDTOPO_V3:batiment', [w, s, e, n], '', 'geometrie', undefined, 'geometrie,hauteur,altitude_minimale_sol'),
    altitudes(around(origin)),
  ]);
  return { origin, plane: plane(origin), list: blocks(features, origin), line: z && skyline(z), ground: z?.[0] > -500 ? z[0] : null };
}

const days = (env) => SEASONS.map((d) => dayOf(full(d), env.origin));
const hours = (n) => (n ? length(n) : 'aucun');
const NOTE = 'Durées par ciel dégagé. Les bâtiments et le relief sont comptés, pas les arbres ni les nuages.';
/** Une journée en bande, de 5 h à 22 h : le soleil en clair, l'ombre en sombre. */
const [FROM, TO] = [300, 1320];
export const band = (list, name) =>
  h(
    'div',
    { class: 'bande-jour' },
    h('span', {}, name),
    h(
      'div',
      { role: 'img', 'aria-label': `Soleil ${said(list)}` },
      list.map(([a, b]) => {
        const at = (t) => ((Math.max(FROM, Math.min(TO, t)) - FROM) / (TO - FROM)) * 100;
        return h('i', { style: `left:${at(a).toFixed(1)}%;width:${(at(b) - at(a)).toFixed(1)}%` });
      }),
    ),
    h('b', {}, hours(total(list))),
  );
export const ruler = () => h('p', { class: 'heures', 'aria-hidden': 'true' }, ['6 h', '10 h', '14 h', '18 h', '22 h'].map((x) => h('span', {}, x))); // prettier-ignore

let floor = 0; // étage choisi, gardé d'un bâtiment à l'autre
/** Soleil sur chaque façade, à l'étage choisi. « today » : jour montré heure par heure, ou rien. */
export function facadeReport(env, b, today) {
  const sides = facades(b, env.list),
    top = Math.max(0, Math.ceil((b.tall - 1.5) / FLOOR) - 1),
    box = h('div', {});
  if (!sides.length)
    return { main: 'aucune façade libre', el: h('p', {}, 'Ce bâtiment n’a pas de façade libre d’après le plan de l’IGN.') };
  const look = (s, day) => spells({ xy: s.xy, z: Math.min(floor, top) * FLOOR + 1.5, ground: b.foot ?? env.ground, normal: s.normal }, day, env.list, env.line); // prettier-ignore
  const paint = () => {
    const all = days(env),
      rows = sides.map((s) => [s, all.map((d) => total(look(s, d)))]),
      best = rows.reduce((a, c) => (c[1][0] > a[1][0] ? c : a));
    box.replaceChildren(
      h('p', {}, best[1][0] ? `En hiver, le soleil éclaire surtout la façade ${best[0].name} : ${length(best[1][0])} par jour.` : 'En hiver, aucune façade ne voit le soleil à cette hauteur.'), // prettier-ignore
      h(
        'table',
        { class: 'cotes' },
        h(
          'thead',
          {},
          h(
            'tr',
            {},
            ['Façade', ...SEASONS.map((d) => dayName(d).replace('décembre', 'déc.'))].map((x) => h('th', { scope: 'col' }, x)),
          ),
        ),
        h('tbody', {}, rows.map(([s, l]) => h('tr', {}, h('th', { scope: 'row' }, s.name[0].toUpperCase() + s.name.slice(1)), l.map((n) => h('td', {}, hours(n)))))), // prettier-ignore
      ),
      ...(today ? [h('p', { class: 'jour' }, `Le ${dayName(today)}, heure par heure`), ...sides.map((s) => band(look(s, dayOf(today, env.origin)), s.name)), ruler()] : []), // prettier-ignore
      h('p', { class: 'note' }, NOTE),
    );
    return best;
  };
  const best = paint(),
    names = ['Rez-de-chaussée', '1er étage', ...Array.from({ length: Math.max(0, top - 1) }, (_, i) => `${i + 2}e étage`)];
  const pick =
    top > 0 &&
    h(
      'label',
      { class: 'etage' },
      'À quel étage ? ',
      h(
        'select',
        { onchange: (e) => ((floor = +e.target.value), paint()) },
        names.slice(0, top + 1).map((x, i) => h('option', { value: i, selected: i === Math.min(floor, top) }, x)),
      ),
    );
  return {
    main: best[1][0] ? `façade ${best[0].name}, ${length(best[1][0])} en hiver` : 'aucun en hiver',
    el: h('div', {}, pick || '', box),
  };
}
/** Soleil au sol, à un endroit précis : jardin, terrasse, balcon de plain-pied. */
export function groundReport(env, xy, today) {
  const close = nearest(env.list, xy, 60),
    look = (day) => spells({ xy, z: 0.5, ground: close?.foot ?? env.ground }, day, env.list, env.line),
    rows = [...new Set([...SEASONS.map((d) => full(d)), today])].filter(Boolean);
  return h(
    'div',
    {},
    rows.map((d) => band(look(dayOf(d, env.origin)), dayName(d))),
    ruler(),
    h('p', { class: 'note' }, NOTE),
  );
}
/** Rubrique « Soleil » de la fiche. */
export async function sunlight(at) {
  const env = await surroundings(at),
    b = nearest(env.list, [0, 0]),
    link = h('p', {}, h('a', { href: `soleil/#c=${at[1].toFixed(5)},${at[0].toFixed(5)},17.5&p=${at[1].toFixed(5)},${at[0].toFixed(5)}` }, 'Voir les ombres heure par heure')); // prettier-ignore
  if (!b) return ['terrain sans bâtiment', h('p', {}, 'Soleil au milieu du terrain :'), groundReport(env, [0, 0]), link];
  const { main, el } = facadeReport(env, b);
  return [main, !inside([0, 0], b) && h('p', { class: 'note' }, 'Bâtiment le plus proche du point.'), el, link];
}
