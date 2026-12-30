// « Ce bien est-il au bon prix ? » : place du prix demandé parmi les ventes voisines, puis quoi vérifier avant de s'engager.
import { below, ENERGY } from './estimer.js';
import { eur, h, n0 } from './ui.js';
import { roundPrice } from './rapport.js';

/** Compare un prix demandé, travaux compris, à une estimation. */
export function judge(o, { asked, works }) {
  const total = (+asked || 0) + (+works || 0);
  if (!(+asked > 0)) return null;
  const gap = total / o.mid - 1,
    usual = o.error / 100;
  const level =
    total < o.low
      ? 'très bas'
      : total > o.high
        ? 'très élevé'
        : gap < -usual
          ? 'plutôt bas'
          : gap > usual
            ? 'plutôt élevé'
            : 'dans les prix voisins';
  return { total, gap, level, share: below(o, total) };
}
const MEANING = {
  'très bas': 'Il est sous la fourchette. Un prix aussi bas a souvent une raison : travaux, nuisance, occupation, litige. Demandez-la.',
  'plutôt bas': 'Il est dans la fourchette, vers le bas. Cherchez ce qui l’explique avant d’y voir une bonne affaire.',
  'dans les prix voisins': 'L’écart est plus petit que la précision du calcul : rien ne dit que ce prix est trop haut ou trop bas.',
  'plutôt élevé':
    'Il est dans la fourchette, vers le haut. Un bon état, un bel extérieur ou une vue peuvent le justifier ; sinon, il se discute.',
  'très élevé': 'Il dépasse la fourchette. Demandez au vendeur sur quelles ventes il s’appuie, et comparez avec la liste ci-dessous.',
};
export function verdict(o) {
  const v = judge(o, o.subject);
  if (!v) return null;
  const works = +o.subject.works > 0,
    gap = Math.round(Math.abs(v.gap) * 100),
    ten = Math.round(v.share * 10);
  return h(
    'section',
    { class: 'verdict' },
    h('h3', {}, `Prix demandé : ${v.level}`),
    h(
      'p',
      {},
      h('b', {}, eur(v.total)),
      works ? ` avec ${eur(+o.subject.works)} de travaux` : '',
      gap ? `, soit ${gap}\u00a0% ${v.gap > 0 ? 'au-dessus' : 'en dessous'} de l’estimation` : ', comme l’estimation',
      '. ',
      ten <= 0
        ? 'Presque toutes les ventes semblables se sont faites plus cher.'
        : ten >= 10
          ? 'Presque aucune vente semblable ne s’est faite plus cher.'
          : `C’est plus que ${n0(ten)} ventes semblables sur 10, ramenées à ce bien.`,
    ),
    h('p', {}, MEANING[v.level]),
    h(
      'p',
      { class: 'note' },
      'Comparez le prix sans les frais de notaire, ni les honoraires d’agence s’ils sont à la charge de l’acheteur : les prix publiés ne les comptent pas.',
    ),
  );
}

/** Prix de la même maison dans une autre classe énergie, et son écart avec la classe D, en %. */
export function byClass({ mid, subject }, letter) {
  const middle = mid / Math.exp(ENERGY[subject.energy] ?? 0),
    price = middle * Math.exp(ENERGY[letter]);
  return { price, part: Math.round((Math.exp(ENERGY[letter]) - 1) * 100) };
}
/** Une passoire se dit tout de suite ; le reste attend dans sa rubrique. */
export function leaky(o) {
  const { kind, energy } = o.subject;
  if (kind !== 'maison' || !['F', 'G'].includes(energy)) return null;
  const { price, part } = byClass(o, energy),
    gap = roundPrice(byClass(o, 'D').price) - roundPrice(price); // les mêmes prix que dans le tableau
  return h(
    'p',
    {},
    h('b', {}, `Classée ${energy}, cette maison vaut environ ${-part}\u00a0% de moins`),
    ` que la même en classe D, soit environ ${eur(gap)}. L’estimation en tient compte. Comparez cette somme au prix des travaux avant de négocier.`,
  );
}
export function classTable(o) {
  if (o.subject.kind !== 'maison')
    return [
      h(
        'p',
        {},
        'Pour les appartements, les ventes ne montrent pas d’écart assez régulier entre les classes pour le chiffrer. Un logement classé F ou G reste plus cher à chauffer, et sa location est limitée.',
      ),
    ];
  return [
    h(
      'table',
      {},
      h('thead', {}, h('tr', {}, h('th', {}, 'Classe'), h('th', {}, 'Prix estimé'), h('th', {}, 'Écart'))),
      h(
        'tbody',
        {},
        Object.keys(ENERGY).map((k) => {
          const { price, part } = byClass(o, k),
            here = k === o.subject.energy;
          return h(
            'tr',
            {},
            h('td', {}, here ? h('b', {}, `${k}, cette maison`) : k),
            h('td', {}, eur(roundPrice(price))),
            h('td', {}, part ? `${part > 0 ? '+' : '−'}${Math.abs(part)}\u00a0%` : ''),
          );
        }),
      ),
    ),
    h(
      'p',
      { class: 'note' },
      `Écarts moyens mesurés sur les ventes de maisons en France, par rapport à la classe D.${o.subject.energy ? '' : ' Classe inconnue : le prix estimé est supposé proche de la classe D.'}`,
    ),
  ];
}

