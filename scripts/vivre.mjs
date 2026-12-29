// Page d'une commune : les indicateurs publics, comparés à la France.
import { grouped } from '../js/indicators.js';
import { plural } from '../js/ui.js';
import { esc, table } from './html.mjs';

/** Chiffre montré sur chaque rubrique repliée : le premier connu, sous un nom assez court pour un téléphone. */
const DIGEST = {
  'Loyer des appartements': (v) => `Loyer ${v}`,
  'Loyer des maisons': (v) => `Loyer ${v}`,
  Habitants: (v) => `${v} habitant${/^[01]$/.test(v) ? '' : 's'}`,
  'Taux de taxe foncière': (v) => `Taxe foncière ${v}`,
  'Accès à la fibre': (v) => `Fibre ${v}`,
  'Passoires énergétiques': (v) => `Passoires énergétiques ${v}`,
  'Habitants en zone inondable': (v) => `En zone inondable ${v}`,
  'Sols argileux': (v) => `Sols argileux ${v}`,
  'Cambriolages pour 1 000 logements': (v) => `${v} cambriolages pour 1 000 logements`,
};
export function digest(list) {
  for (const [label, text] of Object.entries(DIGEST)) {
    const row = list.find((r) => r.label === label);
    if (row) return text(row.value.replace(/ /g, '\u00a0')); // un nombre et son unité ne se séparent pas
  }
  return plural(list.length, 'chiffre');
}
/** « title » : « à Bordeaux », déjà en HTML. Rien sans indicateurs. */
export const livingSection = ({ rows, abc }, title) =>
  rows.length
    ? `<h2>Vivre ${title}</h2>${abc ? `<p>${esc(abc)}</p>` : ''}<div class="folds">${grouped(rows)
        .map(
          ([g, list]) =>
            `<details><summary>${esc(g)}<small>${esc(digest(list))}</small></summary>${table(
              ['Indicateur', 'Ici', 'France'],
              list.map((r) => [`${esc(r.label)}${r.year ? ` <small>${r.year}</small>` : ''}`, esc(r.value), esc(r.france)]),
            )}</details>`,
        )
        .join(
          '',
        )}</div><p class="note">Touchez le nom d’un chiffre pour savoir ce qu’il veut dire. La colonne France donne la commune où vit le Français médian.</p>`
    : '';
