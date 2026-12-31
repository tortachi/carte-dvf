// Outils de financement, sans affichage : échéancier, deux prêts, renégociation, prêt relais, achat à deux, notaire, location.
import { loan } from './pret.js';

const credit = (amount, rate, years, insurance = 0) => loan({ price: amount, rate, years, insurance, fees: 0 });

/** Une ligne par mois : intérêts, capital, assurance, reste dû. */
export function schedule({ amount, rate, years, insurance = 0 }) {
  const cover = (amount * insurance) / 1200,
    pay = credit(amount, rate, years).monthly,
    out = [];
  let owed = amount;
  for (let m = 1; m <= years * 12; m++) {
    const interest = (owed * rate) / 1200,
      capital = m === years * 12 ? owed : pay - interest;
    owed = Math.max(0, owed - capital);
    out.push({ month: m, interest, capital, cover, owed });
  }
  return out;
}
export const byYear = (rows) =>
  Array.from({ length: rows.length / 12 }, (_, i) => {
    const l = rows.slice(i * 12, i * 12 + 12),
      sum = (k) => l.reduce((a, r) => a + r[k], 0);
    return { year: i + 1, interest: sum('interest'), capital: sum('capital'), cover: sum('cover'), owed: l[11].owed };
  });
/** Tableur français : point-virgule et virgule décimale. */
export const scheduleCsv = (rows) =>
  '\uFEFF' +
  [
    'mois;interets;capital;assurance;reste_du',
    ...rows.map((r) => [r.month, r.interest, r.capital, r.cover, r.owed].map((v, i) => (i ? v.toFixed(2).replace('.', ',') : v)).join(';')),
  ].join('\n');

/** Même mensualité, autre taux : ce que l'on peut emprunter. */
export function rates({ amount, rate, years, insurance }, steps = [-0.5, 0, 0.5, 1]) {
  const now = credit(amount, rate, years, insurance).monthly;
  return steps
    .map((d) => Math.round((rate + d) * 100) / 100)
    .filter((r) => r >= 0)
    .map((r) => {
      const l = credit(amount, r, years, insurance);
      return { rate: r, monthly: l.monthly, interest: l.interest, amount: l.monthly ? (amount * now) / l.monthly : 0 };
    });
}

/** Coût d'une offre de prêt : intérêts, assurance et frais. */
export function offer({ amount, rate, years, insurance, costs }) {
  const l = credit(amount, rate, years, insurance);
  return { monthly: l.monthly, cost: l.interest + l.cover + costs };
}

/** Faire racheter son prêt à durée égale. « back » : mois pour rembourser les frais ; null si l'on n'y gagne jamais. */
export function refinance({ owed, left, rate, next, costs }) {
  const penalty = Math.min(owed * 0.03, (owed * rate) / 200),
    before = credit(owed, rate, left).monthly,
    after = credit(owed, next, left).monthly,
    saved = before - after,
    spent = penalty + costs,
    gain = saved * left * 12 - spent;
  return { before, after, penalty, spent, gain, back: gain > 0 ? Math.ceil(spent / saved) : null };
}

/** Prêt relais : avance sur la vente de l'ancien logement, dont on ne paie que les intérêts. */
export function bridge({ need, value, debt, share, rate, months }) {
  const room = Math.max(0, (value * share) / 100 - debt),
    advance = Math.min(room, need);
  return { advance, interest: (advance * rate * months) / 1200, rest: need - advance, after: value - debt - advance };
}

/** Part de chacun dans un achat à deux : apport, plus part du prêt qu'il rembourse. */
export function shares({ total, down, first, part }) {
  const own = Math.min(first, down),
    amount = Math.max(0, total - down),
    paid = own + (amount * part) / 100,
    all = Math.min(down, total) + amount;
  return all ? { first: paid / all, second: 1 - paid / all } : null;
}

/** Émoluments d'une vente, hors taxe (Code de commerce, art. A444-91). */
const SCALE = [
  [6500, 0.0387],
  [17000, 0.01596],
  [60000, 0.01064],
  [Infinity, 0.00799],
];
/** Frais d'acquisition, ligne par ligne. « rate » : taux du département, en %. */
export function notary({ price, kind, rate }) {
  let from = 0,
    pay = 0;
  for (const [to, r] of SCALE) {
    pay += Math.max(0, Math.min(price, to) - from) * r;
    from = to;
  }
  const taxes = price * (kind === 'neuf' ? 0.00715 : (rate / 100) * 1.0237 + 0.012), // part du département et ses frais, part de la commune
    land = Math.max(15, price * 0.001),
    papers = 1200; // formalités et avances : ordre de grandeur
  return { taxes, pay: pay * 1.2, land, papers, total: taxes + pay * 1.2 + land + papers };
}

/** Louer le bien, avant impôt. « empty » : mois sans locataire par an ; « manage » : gestion, en % des loyers. */
export function letting({ price, fees, rent, empty, manage, charges, tax, other, monthly, target }) {
  const cost = price * (1 + fees),
    gross = (rent * 12) / price,
    income = rent * (12 - empty) * (1 - manage / 100) - charges * 12 - tax - other;
  return { gross, net: income / cost, flow: income / 12 - monthly, max: Math.max(0, income / (target / 100) / (1 + fees)) };
}
/** Année où une classe énergie ne peut plus être mise en location (loi Climat et résilience) ; calendrier décalé outre-mer. */
export const banned = (letter, code = '') =>
  (/^97/.test(code) ? { G: 2028, F: 2031, E: 2034 } : { G: 2025, F: 2028, E: 2034 })[letter] ?? null;

/** Valeurs de la page pour ces outils, et leurs bornes. */
export const TOOLS = {
  dossier: 0,
  duree2: 25,
  taux2: 3.6,
  assurance2: 0.1,
  dossier2: 0,
  du: 0,
  restant: 15,
  actuel: 4.2,
  nouveau: 3.2,
  fraisr: 1500,
  valeur: 0,
  encore: 0,
  avance: 70,
  tauxr: 4,
  mois: 12,
  apport1: 0,
  part1: 50,
  droits: 5,
  loue: 0,
  vide: 0.5,
  gestion: 0,
  autres: 300,
  cible: 4,
};
export const TOOL_CHOICES = { duree2: [10, 15, 20, 25, 27], droits: [5, 4.5, 3.8] };
export const TOOL_LIMITS = {
  dossier: [0, 20000],
  taux2: [0, 20],
  assurance2: [0, 5],
  dossier2: [0, 20000],
  du: [0, 1e8],
  restant: [1, 30],
  actuel: [0, 20],
  nouveau: [0, 20],
  fraisr: [0, 50000],
  valeur: [0, 1e8],
  encore: [0, 1e8],
  avance: [30, 90],
  tauxr: [0, 20],
  mois: [1, 24],
  apport1: [0, 1e8],
  part1: [0, 100],
  loue: [0, 50000],
  vide: [0, 11],
  gestion: [0, 30],
  autres: [0, 50000],
  cible: [0.5, 20],
};
