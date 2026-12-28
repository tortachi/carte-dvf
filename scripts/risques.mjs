// Risques et catastrophes naturelles d'une commune, pour sa page (données de scripts/build-risques.mjs).
import { plural } from '../js/ui.js';
import { townRisks, wholeCity } from '../js/catnat.js';
import { dangers, disasterName } from '../js/dangers.js';
import { esc, table } from './html.mjs';

/** Rien si le fichier du département manque, ou si la commune n'y est pas. */
export function risksSection(file, code, title, map) {
  const r = file && townRisks(file, code);
  if (!r) return '';
  const total = r.disasters.reduce((s, x) => s + x[1], 0),
    list = dangers(r.risks),
    read = new Date(`${r.date}T12:00Z`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return `<h2>Risques ${title}</h2>${
    list.length
      ? `<ul class="tags">${list.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`
      : '<p>La base nationale ne dit rien des risques de cette commune. Cela ne veut pas dire qu’il n’y en a pas.</p>'
  }<p>${
    total
      ? `<b>${plural(total, 'catastrophe naturelle reconnue', 'catastrophes naturelles reconnues')}</b> par l’État depuis 1982.</p>${table(
          ['Catastrophe', 'Nombre', 'La dernière'],
          r.disasters.map(([t, n, year]) => [esc(disasterName(t)), n, +year ? year : 'date inconnue']),
        )}`
      : 'Aucune catastrophe naturelle n’y est enregistrée depuis 1982.</p>'
  }<p class="note">${wholeCity(code) === code ? '' : 'Chiffres de la ville entière. '}${r.now ? `Depuis une fusion, les risques sont suivis pour toute la commune nouvelle « ${esc(r.now)} ». Les catastrophes naturelles sont celles de l’ancienne commune : les plus récentes peuvent manquer. ` : ''}Un risque recensé ici ne touche pas toutes les adresses : sur la <a href="${map}">carte</a>, la fiche d’une parcelle dit ce qui est connu à l’adresse. Source : Géorisques, base GASPAR, lue en ${read}.</p>`;
}
