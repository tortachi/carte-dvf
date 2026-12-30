// Règles de la page « Trouver ma commune » : chaque critère, et le tri des communes qui les remplissent tous.
import { TYPES } from './pret.js';
import { distance } from './core.js';

/** Colonnes de trouver/criteres.json, dans l'ordre des communes de acheter/communes.json. */
export const COLUMNS = ['pop', 'mer', 'mont', 'ecole', 'med', 'fibre', 'inond', 'argile', 'pm25'];
/**
 * Cases à cocher : [colonne, intitulé, règle(valeur, valeur du Français médian)].
 * La sécurité, la pauvreté ou les logements sociaux n'y sont pas : on choisit un lieu, on ne trie pas ses habitants.
 */
export const CHECKS = {
  ecole: ['ecole', 'Une école dans la commune', (v) => v > 0],
  medecin: ['med', 'Assez de médecins généralistes, selon l’État', (v) => v >= 2.5], // sous 2,5 consultations par an, la commune en manque
  fibre: ['fibre', 'La fibre pour au moins 9 logements sur 10', (v) => v >= 90],
  eau: ['inond', 'Peu d’habitants en zone inondable aux alentours (moins de 5 %)', (v) => v < 5],
  sol: ['argile', 'Peu de sols argileux, qui fissurent les maisons, aux alentours (moins de 10 %)', (v) => v < 10],
  air: ['pm25', 'Un air plus propre que chez le Français médian', (v, fr) => v < fr],
  montagne: ['mont', 'En montagne', (v) => v === 1],
};
export const SEA = {
  '': ['Peu importe', Infinity],
  0: ['Au bord de la mer', 0],
  20: ['À moins de 20 km', 20],
  50: ['À moins de 50 km', 50],
};
export const PEOPLE = {
  '': ['Peu importe', 0, Infinity],
  village: ['Moins de 2 000 habitants', 0, 1999],
  bourg: ['2 000 à 20 000 habitants', 2000, 20000],
  ville: ['Plus de 20 000 habitants', 20001, Infinity],
};
export const SORTS = {
  proche: ['Distance', (a, b) => a.d - b.d],
  surface: ['Surface possible', (a, b) => b.surface - a.surface],
  gens: ['Nombre d’habitants', (a, b) => b.people - a.people],
};
/** Les critères demandés, chacun sous la forme [clé, intitulé, règle(commune, colonnes, rang)]. Une valeur non publiée ne remplit jamais un critère. */
export function wanted(q, { cols, france }, from) {
  const of = (key, i) => cols[key]?.[i] ?? null,
    known = (key, rule) => (c, i) => of(key, i) !== null && rule(of(key, i));
  const out = [
    [
      'budget',
      'le budget et la surface',
      (c) => {
        const v = c[TYPES[q.type]];
        return !!v && q.budget / v[0] >= q.surface;
      },
    ],
  ];
  if (from) out.push(['rayon', 'la distance', (c) => c[3] !== null && distance(from[3], from[4], c[3], c[4]) <= q.rayon * 1000]);
  if (q.mer !== '') out.push(['mer', 'la mer', known('mer', (v) => v <= SEA[q.mer][1])]);
  if (q.gens !== '') out.push(['gens', 'le nombre d’habitants', known('pop', (v) => v >= PEOPLE[q.gens][1] && v <= PEOPLE[q.gens][2])]);
  for (const k of q.avec) {
    const [col, label, rule] = CHECKS[k];
    out.push([k, `« ${label.replace(/ ?[:,(].*$/, '')} »`, known(col, (v) => rule(v, france[col]))]);
  }
  return out;
}
/**
 * Communes qui remplissent tout, et ce que chaque critère écarte à lui seul.
 * Rend { found: [{ c, i, ppm2, recent, surface, d, people }], without: [[clé, intitulé, communes de plus sans lui]] }.
 */
export function search(communes, data, q, from = null) {
  const rules = wanted(q, data, from),
    found = [],
    alone = rules.map(() => 0);
  communes.forEach((c, i) => {
    let missed = -1;
    for (let r = 0; r < rules.length; r++)
      if (!rules[r][2](c, i)) {
        if (missed >= 0) return; // deux critères manqués : en retirer un ne suffirait pas
        missed = r;
      }
    if (missed >= 0) return void alone[missed]++;
    const v = c[TYPES[q.type]];
    found.push({
      c,
      i,
      ppm2: v[0],
      recent: !!v[1],
      surface: q.budget / v[0],
      d: from && c[3] !== null ? distance(from[3], from[4], c[3], c[4]) / 1000 : 0,
      people: data.cols.pop?.[i] ?? 0,
    });
  });
  const without = rules
    .map(([k, label], r) => [k, label, alone[r]])
    .filter(([, , n]) => n)
    .sort((a, b) => b[2] - a[2]);
  return { found, without };
}
