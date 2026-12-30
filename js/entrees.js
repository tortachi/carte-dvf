// Les entrées de l'accueil, rangées par intention : un lieu précis, chercher où vivre, ou la curiosité.
import { $, h } from './ui.js';

const town = () => $('q').focus(); // la recherche accepte un nom de commune
const entry = (name, what, go) =>
  h(
    typeof go === 'string' ? 'a' : 'button',
    typeof go === 'string' ? { href: go } : { type: 'button', onclick: go },
    h('b', {}, name),
    h('span', {}, what),
  );

let opened = null; // repliées au départ, pour voir les trois d'un coup ; gardé quand le panneau se redessine
const intent = (key, title, gist, ...list) =>
  h(
    'details',
    {
      name: 'intention',
      open: opened === key,
      ontoggle: (e) => {
        if (e.target.open) opened = key;
        else if (opened === key && e.target.isConnected) opened = null;
      },
    },
    h('summary', {}, title, h('small', {}, gist)),
    h('div', { class: 'entries' }, list),
  );
/** Dans le panneau : chaque entrée dit ce qu'elle ouvre. `around` et `estimate` agissent sur la carte. */
export const entries = ({ around, estimate }) =>
  h(
    'div',
    { class: 'folds intents' },
    intent(
      'lieu',
      'J’ai un lieu en tête',
      'prix, estimation, achat',
      entry('Chercher une ville ou une adresse', 'Son prix au m², ses ventes, la vie sur place', town),
      entry('Voir autour de moi', 'Les ventes près de l’endroit où vous êtes', around),
      entry('Estimer un bien', 'D’après les ventes voisines', estimate),
      entry('Préparer un achat', 'Prêt, coût par mois, louer ou acheter', 'acheter/'),
    ),
    intent(
      'ou',
      'Je cherche où vivre',
      'budget, critères, trajet',
      entry('Trouver ma commune', 'Budget, mer, école, médecins : vos critères', 'trouver/'),
      entry('Vivre près du travail', 'Les communes à 30 minutes, avec leurs prix', 'travail/'),
      entry('Prix par commune', 'Toutes les communes, département par département', 'prix/'),
    ),
    intent(
      'curieux',
      'Je veux explorer',
      'classements, jeu, cartes',
      entry('Explorer la France', 'Une ville au hasard, un budget, des classements', 'explorer/'),
      entry('Jouer', 'Devinez le prix de cinq communes', 'deviner/'),
      entry('Remonter le temps', 'Votre rue en 1950', 'autrefois/'),
      entry('Où tape le soleil ?', 'Ombres et heures de soleil', 'soleil/'),
      entry('Carte des réseaux', 'Trains, électricité, gaz, éoliennes', 'reseaux/'),
      entry('Comparer des données', 'Prix, revenus, loyers : ce qui va ensemble', 'comparer/'),
    ),
  );
/** Sur téléphone, panneau replié : une par intention, en une ligne. */
export const shortEntries = () =>
  h(
    'div',
    { class: 'links' },
    h('button', { type: 'button', class: 'link', onclick: town }, 'Ma ville'),
    h('a', { href: 'trouver/' }, 'Où vivre'),
    h('a', { href: 'explorer/' }, 'Explorer'),
  );
