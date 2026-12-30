// Les entrées de l'accueil, pour qui vient en curieux : sa ville, celle qu'il cherche, la France, le jeu.
import { $, h } from './ui.js';

const town = () => $('q').focus(); // la recherche accepte un nom de commune
/** Dans le panneau : chaque entrée dit ce qu'elle ouvre. */
export const entries = () =>
  h(
    'div',
    { class: 'entries' },
    h('button', { type: 'button', onclick: town }, h('b', {}, 'Ma ville'), h('span', {}, 'Son prix au m², ses ventes, la vie sur place')),
    h('a', { href: 'trouver/' }, h('b', {}, 'Trouver ma commune'), h('span', {}, 'Budget, mer, école, médecins : vos critères')),
    h('a', { href: 'explorer/' }, h('b', {}, 'Explorer la France'), h('span', {}, 'Une ville au hasard, un budget, des classements')),
    h('a', { href: 'deviner/' }, h('b', {}, 'Jouer'), h('span', {}, 'Devinez le prix de cinq communes')),
  );
/** Sur téléphone, panneau replié : les mêmes, en une ligne. */
export const shortEntries = () =>
  h(
    'div',
    { class: 'links' },
    h('button', { type: 'button', class: 'link', onclick: town }, 'Ma ville'),
    h('a', { href: 'explorer/' }, 'Explorer la France'),
    h('a', { href: 'deviner/' }, 'Jouer'),
  );
