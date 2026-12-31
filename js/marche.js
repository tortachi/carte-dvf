// Lire un marché de plus près : reventes, hausse des prix de la vie, rues, saisons, garages, terrains à bâtir. Calculs sans page.
import { evolution, lastMonth, median, usable } from './core.js';

const YEAR = 365.25 * 864e5;
/** Maisons vendues deux fois sans changer de surface ni de pièces : seule comparaison où le bien reste le même. */
export function resales(sales) {
  const by = new Map();
  for (const s of sales)
    if (s.kind === 'maison' && usable(s) && s.parcels.length === 1) {
      const k = `${s.parcel} ${s.area} ${s.rooms} ${s.land}`;
      by.set(k, [...(by.get(k) ?? []), s]);
    }
  const out = [];
  for (const l of by.values()) {
    l.sort((a, b) => (a.date < b.date ? -1 : 1));
    for (let i = 1; i < l.length; i++) {
      const years = (Date.parse(l[i].date) - Date.parse(l[i - 1].date)) / YEAR;
      // Avant un an, c'est souvent un professionnel qui achète, rénove et revend.
      if (years >= 1) out.push({ from: l[i - 1], to: l[i], years, yearly: (l[i].price / l[i - 1].price) ** (1 / years) - 1 });
    }
  }
  return out;
}

/** Hausse moyenne des prix à la consommation, en % : Insee, moyennes annuelles. À compléter chaque janvier. */
export const INFLATION = {
  2015: 0,
  2016: 0.2,
  2017: 1,
  2018: 1.8,
  2019: 1.1,
  2020: 0.5,
  2021: 1.6,
  2022: 5.2,
  2023: 4.9,
  2024: 2,
  2025: 0.9,
};
/** Niveau des prix à un instant (année décimale) ; une moyenne annuelle vaut pour le milieu de l'année. Null hors des chiffres publiés. */
function level(t) {
  const ys = Object.keys(INFLATION).map(Number),
    last = ys.at(-1);
  if (t < ys[0] + 0.5 || t > last + 1) return null;
  let log = 0;
  for (const y of ys.slice(1)) {
    const part = Math.min(1, Math.max(0, t - (y - 0.5)));
    log += part * Math.log(1 + INFLATION[y] / 100);
  }
  return Math.exp(log + Math.max(0, t - last - 0.5) * Math.log(1 + INFLATION[last] / 100));
}
/** Évolution en deux ans, une fois retirée la hausse générale des prix. Null si l'une des deux manque. */
export function realChange(sales) {
  const end = lastMonth(sales),
    evo = evolution(sales, end);
  if (!evo) return null;
  // Les deux périodes de deux ans sont centrées un an et trois ans avant la fin.
  const t = +end.slice(0, 4) + +end.slice(5, 7) / 12,
    [now, before] = [level(t - 1), level(t - 3)];
  if (!now || !before) return null;
  const prices = now / before - 1;
  return { change: evo.change, prices, real: (1 + evo.change) / (1 + prices) - 1 };
}

export const STREET_MIN = 5;
/** Prix médian par rue, de la plus chère à la moins chère ; sous cinq ventes, une rue ne dit rien. */
export function streets(sales) {
  const by = new Map();
  for (const s of sales) {
    const name = usable(s) && s.addr?.replace(/^\d+\s?(?:[A-Z]|bis|ter|quater)?\s+/i, '').trim();
    if (!name) continue;
    const k = `${s.com} ${name}`;
    if (!by.has(k)) by.set(k, { name, city: s.city, all: [] });
    by.get(k).all.push(s.ppm2);
  }
  return [...by.values()]
    .filter((r) => r.all.length >= STREET_MIN)
    .map(({ name, city, all }) => ({ name, city, n: all.length, med: median(all) }))
    .sort((a, b) => b.med - a.med);
}

/** Part des ventes signées chaque mois, sur les années entières seulement. Null sous 120 ventes. */
export function seasons(sales) {
  const years = new Map();
  for (const { date } of sales) {
    const y = date.slice(0, 4);
    if (!years.has(y)) years.set(y, new Array(12).fill(0));
    years.get(y)[+date.slice(5, 7) - 1]++;
  }
  const full = [...years.values()].filter((m) => m.every((n) => n > 0)),
    total = full.flat().reduce((a, b) => a + b, 0);
  return total < 120 ? null : { years: full.length, total, share: full[0].map((_, i) => full.reduce((a, m) => a + m[i], 0) / total) };
}

/** Garages, parkings et caves vendus seuls : l'administration ne dit pas lequel des trois. */
export const garages = (sales) => sales.filter((s) => s.kind === 'dependance' && !s.note && s.price > 0 && s.items.length === 1);
/** Terrains vendus comme « à bâtir » dans l'acte. */
export const plots = (sales) => sales.filter((s) => s.kind === 'terrain' && /b[âa]tir/i.test(s.nature) && usable(s));
