// Page « Préparer un achat », outils de financement : leurs champs et leurs résultats. Les calculs sont dans js/outils.js.
import { banned, bridge, byYear, letting, notary, offer, rates, refinance, schedule, scheduleCsv, shares } from './outils.js';
import { FEES, loan } from './pret.js';
import { eur, h, n0, plural } from './ui.js';

const $ = (id) => document.getElementById(id);
const row = (a, b) => h('tr', {}, h('th', { scope: 'row' }, a), h('td', {}, b));
const facts = (...rows) => h('table', {}, h('tbody', {}, rows));
const grid = (heads, rows) =>
  h(
    'div',
    { class: 'scroll' },
    h(
      'table',
      {},
      h('thead', {}, h('tr', {}, heads.map((t) => h('th', { scope: 'col' }, t)))), // prettier-ignore
      h('tbody', {}, rows.map(([a, ...l]) => h('tr', {}, h('th', { scope: 'row' }, a), l.map((v) => h('td', {}, v))))), // prettier-ignore
    ),
  );
const note = (...t) => h('p', { class: 'note' }, ...t);
const verdict = (...t) => h('p', { class: 'verdict' }, h('span', {}, ...t));
const percent = (x) => `${String(Math.round(x * 100) / 100).replace('.', ',')}\u00a0%`;
const round = (v) => eur(Math.round(v / 100) * 100);

