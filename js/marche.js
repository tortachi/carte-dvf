// Lire un marché de plus près : reventes, rues, terrains à bâtir. Calculs sans page.
import { median, usable } from './core.js';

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

/** Terrains vendus comme « à bâtir » dans l'acte. */
export const plots = (sales) => sales.filter((s) => s.kind === 'terrain' && /b[âa]tir/i.test(s.nature) && usable(s));
