// Page d'une commune : sa population depuis 1876, sa photo d'autrefois, et la colonne « depuis 1968 » des indicateurs.
import { curve, drawable, every, NOTE, points, tale } from '../js/passe.js';
import { esc } from './html.mjs';

/** Un arbre [balise, attributs, enfants] écrit en HTML. */
export const markup = (node) =>
  typeof node === 'string'
    ? esc(node)
    : `<${node[0]}${Object.entries(node[1])
        .map(([k, v]) => ` ${k}="${esc(v)}"`)
        .join('')}>${node[2].map(markup).join('')}</${node[0]}>`;
/** « title » : « à Bordeaux », déjà en HTML. « past » : le fichier de population du département, ou null. */
export function pastSection(past, c, title) {
  const list = points(past, c.code),
    photo =
      c.lon === null || c.lon === undefined
        ? ''
        : `<p><a href="../../autrefois/#c=${c.lat.toFixed(4)},${c.lon.toFixed(4)},14">Voir le même endroit en 1950, vu du ciel</a></p>`;
  if (!drawable(list)) return photo && `<h2>Autrefois ${title}</h2>${photo}`;
  return `<h2>Autrefois ${title}</h2><p>${esc(tale(list).join(' '))}</p>${markup(curve(list))}<details><summary>Tous les recensements</summary><p>${every(list)}.</p></details><p class="note">${NOTE}</p>${photo}`;
}
/** Variation de la population depuis 1968, en %, par commune. Rien sous 50 habitants alors : le pourcentage n'y dit rien. */
export function since68(files) {
  const out = {};
  for (const { years, com } of files) {
    const from = years.indexOf(1968);
    if (from < 0) continue;
    for (const [code, l] of Object.entries(com))
      if (l[from] >= 50 && l.at(-1) !== null) out[code] = +(((l.at(-1) - l[from]) / l[from]) * 100).toFixed(1);
  }
  return out;
}
/** Ajoute une colonne aux indicateurs lus sur disque, avant tout calcul. */
export function withColumn(raw, key, year, values) {
  if (!raw || raw.fields.includes(key) || !Object.keys(values).length) return raw;
  raw.fields.push(key);
  raw.years[key] = year;
  for (const [c, row] of Object.entries(raw.com)) row.push(values[c] ?? null);
  return raw;
}
