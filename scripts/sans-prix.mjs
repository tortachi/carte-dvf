// Pages des communes d'Alsace, de Moselle et de Mayotte : l'État n'y publie pas les ventes, le reste est connu.
import { writeFile } from 'node:fs/promises';
import { distance } from '../js/core.js';
import { uncovered } from '../js/couverture.js';
import { depOf } from '../js/pages.js';
import { eurm2, n0, plural } from '../js/ui.js';
import { page, within } from './editions.mjs';
import { esc, table, networksLink } from './html.mjs';
import { pastSection } from './histoire.mjs';
import { risksSection } from './risques.mjs';
import { livingSection } from './vivre.mjs';

const ONLINE = process.env.PREVIOUS_DATA || 'https://tortachi.github.io/carte-dvf/data/';
export const UNSOLD = ['57', '67', '68', '976'];
/** Une réponse de geo.api.gouv.fr → { code, name, zip, lon, lat, people }. */
export const town = (c) => {
  const [lon, lat] = (c.mairie ?? c.centre).coordinates;
  return { code: c.code, name: c.nom, zip: c.codesPostaux[0] ?? '', lon, lat, people: c.population ?? null, dep: depOf(c.code) };
};
/** Communes de ces départements, par département. En panne, celles du site en ligne ; à défaut, aucune page plutôt qu'un échec. */
export async function unsoldTowns(deps, file) {
  if (!deps.length) return {};
  let all;
  try {
    all = await within(2 * 60000, async () => {
      const get = async (d) =>
        (await page(`https://geo.api.gouv.fr/departements/${d}/communes?fields=nom,code,codesPostaux,mairie,centre,population`)).json();
      return Object.fromEntries(await Promise.all(deps.map(async (d) => [d, (await get(d)).map(town)])));
    });
  } catch (e) {
    console.warn(`::warning::Communes sans prix : liste du site en ligne reprise (${e.message})`);
    all = await page(`${ONLINE}sans-prix.json`)
      .then((r) => r.json())
      .catch(() => ({}));
  }
  await writeFile(file, JSON.stringify(all));
  return Object.fromEntries(Object.entries(all).filter(([d, l]) => deps.includes(d) && l.length));
}
/** Les dix communes les plus proches parmi celles-ci. */
export const around = (c, list) =>
  list
    .filter((o) => o !== c)
    .map((o) => [distance(c.lon, c.lat, o.lon, o.lat), o])
    .sort((a, b) => a[0] - b[0])
    .slice(0, 10)
    .map(([, o]) => o);

/** Aperçus des liens : les départements, et leurs communes les plus peuplées. Rend [identifiant, carte] ; sans prix, donc sans chiffre de prix. */
export function unsoldPictures(unsold, names, count = 60) {
  const under = 'Impôts, services, risques et vie sur place',
    motto = 'Les données publiques, commune par commune',
    all = Object.entries(unsold);
  return [
    ...all.map(([d, l]) => [d, { title: names[d], sub: 'Commune par commune', big: plural(l.length, 'commune'), under, motto, on: d }]),
    ...all
      .flatMap(([, l]) => l)
      .filter((c) => c.people)
      .sort((a, b) => b.people - a.people)
      .slice(0, count)
      .map((c) => [
        c.code,
        {
          title: c.name,
          sub: names[c.dep],
          big: people(c.people),
          under,
          motto,
          ...(c.dep.startsWith('97') ? {} : { at: [+c.lon.toFixed(3), +c.lat.toFixed(3)] }),
        },
      ]),
  ];
}
const people = (n) => (n ? plural(n, 'habitant') : '');
/** « near » : [{ href, name, people }]. */
export function unsoldBody(c, { title, profile, risks, past, near }) {
  const map = `../../#c=${c.lat.toFixed(4)},${c.lon.toFixed(4)},13.5`;
  return `<h1>${esc(c.name)}${c.zip ? ` <span>${c.zip}</span>` : ''}</h1>
<p>${[people(c.people), uncovered('ventes', c.code)].filter(Boolean).join('. ')} Voici ce que les autres données publiques disent de la commune.</p>
<p class="actions"><a class="btn main" href="${map}&amp;o=commune">Voir sur la carte</a></p>
${livingSection(profile, title, c.code)}
${risksSection(risks, c.code, title, map)}${networksLink(c, title)}
${pastSection(past, c, title)}
${near.length ? `<h2>Dans les communes voisines</h2><ul class="near">${near.map((o) => `<li><a href="${o.href}">${esc(o.name)}</a><span>${people(o.people)}</span></li>`).join('')}</ul>` : ''}`;
}
/** « own » : [{ name, file, people, rent }]. Sans loyers connus, comme à Mayotte, leur colonne disparaît. */
export function unsoldDepartment(code, name, own) {
  const rents = own.some((c) => c.rent !== null),
    known = (v, f) => (v === null ? '<span class="none">inconnu</span>' : f(v));
  return `<h1>${esc(name)}</h1>
<p>${uncovered('ventes', code)} La page de chaque commune donne le reste : ${rents ? 'loyers, ' : ''}impôts, services, risques et vie sur place.</p>
<h2 id="communes">Toutes les communes</h2><div class="tools" data-tri="${rents ? 'loyer' : 'habitants'}"></div>${table(
    ['Commune', ...(rents ? ['Loyer'] : []), 'Habitants'],
    own.map((c) => [`<a href="${c.file}">${esc(c.name)}</a>`, ...(rents ? [known(c.rent, eurm2)] : []), known(c.people, n0)]),
    'list',
  )}${rents ? '<p class="note">Loyer mensuel d’un appartement, charges comprises, estimé par l’État d’après les annonces.</p>' : ''}`;
}
