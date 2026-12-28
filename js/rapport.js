// Rapport d'estimation : une à deux pages à imprimer ou à enregistrer en PDF, préparées sur l'appareil.
import { KIND_LABEL } from './core.js';
import { checklist, verdict } from './visite.js';
import { day, eur, eurm2, h, m2, n0, plural } from './ui.js';

export const roundPrice = (x) => {
  const step = x > 200000 ? 5000 : 1000;
  return Math.round(x / step) * step;
};
export const radius = (r) => (r < 1000 ? `${r} m` : `${r / 1000} km`);
export const LIMITS =
  'Lors de nos tests sur des ventes de 2025, environ huit prix réels sur dix tombaient dans la fourchette. L’état du bien, l’étage et la vue ne figurent pas dans les données : cette indication ne remplace pas l’avis d’un professionnel.';
export const rangeBar = (o) => [
  h('div', { class: 'range' }, h('i', { style: `left:${o.high > o.low ? ((o.mid - o.low) / (o.high - o.low)) * 100 : 50}%` })),
  h('div', { class: 'ends' }, h('span', {}, eur(roundPrice(o.low))), h('span', {}, eur(roundPrice(o.high)))),
];
/** Sur quoi l'estimation repose, et de combien elle se trompe d'habitude. */
export const basis = (o) =>
  h(
    'p',
    {},
    `${eurm2(o.ppm2)} d’après ${plural(o.comps.length, 'vente comparable', 'ventes comparables')} à moins de ${radius(o.radius)}. `,
    h('b', {}, `Fiabilité ${o.confidence}`),
    ` : dans ce cas, l’écart habituel avec le prix réel est d’environ ${o.error} %.`,
  );

function report(o) {
  const b = o.subject,
    [lon, lat] = b.point;
  const facts = [
    KIND_LABEL[b.kind],
    m2(+b.area),
    +b.rooms && plural(+b.rooms, 'pièce'),
    b.kind === 'maison' && +b.land && `terrain de ${m2(+b.land)}`,
    b.kind === 'maison' && b.energy && `classe énergie ${b.energy}`,
  ]
    .filter(Boolean)
    .join(', ');
  return [
    h('p', { class: 'brand' }, h('b', {}, 'Au m²'), h('span', {}, `Estimation du ${day(new Date().toLocaleDateString('sv-SE'))}`)),
    h('h1', {}, b.label === 'Parcelle choisie' ? `Bien situé à ${lat.toFixed(5)}, ${lon.toFixed(5)}` : b.label),
    h('p', {}, `${facts}.`),
    h('p', { class: 'hero' }, n0(roundPrice(o.mid)), h('small', {}, ' €')),
    ...rangeBar(o),
    basis(o),
    verdict(o),
    h('h2', {}, o.comps.length > 12 ? 'Les 12 ventes les plus comparables' : 'Les ventes comparables'),
    h(
      'table',
      {},
      h(
        'thead',
        {},
        h(
          'tr',
          {},
          ['Adresse', 'Date', 'Distance', 'Surface', 'Pièces', 'Prix', '€/m²'].map((x) => h('th', { scope: 'col' }, x)),
        ),
      ),
      h(
        'tbody',
        {},
        o.comps.slice(0, 12).map(({ sale: s, d }) =>
          h(
            'tr',
            {},
            [
              [s.addr, s.city].filter(Boolean).join(', '),
              day(s.date),
              `${n0(d)} m`,
              m2(s.area),
              s.rooms || '',
              eur(s.price),
              n0(s.ppm2),
            ].map((x) => h('td', {}, String(x))),
          ),
        ),
      ),
    ),
    +b.asked > 0 && h('section', { class: 'ask' }, h('h2', {}, 'À demander avant de signer'), ...checklist(b)),
    h('h2', {}, 'Comment lire cette estimation'),
    h('p', {}, LIMITS),
    h(
      'p',
      {},
      'Chaque vente de même type est ramenée à la surface, au terrain et à la date de ce bien. Le prix retenu est le prix central, où comptent davantage les ventes les plus proches et les plus ressemblantes.',
    ),
    h(
      'p',
      { class: 'note' },
      'Source : Demandes de valeurs foncières (DGFiP, Etalab). Ces données ne doivent pas servir à identifier des personnes. Calcul : tortachi.github.io/carte-dvf, site indépendant.',
    ),
  ];
}
/** Ouvre la fenêtre d'impression ; le rapport reste prêt tant que la personne n'a pas repris la main sur la page. */
export function printReport(o) {
  const box = document.getElementById('report'),
    title = document.title;
  box.replaceChildren(...report(o).filter(Boolean));
  document.body.classList.add('report');
  document.title = `Estimation ${o.subject.label}`.replace(/[\\/:*?"<>|]/g, ' '); // nom proposé pour le PDF
  const done = () => {
    document.body.classList.remove('report');
    document.title = title;
    box.replaceChildren();
    for (const e of ['pointerdown', 'keydown']) removeEventListener(e, done, true);
  };
  print();
  for (const e of ['pointerdown', 'keydown']) addEventListener(e, done, true);
}
