// Page d'une commune : les indicateurs publics, comparés à la France.
import { grouped } from '../js/indicators.js';
import { esc, table } from './html.mjs';

/** « title » : « à Bordeaux », déjà en HTML. Rien sans indicateurs. */
export const livingSection = ({ rows, abc }, title) =>
  rows.length
    ? `<h2>Vivre ${title}</h2>${abc ? `<p>Marché du logement en zone ${esc(abc)}.</p>` : ''}${grouped(rows)
        .map(
          ([g, list]) =>
            `<h3>${esc(g)}</h3>${table(
              ['Indicateur', 'Ici', 'France'],
              list.map((r) => [`${esc(r.label)}${r.year ? ` <small>${r.year}</small>` : ''}`, esc(r.value), esc(r.france)]),
            )}`,
        )
        .join('')}<p class="note">La colonne France donne la commune où vit le Français médian.</p>`
    : '';
