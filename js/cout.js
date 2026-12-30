// Calculs d'un projet d'achat, sans affichage : coût mensuel, louer ou acheter, prêt à taux zéro.
import { loan } from './pret.js';

/** Dépense de chaque mois. « tax » est annuelle ; une valeur inconnue (null) est laissée de côté. */
export function monthly({ credit, energy = null, charges = 0, tax = 0 }) {
  return credit + (energy ?? 0) + charges + tax / 12;
}

export const YEARS = 30; // au-delà, une telle comparaison ne veut plus rien dire
/**
 * Année à partir de laquelle acheter laisse plus d'argent que louer, ou null avant 30 ans.
 * Le locataire place l'apport, et chaque mois ce qu'il dépense en moins que l'acheteur ; on compare ces économies à la valeur du
 * logement moins ce qui reste à rembourser. Taux en % par an : « growth » pour le prix, « rise » pour le loyer et les dépenses,
 * « savings » pour le placement, « upkeep » pour l'entretien en part du prix.
 */
export function rentOrBuy({ price, down, years, rate, insurance, fees, rent, charges = 0, tax = 0, growth, rise, savings, upkeep }) {
  const l = loan({ price, down, years, rate, insurance, fees }),
    credit = l.monthly - l.cover / (years * 12),
    earn = (1 + savings / 100) ** (1 / 12);
  let kept = Math.min(down, price + l.costs),
    owed = l.amount,
    since = null;
  for (let y = 1; y <= YEARS; y++) {
    const dear = (1 + rise / 100) ** (y - 1),
      living = (charges + tax / 12 + (price * upkeep) / 1200) * dear;
    for (let m = 0; m < 12; m++) {
      const paying = y <= years;
      kept = kept * earn + (paying ? l.monthly : 0) + living - rent * dear;
      if (paying) owed -= credit - (owed * rate) / 1200;
    }
    const better = price * (1 + growth / 100) ** y - Math.max(0, owed) >= kept;
    since = better ? (since ?? y) : null; // seul compte l'avantage qui dure
  }
  return since;
}

/* ---------- Prêt à taux zéro : règles de 2026 (Code de la construction, art. D31-10-1 et suivants) ---------- */
const ZONES = ['A', 'B1', 'B2', 'C'],
  PEOPLE = [1, 1.5, 1.8, 2.1, 2.4, 2.7, 3, 3.3], // coefficient selon la taille du foyer
  TIERS = { A: [25000, 31000, 37000, 49000], B1: [21500, 26000, 30000, 34500], B2: [18000, 22500, 27000, 31500], C: [15000, 19500, 24000, 28500] }, // prettier-ignore
  COST = { A: 150000, B1: 135000, B2: 110000, C: 100000 }, // coût retenu pour une personne
  SIZE = [1, 1.5, 1.8, 2.1, 2.4],
  FLAT = [0.5, 0.4, 0.4, 0.2],
  HOUSE = [0.3, 0.2, 0.2, 0.1];
/**
 * Prêt à taux zéro possible. « income » : revenu fiscal de référence ; « works » : travaux d'au moins un quart du coût dans l'ancien.
 * Rend { ok, why } ou { ok, amount, share }.
 */
export function zeroRate({ zone, people, income, first, price, kind, house, works, borrowed }) {
  const z = zone === 'Abis' ? 'A' : zone;
  if (!ZONES.includes(z)) return { ok: false, why: 'zone' };
  if (!first) return { ok: false, why: 'premier' };
  const old = kind === 'ancien';
  if (old && !['B2', 'C'].includes(z)) return { ok: false, why: 'ancien' };
  if (old && !works) return { ok: false, why: 'travaux' };
  const means = Math.max(income, price / 9) / PEOPLE[Math.min(people, 8) - 1], // l'État retient au moins un neuvième du prix
    tier = TIERS[z].findIndex((max) => means <= max);
  if (tier < 0) return { ok: false, why: 'revenus' };
  const share = (house && !old ? HOUSE : FLAT)[tier],
    amount = Math.min(share * Math.min(price, COST[z] * SIZE[Math.min(people, 5) - 1]), borrowed / 2); // jamais plus que les autres prêts
  return { ok: true, amount, share };
}
/** Plafond de revenu fiscal de référence d'un foyer. */
export const incomeLimit = (zone, people) => TIERS[zone === 'Abis' ? 'A' : zone]?.[3] * PEOPLE[Math.min(people, 8) - 1];

/** Dépense d'énergie moyenne par m² et par an, par classe, d'après la réponse de l'ADEME. « » réunit toutes les classes. */
export function energyCosts({ aggs = [] }) {
  const out = {},
    all = [0, 0, 0];
  for (const a of aggs) {
    const area = a.surface_habitable_logement_avg;
    if (!(a.metric > 0) || !(area > 0)) continue;
    [a.metric * a.total, area * a.total, a.total].forEach((v, i) => (all[i] += v));
    if (a.total >= 10) out[a.value] = { perM2: a.metric / area, n: a.total };
  }
  if (all[2] >= 10) out[''] = { perM2: all[0] / all[1], n: all[2] };
  return out;
}
