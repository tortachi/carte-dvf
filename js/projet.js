// Page « Préparer un achat » : ce logement mois par mois, louer ou acheter, prêt à taux zéro.
import { energyCosts, incomeLimit, monthly, rentOrBuy, resale, YEARS, zeroRate } from './cout.js';
import { failed, indicators, json, list, nice, picker } from './communes.js';
import { FEES, loan } from './pret.js';
import { capped } from './plafond.js';
import { eur, h, n0, plural } from './ui.js';

const $ = (id) => document.getElementById(id);
/** Ce que la page garde dans son adresse pour ce logement. Zéro : non renseigné. */
export const HOME = {
  lieu: '',
  logis: 'appartement',
  taille: 60,
  dpe: '',
  charges: 0,
  fonciere: 0,
  loyer: 0,
  hausse: 1,
  epargne: 2,
  entretien: 0.5,
  usage: 'principale',
  prixan: 0,
  agence: 5,
};
export const HOME_CHOICES = {
  logis: ['appartement', 'maison'],
  dpe: ['', 'A', 'B', 'C', 'D', 'E', 'F', 'G'],
  usage: ['principale', 'autre'],
};
export const HOME_LIMITS = {
  taille: [9, 1000],
  charges: [0, 5000],
  fonciere: [0, 50000],
  loyer: [0, 50000],
  hausse: [-5, 10],
  epargne: [0, 10],
  entretien: [0, 5],
  prixan: [-5, 10],
  agence: [0, 10],
};
const PRICES = [
  [-1, 'Si les prix baissent de 1 % par an'],
  [0, 'Si les prix ne bougent pas'],
  [2, 'Si les prix montent de 2 % par an'],
];
/** Composition et revenus du foyer : jamais gardés, jamais dans l'adresse. */
const home = { people: 1, income: '', first: true, works: false };

/* ---------- Dépense d'énergie : diagnostics de la commune ---------- */
const bills = new Map();
function energyOf(code, kind) {
  const key = `${code} ${kind}`;
  if (!bills.has(key)) {
    const q = new URLSearchParams({
      field: 'etiquette_dpe',
      metric: 'avg',
      metric_field: 'cout_total_5_usages',
      extra_metrics: ['surface_habitable_logement', 'avg'].join(':'),
      size: 0,
      // Bornes larges : elles n'écartent que les fautes de saisie.
      qs: `code_insee_ban:${code} AND type_batiment:${kind} AND surface_habitable_logement:[15 TO 400] AND cout_total_5_usages:[50 TO 20000]`,
    });
    bills.set(
      key,
      json(`https://data.ademe.fr/data-fair/api/v1/datasets/dpe03existant/values_agg?${q}`)
        .then(energyCosts)
        .catch(() => {
          bills.delete(key);
          return null;
        }),
    );
  }
  return bills.get(key);
}