/** « kit » : { state, number, choice } de la page. */
export function workshop({ state, number, choice }) {
  const terms = () => ({ down: state.apport, years: state.duree, rate: state.taux, insurance: state.assurance, fees: FEES[state.bien] }),
    borrowed = () => loan({ price: state.prix, ...terms() }),
    same = () => ({ rate: state.taux, years: state.duree, insurance: state.assurance });
  function form() {
    $('prets-form').replaceChildren(
      number('dossier', 'Frais du premier prêt (€)', { step: 100 }),
      number('taux2', 'Taux du second (% par an)', { step: 0.05 }),
      choice('duree2', 'Durée du second', (v) => `${v} ans`),
      number('assurance2', 'Assurance du second (% par an)', { step: 0.01 }),
      number('dossier2', 'Frais du second (€)', { step: 100 }),
    );
    $('renego-form').replaceChildren(
      number('du', 'Capital restant dû (€)', { step: 1000 }),
      number('restant', 'Années restantes'),
      number('actuel', 'Taux actuel (%)', { step: 0.05 }),
      number('nouveau', 'Nouveau taux (%)', { step: 0.05 }),
      number('fraisr', 'Frais de dossier et de garantie (€)', { step: 100 }),
    );
    $('relais-form').replaceChildren(
      number('valeur', 'Valeur du logement à vendre (€)', { step: 1000 }),
      number('encore', 'Prêt restant dessus (€)', { step: 1000 }),
      number('avance', 'Part avancée par la banque (%)', { step: 5 }),
      number('tauxr', 'Taux du relais (%)', { step: 0.05 }),
      number('mois', 'Mois avant la vente'),
    );
    $('deux-form').replaceChildren(
      number('apport1', 'Votre part de l’apport (€)', { step: 1000 }),
      number('part1', 'Votre part des mensualités (%)', { step: 5 }),
    );
    $('notaire-form').replaceChildren(choice('droits', 'Taux du département', percent));
    $('bailleur-form').replaceChildren(
      number('loue', 'Loyer hors charges (€ par mois)', { step: 10 }),
      number('vide', 'Mois sans locataire, par an', { step: 0.5 }),
      number('gestion', 'Gestion par une agence (% des loyers)', { step: 0.5 }),
      number('autres', 'Assurance et entretien (€ par an)', { step: 50 }),
      number('cible', 'Rendement net voulu (%)', { step: 0.5 }),
    );
  }
  function showYears() {
    const { amount } = borrowed(),
      box = $('annees');
    if (!(amount > 0)) return box.replaceChildren(h('p', {}, 'Votre apport couvre tout : il n’y a pas de prêt.'));
    const rows = schedule({ amount, ...same() });
    box.replaceChildren(
      grid(
        ['Année', 'Intérêts', 'Capital', 'Assurance', 'Reste dû'],
        byYear(rows).map((y) => [String(y.year), eur(y.interest), eur(y.capital), eur(y.cover), eur(y.owed)]),
      ),
      h(
        'p',
        {},
        h(
          'button',
          {
            type: 'button',
            class: 'btn',
            onclick: () => {
              const url = URL.createObjectURL(new Blob([scheduleCsv(rows)], { type: 'text/csv;charset=utf-8' }));
              h('a', { href: url, download: 'echeancier.csv' }).click();
              setTimeout(() => URL.revokeObjectURL(url), 5000);
            },
          },
          'Télécharger mois par mois',
        ),
      ),
      h('h3', {}, 'Et si le taux changeait ?'),
      grid(
        ['Taux', 'Mensualité', 'Intérêts', 'Prêt possible'],
        rates({ amount, ...same() }).map((r) => [percent(r.rate), eur(r.monthly), round(r.interest), round(r.amount)]),
      ),
      note('« Prêt possible » : ce que vous pourriez emprunter sans payer plus chaque mois qu’aujourd’hui.'),
    );
  }
  function showOffers() {
    const { amount } = borrowed(),
      a = offer({ amount, ...same(), costs: state.dossier }),
      b = offer({ amount, rate: state.taux2, years: state.duree2, insurance: state.assurance2, costs: state.dossier2 }),
      gap = Math.abs(a.cost - b.cost);
    $('prets').replaceChildren(
      verdict(gap < 1 ? 'Les deux prêts coûtent autant.' : h('b', {}, `Le ${a.cost < b.cost ? 'premier' : 'second'} coûte ${eur(gap)} de moins`), gap < 1 ? '' : ' au total.'), // prettier-ignore
      grid(
        ['', 'Premier', 'Second'],
        [
          ['Mensualité', eur(a.monthly), eur(b.monthly)],
          ['Durée', `${state.duree} ans`, `${state.duree2} ans`],
          ['Intérêts, assurance et frais', eur(a.cost), eur(b.cost)],
        ],
      ),
      note(
        `Pour ${eur(amount)} empruntés. Le premier est celui du haut de la page. Un prêt plus long coûte presque toujours plus cher, mais laisse plus d’argent chaque mois.`,
      ),
    );
  }
  function showNew() {
    if (!state.du) return $('renego').replaceChildren(h('p', {}, 'Indiquez ce qu’il vous reste à rembourser : c’est sur votre tableau d’amortissement.')); // prettier-ignore
    const r = refinance({ owed: state.du, left: state.restant, rate: state.actuel, next: state.nouveau, costs: state.fraisr });
    $('renego').replaceChildren(
      r.gain > 0
        ? verdict('Vous gagneriez ', h('b', {}, eur(r.gain)), `, et les frais seraient remboursés après ${plural(r.back, 'mois', 'mois')}.`)
        : verdict(h('b', {}, 'Vous n’y gagneriez rien'), ' : les frais dépassent l’économie.'),
      facts(
        row('Mensualité actuelle', eur(r.before)),
        row('Nouvelle mensualité', eur(r.after)),
        row('Indemnité de remboursement anticipé, au plus', eur(r.penalty)),
        row('Autres frais', eur(state.fraisr)),
      ),
      note(
        'Mensualités hors assurance, à durée égale. Votre banque peut aussi baisser le taux sans rachat : il n’y a alors ni indemnité ni nouvelle garantie.',
      ),
    );
  }
  function showBridge() {
    if (!state.valeur) return $('relais').replaceChildren(h('p', {}, 'Indiquez la valeur du logement que vous vendez.'));
    const r = bridge({ need: borrowed().amount, value: state.valeur, debt: state.encore, share: state.avance, rate: state.tauxr, months: state.mois }), // prettier-ignore
      rest = loan({ price: r.rest, ...same(), fees: 0 });
    $('relais').replaceChildren(
      verdict('La banque pourrait avancer environ ', h('b', {}, round(r.advance)), ', à rendre le jour de la vente.'),
      facts(
        row(`Intérêts du relais pendant ${state.mois} mois`, eur(r.interest)),
        row('Prêt classique restant', eur(r.rest)),
        row('Mensualité de ce prêt', eur(rest.monthly)),
        row('Ce que la vente laisserait ensuite', eur(r.after)),
      ),
      note(
        'Le risque : vendre plus tard, ou moins cher que prévu. Refaites le calcul avec un prix plus bas et vingt-quatre mois d’attente.',
      ),
    );
  }
  function showShares() {
    const l = borrowed(),
      r = shares({ total: state.prix + l.costs, down: state.apport, first: state.apport1, part: state.part1 });
    $('deux').replaceChildren(
      r
        ? verdict(
            'Vous financez ',
            h('b', {}, `${n0(r.first * 100)}\u00a0%`),
            ` de l’achat, l’autre ${n0(100 - Math.round(r.first * 100))}\u00a0%.`,
          )
        : '',
      note(
        'Sans précision dans l’acte, le bien appartient à chacun pour moitié, même si l’un paie plus. Faites écrire ces parts par le notaire. Mariés sans contrat, d’autres règles s’appliquent : demandez-lui.',
      ),
    );
  }
  function showFees() {
    const r = notary({ price: state.prix, kind: state.bien, rate: state.droits }),
      old = state.bien === 'ancien';
    $('notaire').replaceChildren(
      verdict('Environ ', h('b', {}, round(r.total)), `, soit ${percent((r.total / state.prix) * 100)} du prix.`),
      facts(
        row(old ? 'Taxes du département et de la commune' : 'Taxe de publicité foncière', eur(r.taxes)),
        row('Rémunération du notaire, TVA comprise', eur(r.pay)),
        row('Contribution de sécurité immobilière', eur(r.land)),
        row('Formalités et avances, environ', eur(r.papers)),
      ),
      note(
        old
          ? 'Presque tous les départements appliquent 5 % ou 4,5 % : demandez le vôtre au notaire. Un premier achat échappe à la hausse à 5 %. '
          : 'Dans le neuf, la TVA est déjà dans le prix. ',
        'Barème de 2026. Les meubles laissés par le vendeur, chiffrés à part, ne sont pas taxés.',
      ),
    );
  }
  function showLetting() {
    const box = $('bailleur'),
      year = banned(state.dpe, state.lieu),
      warn = year
        ? h('p', {}, h('b', {}, year <= new Date().getFullYear() ? `Classé ${state.dpe}, il ne peut plus être mis en location` : `Classé ${state.dpe}, il ne pourra plus être mis en location à partir de ${year}`), ', sauf travaux.') // prettier-ignore
        : '';
    if (!state.loue) return box.replaceChildren(warn, h('p', {}, 'Indiquez le loyer attendu.'));
    const r = letting({
      price: state.prix,
      fees: FEES[state.bien],
      rent: state.loue,
      empty: state.vide,
      manage: state.gestion,
      charges: state.charges,
      tax: state.fonciere,
      other: state.autres,
      monthly: borrowed().monthly,
      target: state.cible,
    });
    box.replaceChildren(
      verdict('Rendement net\u00a0: ', h('b', {}, percent(r.net * 100)), `, avant impôt. Brut\u00a0: ${percent(r.gross * 100)}.`),
      facts(
        row(r.flow < 0 ? 'À ajouter de votre poche, par mois' : 'Il vous reste, par mois', eur(Math.abs(r.flow))),
        row(`Prix maximal pour ${percent(state.cible)} net`, round(r.max)),
      ),
      warn,
      note(
        `Charges de copropriété (${eur(state.charges)} par mois) et taxe foncière (${eur(state.fonciere)} par an) viennent du « Vrai coût par mois » : remplissez-les. Une partie des charges se récupère auprès du locataire. L’impôt dépend de votre situation. `,
        state.dpe ? '' : 'Indiquez aussi la classe énergie : la location des moins bien classés est interdite peu à peu.',
      ),
    );
  }
  const show = () => [showYears, showOffers, showNew, showBridge, showShares, showFees, showLetting].forEach((f) => f());
  return { form, show };
}
export const UNFOLD = {
  prets: ['dossier', 'duree2', 'taux2', 'assurance2', 'dossier2'],
  renego: ['du', 'restant', 'actuel', 'nouveau', 'fraisr'],
  relais: ['valeur', 'encore', 'avance', 'tauxr', 'mois'],
  deux: ['apport1', 'part1'],
  notaire: ['droits'],
  bailleur: ['loue', 'vide', 'gestion', 'autres', 'cible'],
};
/** Rubriques de la page, dans l'ordre : [id, titre, sous-titre, a un formulaire]. */
export const FOLDS = [
  ['annees', 'Le prêt année par année', 'Ce que vous remboursez, et l’effet d’un autre taux', false],
  ['prets', 'Comparer deux prêts', 'Taux, durée, assurance et frais', true],
  ['notaire', 'Les frais de notaire en détail', 'Taxes, rémunération et formalités', true],
  ['bailleur', 'Acheter pour louer', 'Rendement, reste à payer et prix à ne pas dépasser', true],
  ['deux', 'Acheter à deux', 'Quelle part écrire dans l’acte', true],
  ['relais', 'Acheter avant d’avoir vendu', 'Le prêt relais', true],
  ['renego', 'Renégocier un prêt en cours', 'Savoir si cela vaut les frais', true],
];
