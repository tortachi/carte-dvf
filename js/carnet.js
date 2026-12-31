// Carnet de l'acheteur : biens enregistrés, notes de visite, sauvegarde dans un fichier. Tout reste sur l'appareil.
import { cleanFollow } from './grille.js';
import { day, eur, pct } from './ui.js';

export const STAGES = ['À contacter', 'Visite prévue', 'Visité', 'Offre faite', 'Écarté'];
export const VIEWS = ['Coup de cœur', 'Intéressant', 'Hésitant', 'Non'];
export const MAX = 200;
const NOTE = 4000,
  PRICES = 30;
const isDate = (d) => /^\d{4}-\d\d-\d\d$/.test(d) && !Number.isNaN(Date.parse(d));
/** Jour d'un instant, à l'heure de l'appareil : « 2026-12-30 ». */
export const dayOf = (t) => new Date(t).toLocaleDateString('sv-SE');

/** Prix demandés d'une annonce, [jour, prix], du plus ancien au plus récent. Dans une même journée, seule la dernière saisie compte. */
export function track({ prices, asked, t }, price, today) {
  const old = prices ?? (asked > 0 && t ? [[dayOf(t), asked]] : []),
    past = old.filter(([d]) => d !== today);
  return price > 0 && past.at(-1)?.[1] !== price ? [...past, [today, price]].slice(-PRICES) : past;
}
/** « −4 % depuis le 12 mars 2027 », ou rien si le prix n'a pas bougé. */
export function drift({ prices, asked }) {
  if (!(asked > 0) || !(prices?.length > 1)) return '';
  const [d, first] = prices[0],
    gap = pct(asked / first - 1);
  return asked === first ? `revenu au prix du ${day(d)}` : `${gap} depuis le ${day(d)}`;
}

/** Adresse d'une annonce : une page web, rien d'autre. */
export const isLink = (u) => typeof u === 'string' && u.length <= 1000 && /^https?:\/\/[^\s]+$/i.test(u);
/** Garde d'un bien ce qui est valable, et rien d'autre : le fichier peut avoir été modifié ou venir d'ailleurs. */
export function clean(x) {
  if (!x || typeof x !== 'object' || !/^[\dAB]{5}[\dA-Z]{9}$/.test(x.id) || typeof x.label !== 'string') return null;
  const at = Array.isArray(x.at) ? x.at.slice(0, 2).map(Number) : [];
  if (at.length !== 2 || !(Math.abs(at[0]) <= 180 && Math.abs(at[1]) <= 90)) return null;
  const asked = Math.round(+x.asked),
    prices = (Array.isArray(x.prices) ? x.prices : []).filter((p) => Array.isArray(p) && isDate(p[0]) && p[1] > 0 && p[1] < 1e9).slice(-PRICES).map(([d, p]) => [d, Math.round(p)]); // prettier-ignore
  return {
    id: x.id,
    label: x.label.slice(0, 200),
    at,
    ...(STAGES.includes(x.stage) && { stage: x.stage }),
    ...(VIEWS.includes(x.view) && { view: x.view }),
    ...(asked > 0 && asked < 1e9 && { asked }),
    ...(prices.length && { prices }),
    ...(isLink(x.link) && { link: x.link }),
    ...(typeof x.note === 'string' && x.note.trim() && { note: x.note.slice(0, NOTE) }),
    ...cleanFollow(x),
    ...(Number.isFinite(x.t) && x.t > 0 && { t: x.t }), // dernière modification
  };
}
export const annotated = (x) =>
  !!(
    x &&
    (x.stage ||
      x.view ||
      x.asked ||
      x.note ||
      x.link ||
      x.prices?.length ||
      x.visit ||
      x.done?.length ||
      Object.keys(x.grades ?? {}).length)
  );
/** Résumé d'une ligne : « Visité, intéressant, demandé 250 000 € ». */
export const summary = (x) => {
  const s = [x.stage, x.view, x.asked && `demandé ${eur(x.asked)}`, drift(x)].filter(Boolean).join(', ').toLowerCase();
  return s && s[0].toUpperCase() + s.slice(1);
};
/** Réunit deux carnets ; pour un même bien, la fiche modifiée en dernier l'emporte. */
export function merge(mine, other) {
  const by = new Map(mine.map((x) => [x.id, x]));
  let added = 0,
    updated = 0;
  for (const x of other) {
    const old = by.get(x.id);
    if (!old) {
      if (by.size >= MAX) continue;
      added++;
    } else if ((x.t ?? 0) > (old.t ?? 0)) updated++;
    else continue;
    by.set(x.id, x);
  }
  return { list: [...by.values()], added, updated };
}
export const toFile = (list) => JSON.stringify({ format: 'au-m2-carnet', version: 1, biens: list.map(clean).filter(Boolean) }, null, 1);
/** Biens d'un fichier de sauvegarde ; une erreur dit pourquoi il ne convient pas. */
export function fromFile(text) {
  let d;
  try {
    d = JSON.parse(text);
  } catch {
    throw new Error('Ce fichier n’est pas une sauvegarde de vos biens.');
  }
  if (d?.format !== 'au-m2-carnet' || !Array.isArray(d.biens)) throw new Error('Ce fichier n’est pas une sauvegarde de vos biens.');
  const list = d.biens.slice(0, MAX).map(clean).filter(Boolean);
  if (!list.length) throw new Error('Cette sauvegarde ne contient aucun bien.');
  return list;
}