/** « kit » : { state, number, choice, changed } de la page. */
export function project({ state, number, choice, changed }) {
  const terms = () => ({ down: state.apport, years: state.duree, rate: state.taux, insurance: state.assurance, fees: FEES[state.bien] });
  function form() {
    $('logis-form').replaceChildren(
      ...picker('f-lieu', 'Commune du logement', '', (c, input) => {
        state.lieu = c[1];
        input.value = nice(c);
        changed();
      }),
      choice('logis', 'Type', (v) => ({ appartement: 'Appartement', maison: 'Maison' })[v]),
      number('taille', 'Surface (m²)'),
      choice('dpe', 'Classe énergie', (v) => v || 'Inconnue'),
      number('charges', 'Charges de copropriété (€ par mois)', { step: 10 }),
      number('fonciere', 'Taxe foncière (€ par an)', { step: 50 }),
    );
    $('louer-form').replaceChildren(number('loyer', 'Loyer d’un logement semblable (€ par mois)', { step: 10 }));
    $('reglages').replaceChildren(
      h('summary', {}, 'Changer les hypothèses'),
      h(
        'div',
        { class: 'form' },
        number('hausse', 'Hausse des loyers et des dépenses (% par an)', { step: 0.1 }),
        number('epargne', 'Ce que rapporterait votre épargne (% par an)', { step: 0.1 }),
        number('entretien', 'Entretien (% du prix, par an)', { step: 0.1 }),
      ),
    );
    $('revendre-form').replaceChildren(
      choice('usage', 'Ce logement sera', (v) => (v === 'autre' ? 'Loué ou autre' : 'Habité par vous')),
      number('prixan', 'Hausse des prix (% par an)', { step: 0.5, value: String(state.prixan) }),
      number('agence', 'Frais de vente (% du prix)', { step: 0.5 }),
    );
    aidForm();
  }
  function aidForm() {
    const pick = (label, key, options) =>
      h(
        'label',
        {},
        label,
        h(
          'select',
          {
            onchange: (e) => {
              home[key] = JSON.parse(e.target.value);
              show();
            },
          },
          options.map(([v, t]) => h('option', { value: JSON.stringify(v), selected: v === home[key] }, t)),
        ),
      );
    $('aide-form').replaceChildren(
      pick(
        'Personnes dans le foyer',
        'people',
        [1, 2, 3, 4, 5, 6, 7, 8].map((n) => [n, n === 8 ? '8 ou plus' : String(n)]),
      ),
      h(
        'label',
        {},
        'Revenu fiscal de référence (€)',
        h('input', {
          type: 'number',
          id: 'f-rfr',
          min: 0,
          inputmode: 'numeric',
          value: home.income,
          oninput: (e) => {
            home.income = e.target.value;
            show();
          },
        }),
      ),
      pick('Propriétaire de votre logement ces deux dernières années ?', 'first', [
        [true, 'Non'],
        [false, 'Oui'],
      ]),
      pick('Travaux d’au moins un quart du coût total ?', 'works', [
        [false, 'Non'],
        [true, 'Oui'],
      ]),
    );
  }

  /** La commune se donne dans « Le vrai coût par mois » : le lien y mène. */
  const askTown = () =>
    h(
      'button',
      {
        type: 'button',
        class: 'link',
        onclick: () => {
          $('o-mois').open = true;
          $('f-lieu').focus();
        },
      },
      'Indiquez la commune du logement',
    );

  /* ---------- Résultats ---------- */
  function showMonth(place, bill) {
    const r = loan({ price: state.prix, ...terms() }),
      found = bill && (bill[state.dpe] ?? null),
      energy = found ? (found.perM2 * state.taille) / 12 : null,
      row = (a, b) => h('tr', {}, h('th', { scope: 'row' }, a), h('td', {}, b)),
      blank = (t) => h('span', { class: 'none' }, t);
    $('mois').replaceChildren(
      h(
        'p',
        { class: 'hero' },
        n0(monthly({ credit: r.monthly, energy, charges: state.charges, tax: state.fonciere })),
        h('small', {}, ' € par mois'),
      ),
      h(
        'table',
        {},
        h(
          'tbody',
          {},
          row('Prêt et assurance', eur(r.monthly)),
          row('Chauffage, eau chaude, électricité', energy === null ? blank('à préciser') : `environ ${eur(Math.round(energy / 5) * 5)}`),
          row('Charges de copropriété', state.charges ? eur(state.charges) : blank('à préciser')),
          row('Taxe foncière', state.fonciere ? eur(state.fonciere / 12) : blank('à préciser')),
        ),
      ),
      h(
        'p',
        { class: 'note' },
        found
          ? `Énergie : moyenne de ${plural(found.n, 'diagnostic')} ${state.logis === 'maison' ? 'de maisons' : 'd’appartements'} ${state.dpe ? `en classe ${state.dpe} ` : ''}à ${nice(place)}, ramenée à votre surface. Votre facture dépendra de vos habitudes et du prix de l’énergie. `
          : place && bill
            ? `Énergie : trop peu de diagnostics ${state.dpe ? `en classe ${state.dpe} ` : ''}à ${nice(place)} pour l’estimer. `
            : place
              ? 'Énergie : les diagnostics ne répondent pas pour l’instant. '
              : 'Énergie : indiquez la commune pour l’estimer. ',
        'Demandez au vendeur sa taxe foncière et, en copropriété, le montant des charges. Gardez aussi de quoi entretenir le logement.',
      ),
    );
  }
  function showRent(place, ind) {
    const perM2 = place && ind?.value(state.logis === 'maison' ? 'loyM' : 'loyA', place[1]),
      rent = state.loyer || (perM2 ? Math.round((perM2 * state.taille) / 10) * 10 : 0),
      box = $('louer');
    $('f-loyer').placeholder = rent ? `environ ${rent}` : '';
    if (!rent) return box.replaceChildren(h('p', {}, askTown(), ', ou un loyer.'));
    const at = PRICES.map(([growth]) =>
      rentOrBuy({
        ...terms(),
        price: state.prix,
        rent,
        charges: state.charges,
        tax: state.fonciere,
        growth,
        rise: state.hausse,
        savings: state.epargne,
        upkeep: state.entretien,
      }),
    );
    const cap = place && capped(place[1]);
    box.replaceChildren(
      h(
        'p',
        { class: 'verdict' },
        at[1]
          ? h(
              'span',
              {},
              'Acheter devient plus avantageux que louer ',
              h('b', {}, at[1] === 1 ? 'dès la première année' : `après environ ${at[1]} ans`),
              ', si les prix ne bougent pas.',
            )
          : h('span', {}, h('b', {}, `Louer reste plus avantageux, même après ${YEARS} ans`), ', si les prix ne bougent pas.'),
      ),
      h(
        'table',
        {},
        h(
          'tbody',
          {},
          PRICES.map(([, label], i) =>
            h('tr', {}, h('th', { scope: 'row' }, label), h('td', {}, at[i] ? plural(at[i], 'an') : `plus de ${YEARS} ans`)),
          ),
        ),
      ),
      h(
        'p',
        { class: 'note' },
        state.loyer
          ? `Avec un loyer de ${eur(rent)} par mois, charges comprises. `
          : `Avec un loyer de ${eur(rent)} par mois : c’est le loyer moyen des annonces à ${nice(place)}, estimé par l’État, charges comprises, pour ${n0(state.taille)} m². `,
        'Le locataire place son apport, et chaque mois ce qu’il dépense en moins. On compare cette épargne à ce que vaut le logement, une fois le prêt déduit. Personne ne connaît les prix de demain : regardez les trois cas. Les frais de revente ne sont pas comptés.',
      ),
      cap ? h('p', {}, `${cap.text} `, h('a', { href: cap.url }, 'Voir les montants')) : '',
    );
  }
  function showSale() {
    const main = state.usage === 'principale',
      after = [5, 10, 15],
      all = after.map((y) => resale({ ...terms(), price: state.prix, growth: state.prixan, after: y, agency: state.agence, main })),
      round = (v) => eur(Math.round(v / 100) * 100),
      row = (label, f, strong) =>
        h('tr', {}, h('th', { scope: 'row' }, label), ...all.map((r) => h('td', {}, strong ? h('b', {}, f(r)) : f(r)))),
      ten = all[1];
    $('revendre').replaceChildren(
      h(
        'p',
        { class: 'verdict' },
        ten.left < 0
          ? h(
              'span',
              {},
              'Après 10 ans, la vente ',
              h('b', {}, `ne suffirait pas à solder le prêt : il manquerait ${round(-ten.left)}`),
              '.',
            )
          : h(
              'span',
              {},
              'Après 10 ans de mensualités, la vente vous laisserait ',
              h('b', {}, round(ten.left)),
              `, pour un apport de ${round(ten.own)}.`,
            ),
      ),
      h(
        'div',
        { class: 'scroll' },
        h(
          'table',
          {},
          h('thead', {}, h('tr', {}, h('td', {}), ...after.map((y) => h('th', { scope: 'col' }, `${y} ans`)))),
          h(
            'tbody',
            {},
            row('Prix de vente', (r) => round(r.sale)),
            row('Frais de vente', (r) => round(r.costs)),
            row('Prêt à rembourser', (r) => round(r.owed + r.penalty)),
            main ? '' : row('Impôt sur la plus-value', (r) => round(r.tax)),
            row('Il vous reste', (r) => round(r.left), true),
            row('Prix qui rend l’apport', (r) => round(r.floor)),
          ),
        ),
      ),
      h(
        'p',
        { class: 'note' },
        main
          ? 'La vente d’une résidence principale n’est pas imposée. '
          : 'Impôt : 19 % et 17,2 % de prélèvements sociaux sur le gain, réduits à partir de la sixième année, avec les forfaits pour frais et travaux et la surtaxe au-delà de 50 000 €. Règles de 2026. La location meublée peut coûter plus cher. ',
        'Le prêt comprend l’indemnité maximale de remboursement anticipé, qui se négocie. Les mensualités déjà payées, l’entretien et l’inflation ne sont pas comptés. Personne ne connaît les prix de demain : essayez aussi une baisse.',
      ),
    );
  }
  const REFUSALS = {
    premier: () => 'Ce prêt est réservé à ceux qui n’ont pas été propriétaires de leur logement ces deux dernières années.',
    ancien: () =>
      'Dans l’ancien, ce prêt n’existe que dans les villes où il est assez facile de se loger. Ici, il ne finance que le logement neuf.',
    travaux: () => 'Dans l’ancien, il faut des travaux d’au moins un quart du coût total, et une classe énergie D ou mieux une fois finis.',
    revenus: (zone) => `Vos revenus dépassent la limite, qui est ici de ${eur(incomeLimit(zone, home.people))} pour votre foyer.`,
    zone: () => 'L’État ne classe pas cette commune : interrogez une banque.',
  };
  function showAid(place, ind) {
    const box = $('aide');
    if (!place) return box.replaceChildren(h('p', {}, askTown(), '.'));
    if (home.income === '' || +home.income < 0)
      return box.replaceChildren(
        h('p', {}, 'Indiquez votre revenu fiscal de référence d’il y a deux ans : il est sur votre avis d’impôt.'),
      );
    const zone = ind?.value('abc', place[1]),
      l = loan({ price: state.prix, ...terms() }),
      r = zeroRate({
        zone,
        people: home.people,
        income: +home.income,
        first: home.first,
        price: state.prix,
        kind: state.bien,
        house: state.logis === 'maison',
        works: home.works,
        borrowed: l.amount,
      });
    if (!r.ok) return box.replaceChildren(h('p', {}, h('b', {}, 'Non, à première vue. '), REFUSALS[r.why](zone)));
    const spared = loan({ price: r.amount, years: state.duree, rate: state.taux, fees: 0 }).interest;
    box.replaceChildren(
      h(
        'p',
        {},
        h('b', {}, `Oui, à première vue : jusqu’à ${eur(Math.floor(r.amount / 100) * 100)} sans intérêts.`),
        ` Empruntée à ${String(state.taux).replace('.', ',')} % sur ${state.duree} ans, cette somme coûterait environ ${eur(Math.round(spared / 100) * 100)} d’intérêts.`,
        state.bien === 'ancien' ? ' Le logement devra être en classe énergie D ou mieux après les travaux.' : '',
      ),
    );
  }
  let turn = 0;
  async function show() {
    const run = ++turn;
    showSale();
    if (!state.lieu) {
      showMonth(null, null);
      showRent(null, null);
      showAid(null, null);
      return;
    }
    let place, ind;
    const bill = energyOf(state.lieu, state.logis);
    try {
      [place, ind] = await Promise.all([list().then((d) => d.by.get(state.lieu)), indicators([state.lieu])]);
    } catch {
      if (run === turn) for (const id of ['mois', 'louer', 'aide']) $(id).replaceChildren(failed(show));
      return;
    }
    if (run !== turn) return;
    if (place && document.activeElement !== $('f-lieu')) $('f-lieu').value = nice(place);
    showRent(place, ind);
    showAid(place, ind);
    const b = await bill;
    if (run === turn) showMonth(place, b);
  }
  return { form, show };
}
