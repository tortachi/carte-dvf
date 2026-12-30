// « Combien louer ce bien ? » : loyers observés par les observatoires locaux, là où il y en a un.
import { addressAt, json } from './acces.js';
import { capped } from './plafond.js';
import { eur, h, plural } from './ui.js';

let data = null;
const observed = () =>
  (data ??= json('data/loyers.json').catch((e) => {
    data = null;
    throw e;
  }));
const dec = (x) => x.toFixed(1).replace('.', ',');
/** Loyers d'une commune pour un type et un nombre de pièces ; à défaut de cette taille, ceux du type entier. */
export function rentFor(d, code, { kind, rooms }) {
  const z = d.zones[d.com[code]];
  if (!z) return null;
  const n = +rooms || 0,
    house = kind === 'maison',
    size = !n ? null : house ? (n <= 3 ? 'M3' : 'M4') : `A${Math.min(n, 4)}`,
    key = size && z[size] ? size : house ? 'M' : 'A';
  if (!z[key]) return null;
  const [low, mid, high, count, wide] = z[key];
  return { low, mid, high, count, wide: !!wide || !d.com[code].includes('-'), year: z.an, bySize: key === size };
}
const round = (x) => Math.round(x / 10) * 10;
export function rentText(r, b, price, code) {
  const cap = capped(code),
    rule = cap && h('p', {}, `${cap.text} `, h('a', { href: cap.url, target: '_blank', rel: 'noopener' }, 'Voir les montants'));
  if (!r)
    return [
      h('p', {}, 'Aucun observatoire des loyers ne suit cette commune. L’onglet Commune donne un loyer moyen estimé par l’État.'),
      rule,
    ].filter(Boolean);
  const area = +b.area,
    year = (r.mid * area * 12) / price;
  return [
    rule,
    h(
      'p',
      {},
      h('b', {}, `Autour de ${eur(round(r.mid * area))} par mois, sans les charges.`),
      ` La moitié des loyers semblables va de ${eur(round(r.low * area))} à ${eur(round(r.high * area))}.`,
    ),
    h('p', {}, `Rendement avant charges et impôts : ${dec(year * 100)}\u00a0% par an, pour ${eur(price)}.`),
    h(
      'p',
      { class: 'note' },
      `${dec(r.mid)} €/m² d’après ${plural(r.count, 'loyer relevé', 'loyers relevés')} en ${r.year}, ${r.wide ? 'dans toute l’agglomération' : 'dans la zone de cette commune'}${r.bySize ? ', pour cette taille' : ', toutes tailles confondues'}. Ils comptent aussi des locataires installés depuis longtemps : un nouveau bail est souvent plus cher.`,
    ),
    h('p', { class: 'src' }, 'Source : observatoires locaux des loyers'),
  ].filter(Boolean);
}
export async function rentBlock(b, price) {
  const [d, place] = await Promise.all([observed(), addressAt(b.point)]);
  return rentText(rentFor(d, place?.citycode, b), b, price, place?.citycode);
}