const official = (id, text) => ({ text, href: `https://www.service-public.gouv.fr/particuliers/vosdroits/${id}` });
/** Points à demander, selon le bien : liste de [titre, questions]. */
export function questions({ kind, energy, works }) {
  const house = kind === 'maison',
    poor = 'EFG'.includes(energy || '-');
  return [
    [
      'Au vendeur',
      [
        'Depuis quand le bien est-il en vente, et le prix a-t-il déjà baissé ?',
        'Pourquoi vend-il, et le bien est-il occupé ou loué ?',
        'Quels travaux ont été faits, avec quelles factures et quelles garanties ?',
        'Combien coûtent le chauffage et la taxe foncière sur un an ?',
      ],
    ],
    house
      ? [
          'Pour une maison',
          [
            'Est-elle reliée au tout-à-l’égout ? Sinon, demandez le contrôle de l’assainissement, de moins de trois ans.',
            'Quel âge ont la toiture, la charpente et le chauffage ?',
            'Y a-t-il des fissures ? Sur la carte, « Affichage » puis « Sols argileux » montre les terrains à risque.',
            'Extensions, véranda, piscine : ont-elles été déclarées en mairie ?',
            'Le terrain est-il borné, et un voisin a-t-il un droit de passage ?',
          ],
        ]
      : [
          'Pour un appartement',
          [
            'Demandez les comptes rendus des trois dernières assemblées générales : travaux votés, impayés, litiges.',
            'Quelles sont les charges sur un an, et qu’est-ce qu’elles comprennent ?',
            'Des travaux sont-ils prévus sur la façade, le toit ou l’ascenseur, et qui les paiera ?',
            'La surface indiquée est-elle bien la surface « Carrez » ? Cave et parking sont-ils compris dans le prix ?',
          ],
        ],
    [
      'Les papiers',
      [
        official(
          'F10798',
          'Le dossier de diagnostics est obligatoire, au plus tard à la signature de la promesse de vente : liste officielle',
        ),
        ...(house && poor
          ? [
              official(
                'F37110',
                `Pour une maison classée ${energy}, le vendeur doit aussi un audit énergétique, avec le coût des travaux : fiche officielle`,
              ),
            ]
          : []),
        ...(!energy || poor
          ? [
              official(
                'F16096',
                'Vous comptez louer ? La location des logements les moins bien classés est limitée, et la règle évolue : fiche officielle',
              ),
            ]
          : []),
        ...(+works > 0 ? ['Faites chiffrer les travaux par au moins deux artisans avant de signer.'] : []),
        'Si vous empruntez, vérifiez que la promesse prévoit de l’annuler en cas de refus du prêt.',
      ],
    ],
  ];
}
export const checklist = (b) =>
  questions(b).flatMap(([title, list]) => [
    h('h4', {}, title),
    h(
      'ul',
      {},
      list.map((q) => h('li', {}, q.href ? h('a', { href: q.href, target: '_blank', rel: 'noopener noreferrer' }, q.text) : q)),
    ),
  ]);
/** Lien vers la simulation de prêt, travaux compris quand un prix est demandé. */
export const budget = (o) => roundPrice(judge(o, o.subject)?.total ?? o.mid);
