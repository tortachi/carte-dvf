// Calculs d'achat, sans affichage : mensualité, prix maximal, communes à portée.
import { distance } from './core.js';

export const FEES = { ancien: 0.08, neuf: 0.03 }; // frais d'acquisition usuels, en part du prix
export const EFFORT = 0.35; // part maximale des revenus, assurance comprise (Haut Conseil de stabilité financière)

/** Mensualité hors assurance pour un euro emprunté. */
const perEuro = (rate, years) => {
  const n = years * 12,
    r = rate / 1200;
  return r ? r / (1 - (1 + r) ** -n) : 1 / n;
};

/** Prêt nécessaire pour un prix donné. Taux et assurance en % par an, l'assurance portant sur le capital de départ. */
export function loan({ price, down = 0, years, rate, insurance = 0, fees }) {
  const costs = price * fees,
    amount = Math.max(0, price + costs - down),
    n = years * 12;
  const credit = amount * perEuro(rate, years),
    cover = (amount * insurance) / 1200;
  return {
    costs,
    amount,
    monthly: credit + cover,
    interest: Math.max(0, credit * n - amount),
    cover: cover * n,
    total: price + costs + (amount && credit * n - amount) + cover * n,
    income: (credit + cover) / EFFORT,
  };
}
/** Prix maximal selon les revenus mensuels nets et les mensualités déjà en cours. */
export function maxPrice({ income, debts = 0, down = 0, years, rate, insurance = 0, fees }) {
  const monthly = Math.max(0, income * EFFORT - debts),
    amount = monthly / (perEuro(rate, years) + insurance / 1200);
  return { monthly, amount, price: (amount + down) / (1 + fees) };
}

export const TYPES = { logement: 5, maison: 6, appartement: 7 }; // colonne de chaque type dans acheter/communes.json
/** Communes où le prix médian donne au moins la surface voulue, autour d'un point. */
export function reachable(communes, { price, type, area, from, km }) {
  const out = [];
  for (const c of communes) {
    const v = c[TYPES[type]];
    if (!v || c[3] === null) continue;
    const surface = price / v[0],
      d = distance(from[3], from[4], c[3], c[4]) / 1000;
    if (surface >= area && d <= km) out.push({ c, ppm2: v[0], recent: !!v[1], n: v[2], surface, d });
  }
  return out;
}
