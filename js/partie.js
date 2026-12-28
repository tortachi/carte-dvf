// Règles du jeu « Devinez le prix » : choix des communes, réglage du prix proposé, points.
import { CODE, DEP, PEOPLE } from './decouvrir.js';

export const ROUNDS = 5,
  TOP = 1000;
const LON = 7;
export const LEVELS = { connues: ['Villes de plus de 20 000 habitants', 20000], toutes: ['Toute la France', 0] };
/** Cinq communes de métropole, de départements différents tant que c'est possible. */
export function draw(rows, level, random = Math.random) {
  const all = rows.filter((c) => c[LON] !== null && !c[CODE].startsWith('97')),
    large = all.filter((c) => c[PEOPLE] >= LEVELS[level][1]),
    pool = [...(large.length >= ROUNDS ? large : all)],
    out = [],
    spare = [];
  while (out.length < ROUNDS && pool.length) {
    const [c] = pool.splice(Math.floor(random() * pool.length), 1);
    (out.some((o) => o[DEP] === c[DEP]) ? spare : out).push(c);
  }
  return [...out, ...spare].slice(0, ROUNDS);
}
/** Curseur de 0 à 100 : chaque cran ajoute le même pourcentage, pour être aussi précis à 1 000 € qu'à 10 000 €. */
const LOW = 500,
  HIGH = 16000;
export const priceAt = (x) => Math.round((LOW * (HIGH / LOW) ** (x / 100)) / 10) * 10;
/** Points d'une réponse : tout à moins de 3 % d'écart, environ 780 à 10 %, 450 à 30 %, 140 du simple au double. */
export function points(guess, price) {
  const gap = Math.abs(Math.log(guess / price));
  return Math.round(TOP * Math.exp(-3 * Math.max(0, gap - 0.03)));
}
export const word = (p) =>
  p >= 950 ? 'En plein dans le mille' : p >= 750 ? 'Très proche' : p >= 500 ? 'Pas loin' : p >= 250 ? 'À côté' : 'Très loin';
/** Communes d'une partie partagée ; null si l'une d'elles n'est plus dans la liste. */
export function replay(rows, text) {
  const codes = (text || '').split('.');
  if (codes.length !== ROUNDS || new Set(codes).size !== ROUNDS) return null;
  const list = codes.map((k) => rows.find((c) => c[CODE] === k));
  return list.every((c) => c && c[LON] !== null) ? list : null;
}
