// Indicateurs publics par commune : cartes thématiques et portrait de commune.
// À la publication, la classe lit toutes les communes (data/communes.json). Dans le navigateur, elle part du
// résumé national et reçoit les départements et les thèmes au fur et à mesure (data/indicateurs/).
import { breaks, quantile } from './core.js';
import { n0, eur } from './ui.js';

const d1 = (x) => x.toFixed(1).replace('.', ',').replace(/,0$/, '');
const pc = (x) => `${d1(x)} %`;
/** Variation d'une population : au-delà du double, « × 5,2 » se lit mieux que « +420 % ». */
export const growth = (x) => (x >= 100 ? `× ${d1(1 + x / 100)}` : `${x > 0 ? '+' : ''}${n0(x)} %`.replace('-', '−'));
export const THEMES = {
  prix: { label: 'Prix de vente au m²' },
  tend: {
    label: 'Évolution des prix sur deux ans',
    legend: 'Prix sur deux ans',
    f: (x) => `${x > 0 ? '+' : ''}${pc(x).replace('-', '−')}`,
    solo: true,
    note: 'Prix au m² des deux dernières années publiées, comparés à ceux des deux années précédentes, à type de bien égal. Neutre : l’écart est trop faible pour écarter le hasard. Sans couleur : trop peu de ventes pour conclure.',
    src: 'calcul d’après DVF',
  },
  rendement: {
    label: 'Rendement locatif brut',
    legend: 'Rendement brut, %',
    f: pc,
    note: 'Loyer annuel des appartements (charges comprises) rapporté au prix de vente médian, avant charges, travaux, impôts et vacance. Souvent élevé là où les logements vendus sont anciens.',
    src: 'Ministère du Logement et DVF',
  },
  loyA: {
    label: 'Loyer des appartements',
    legend: 'Loyer, €/m² par mois',
    f: (x) => `${d1(x)} €/m²`,
    note: 'Loyers d’annonce estimés, charges comprises.',
    src: 'Carte des loyers, ministère du Logement',
  },
  loyM: {
    label: 'Loyer des maisons',
    legend: 'Loyer, €/m² par mois',
    f: (x) => `${d1(x)} €/m²`,
    note: 'Loyers d’annonce estimés, charges comprises.',
    src: 'Carte des loyers, ministère du Logement',
  },
  rev: {
    label: 'Niveau de vie des habitants',
    legend: 'Niveau de vie médian, € par an',
    f: eur,
    note: 'Ce dont dispose une personne par an, impôts payés et aides comprises, compte tenu de la taille du foyer. La moitié des habitants a plus, l’autre moins.',
    src: 'INSEE, Filosofi',
  },
  tfb: {
    label: 'Taux de taxe foncière',
    legend: 'Taxe foncière, taux global en %',
    f: pc,
    note: 'La taxe se calcule en appliquant ce taux à la moitié du loyer théorique fixé par l’administration. Ce n’est pas un pourcentage du prix du logement.',
    src: 'DGFiP',
  },
  camb: {
    label: 'Cambriolages pour 1 000 logements',
    legend: 'Cambriolages pour 1 000 logements',
    f: d1,
    note: 'Faits enregistrés pour 1 000 logements. Non diffusé dans les communes où les faits sont trop rares.',
    src: 'Ministère de l’Intérieur',
  },
  pass: {
    label: 'Passoires énergétiques',
    legend: 'Passoires énergétiques (F et G), %',
    f: pc,
    note: 'Logements classés F ou G, parmi ceux qui ont un diagnostic depuis juillet 2021. Les autres logements ne sont pas comptés.',
    src: 'ADEME',
  },
  vac: {
    label: 'Logements vacants',
    legend: 'Logements privés vacants, %',
    f: pc,
    note: 'Part des logements privés inoccupés au 1er janvier.',
    src: 'LOVAC, ministère du Logement',
  },
  sec: {
    label: 'Résidences secondaires',
    legend: 'Résidences secondaires, % des logements',
    f: pc,
    note: 'Part des logements occupés occasionnellement.',
    src: 'INSEE, recensement',
  },
  prop: {
    label: 'Ménages propriétaires',
    legend: 'Ménages propriétaires, %',
    f: pc,
    note: 'Part des ménages propriétaires de leur résidence principale.',
    src: 'INSEE, recensement',
  },
  hlm: {
    label: 'Logements sociaux',
    legend: 'Résidences principales en HLM, %',
    f: pc,
    note: 'Part des résidences principales louées à un organisme HLM. Ce n’est pas le taux légal de la loi SRU, calculé autrement.',
    src: 'INSEE, recensement',
  },
  constr: {
    label: 'Logements autorisés pour 1 000 habitants',
    legend: 'Logements autorisés par an pour 1 000 habitants',
    f: (x) => `${d1(x)} par an`,
    note: 'Permis de construire accordés, en moyenne sur trois ans. Tous ne sont pas construits.',
    src: 'Sitadel, ministère de la Transition écologique',
  },
  conso: {
    label: 'Électricité par logement',
    legend: 'Électricité, kWh par logement et par an',
    f: (x) => `${n0(x)} kWh/an`,
    note: 'Consommation annuelle moyenne d’un logement. Élevée là où l’on se chauffe à l’électricité, où les logements sont grands ou l’hiver rude.',
    src: 'Ministère de la Transition écologique',
  },
  mais: {
    label: 'Part de maisons',
    legend: 'Maisons, % des logements',
    f: pc,
    note: 'Part des maisons parmi tous les logements.',
    src: 'INSEE, recensement',
  },
  anc: {
    label: 'Logements d’avant 1946',
    legend: 'Résidences principales d’avant 1946, %',
    f: pc,
    note: 'Part des résidences principales construites avant 1946.',
    src: 'INSEE, recensement',
  },
  temp: {
    label: 'Température moyenne',
    legend: 'Température moyenne de l’année, °C',
    f: (x) => `${d1(x)} °C`,
    note: 'Moyenne des dix dernières années complètes, à la station de mesure la plus comparable en distance et en altitude.',
    src: 'Météo-France',
  },
  chaud: {
    label: 'Jours à 30 °C et plus',
    legend: 'Jours à 30 °C et plus, par an',
    f: (x) => `${n0(x)} par an`,
    note: 'Moyenne des dix dernières années complètes, à la station de mesure la plus comparable.',
    src: 'Météo-France',
  },
  pluie: {
    label: 'Pluie',
    legend: 'Pluie, mm par an',
    f: (x) => `${n0(x)} mm/an`,
    note: 'Moyenne des dix dernières années complètes, à la station de mesure la plus comparable.',
    src: 'Météo-France',
  },
  argile: {
    label: 'Sols argileux',
    legend: 'Sols argileux à risque, % du territoire',
    f: pc,
    note: 'Part du territoire où l’argile gonfle et se rétracte moyennement ou fortement, ce qui peut fissurer les maisons. Valeur de l’intercommunalité, pas de la commune seule. Une étude de sol y est exigée pour vendre un terrain à bâtir.',
    src: 'Ministère de la Transition écologique, d’après le BRGM',
  },
  inond: {
    label: 'Habitants en zone inondable',
    legend: 'Habitants exposés à une crue, %',
    f: pc,
    note: 'Part des habitants qui vivent là où un cours d’eau peut déborder. Valeur de l’intercommunalité, pas de la commune seule.',
    src: 'Ministère de la Transition écologique',
  },
  chom: {
    label: 'Chômage',
    legend: 'Chômage au recensement, %',
    f: pc,
    note: 'Part des actifs de 15 à 64 ans qui se déclarent au chômage. Plus élevé que le taux officiel, mesuré autrement.',
    src: 'INSEE, recensement',
  },
  evol: {
    label: 'Évolution de la population',
    legend: 'Évolution de la population par an, %',
    f: (x) => `${x > 0 ? '+' : ''}${pc(x).replace('-', '−')}`,
    note: 'Rythme annuel moyen entre les deux derniers recensements comparables, à environ six ans d’écart.',
    src: 'INSEE, recensement',
  },
  p68: {
    label: 'Habitants depuis 1968',
    legend: 'Population depuis 1968, %',
    f: growth,
    note: 'Habitants en plus ou en moins entre 1968 et le dernier recensement, dans les limites actuelles de la commune.',
    src: 'INSEE, recensements',
  },
  med: {
    label: 'Accès à un médecin généraliste',
    legend: 'Consultations accessibles par habitant et par an',
    f: (x) => `${d1(x)} par an`,
    note: 'Consultations de généraliste accessibles par habitant et par an, selon l’offre et la demande alentour. Sous 2,5, la commune est considérée comme manquant de médecins.',
    src: 'DREES',
  },
  dent: {
    label: 'Dentistes pour 100 000 habitants',
    legend: 'Dentistes accessibles pour 100 000 habitants',
    f: n0,
    note: 'Dentistes à temps plein accessibles pour 100 000 habitants, selon l’offre et la demande alentour.',
    src: 'DREES',
  },
  fibre: {
    label: 'Accès à la fibre',
    legend: 'Locaux raccordables à la fibre, %',
    f: pc,
    note: 'Part des logements et locaux professionnels raccordables.',
    src: 'Arcep, Ma connexion internet',
  },
  dette: {
    label: 'Dette de la commune',
    legend: 'Dette, € par habitant',
    f: (x) => `${n0(x)} €/hab.`,
    note: 'Ce que la commune doit encore rembourser, divisé par le nombre d’habitants.',
    src: 'Observatoire des finances locales (OFGL)',
  },
  pm25: {
    label: 'Particules fines dans l’air',
    legend: 'Particules fines, en microgrammes par m³',
    f: (x) => `${d1(x)} µg/m³`,
    note: 'Quantité moyenne sur l’année des particules les plus fines (PM2,5), qui pénètrent dans les poumons. L’Organisation mondiale de la santé conseille de rester sous 5, l’Europe imposera 10 en 2030. Estimation pour l’air de la commune : près d’une grande route, il y en a plus.',
    src: 'Ineris et ministère de la Transition écologique',
  },
  dens: {
    label: 'Densité de population',
    legend: 'Habitants par km²',
    f: (x) => `${n0(x)} hab./km²`,
    note: 'Nombre d’habitants divisé par la surface de la commune.',
    src: 'INSEE',
  },
};
/** Classe de couleur d'une évolution [variation en %, nette ou non, ventes] : 0 et 1 baissent, 2 est neutre, 3 et 4 montent. */
export const trendClass = ([v, net]) => (!net ? 2 : v <= -5 ? 0 : v < 0 ? 1 : v < 5 ? 3 : 4);
const trendText = (e) => (e[1] ? THEMES.tend.f(e[0]) : 'pas d’écart net');
// Portrait de commune : une rubrique, puis ses lignes.
export const PROFILE = {
  'Marché et logement': ['tend', 'loyA', 'loyM', 'rendement', 'vac', 'constr', 'mais', 'piec', 'anc', 'neuf', 'prop', 'hlm', 'sec'],
  Habitants: ['pop', 'evol', 'p68', 'dens', 'rev', 'pauv', 'chom'],
  'Impôts et finances': ['tfb', 'teom', 'surtaxe', 'sejour', 'dette'],
  'Santé et services': ['med', 'dent', 'inf', 'kine', 'sf', 'ecole', 'fibre', 'ets', 'crea'],
  'Eau du robinet': ['eau', 'nitr', 'pest', 'pfas', 'dur'],
  'Énergie et climat': ['pm25', 'conso', 'gaz', 'pass', 'temp', 'chaud', 'gel', 'pluie'],
  'Risques naturels': ['argile', 'inond', 'submer'],
  Sécurité: ['camb', 'vols', 'viol', 'degr', 'vehi'],
};
/** Ce qu'un acheteur regarde d'abord ; le reste est rangé par rubrique. */
const KEY = ['tend', 'loyA', 'tfb', 'camb', 'med', 'inond'];
const CRIME =
  'Faits enregistrés par la police et la gendarmerie en un an, pour 1 000 habitants. Là où il passe beaucoup de monde, le chiffre monte : les victimes n’habitent pas toutes la commune. Il n’est pas publié quand les faits sont trop rares.';
/** Une quantité mesurée dans l'eau ; zéro : sous le seuil de mesure. */
const traces = (unit, digits) => (x) => (x === 0 ? 'non détectés' : `${x.toFixed(digits).replace('.', ',')} ${unit}`);
const WATER = 'Moyenne des analyses de l’année sur les réseaux de la commune : une rue peut dépendre d’un seul d’entre eux.';
export const EXTRA = {
  vols: { label: 'Vols sans violence pour 1 000 habitants', f: d1, note: CRIME, src: 'Ministère de l’Intérieur' },
  viol: {
    label: 'Violences hors de la famille pour 1 000 habitants',
    f: d1,
    note: `Coups et blessures, hors du cadre familial. ${CRIME}`,
    src: 'Ministère de l’Intérieur',
  },
  degr: { label: 'Dégradations pour 1 000 habitants', f: d1, note: CRIME, src: 'Ministère de l’Intérieur' },
  vehi: { label: 'Vols dans les voitures pour 1 000 habitants', f: d1, note: CRIME, src: 'Ministère de l’Intérieur' },
  ecole: {
    label: 'Écoles maternelles et élémentaires',
    f: n0,
    solo: true,
    note: 'Écoles ouvertes dans la commune, publiques et privées.',
    src: 'Ministère de l’Éducation nationale',
  },
  pop: { label: 'Habitants', f: n0, solo: true, note: 'Habitants recensés dans la commune.', src: 'INSEE' },
  pauv: {
    label: 'Taux de pauvreté',
    f: pc,
    note: 'Part des habitants dont le niveau de vie est inférieur à 60 % de celui du Français médian.',
    src: 'INSEE, Filosofi',
  },
  piec: {
    label: 'Pièces par logement, en moyenne',
    f: d1,
    note: 'Nombre moyen de pièces des résidences principales.',
    src: 'INSEE, recensement',
  },
  neuf: {
    label: 'Logements de 2006 à 2019',
    f: pc,
    note: 'Part des résidences principales construites de 2006 à 2019.',
    src: 'INSEE, recensement',
  },
  gel: {
    label: 'Jours de gel',
    f: (x) => `${n0(x)} par an`,
    note: 'Jours où il gèle, en moyenne sur les dix dernières années complètes, à la station de mesure la plus comparable.',
    src: 'Météo-France',
  },
  submer: {
    label: 'Habitants exposés à la mer',
    f: pc,
    solo: true,
    note: 'Part des habitants qui vivent là où la mer peut déborder lors d’une tempête, estuaires compris. Valeur de l’intercommunalité, pas de la commune seule.',
    src: 'Ministère de la Transition écologique',
  },
  gaz: {
    label: 'Logements raccordés au gaz',
    f: pc,
    note: 'Part des logements qui ont un compteur de gaz de ville.',
    src: 'Ministère de la Transition écologique',
  },
  inf: {
    label: 'Infirmiers pour 100 000 habitants',
    f: n0,
    note: 'Infirmiers à temps plein accessibles pour 100 000 habitants, selon l’offre et la demande alentour.',
    src: 'DREES',
  },
  kine: {
    label: 'Kinésithérapeutes pour 100 000 habitants',
    f: n0,
    note: 'Kinésithérapeutes à temps plein accessibles pour 100 000 habitants, selon l’offre et la demande alentour.',
    src: 'DREES',
  },
  sf: {
    label: 'Sages-femmes pour 100 000 habitantes',
    f: n0,
    note: 'Sages-femmes à temps plein accessibles pour 100 000 habitantes, selon l’offre et la demande alentour.',
    src: 'DREES',
  },
  ets: {
    label: 'Entreprises et services qui emploient',
    f: n0,
    solo: true,
    note: 'Entreprises, commerces et services publics de la commune qui ont au moins un salarié.',
    src: 'INSEE',
  },
  crea: {
    label: 'Entreprises créées dans l’année',
    f: n0,
    solo: true,
    note: 'Entreprises créées dans la commune en un an, indépendants compris.',
    src: 'INSEE',
  },
  sejour: {
    label: 'Taxe de séjour d’une location non classée, sur le prix de la nuit',
    f: pc,
    note: 'Payée par les vacanciers en plus du loyer, pour chaque personne, quand le logement n’a pas d’étoiles.',
    src: 'Ministère de l’Économie',
  },
  eau: {
    label: 'Eau du robinet conforme',
    f: pc,
    note: 'Part des contrôles de l’eau du robinet qui respectent les limites de qualité, sur les bactéries et les produits chimiques.',
    src: 'Ministère de la Santé',
  },
  nitr: {
    label: 'Nitrates dans l’eau',
    f: traces('mg/L', 1),
    note: `La limite est de 50 mg/L. Ils viennent surtout des engrais. ${WATER}`,
    src: 'Ministère de la Santé',
  },
  pest: {
    label: 'Pesticides dans l’eau',
    f: traces('µg/L', 3),
    note: `Total des pesticides recherchés ; la limite est de 0,5 µg/L. Le ministère ne cherche pas les mêmes partout : comparez avec prudence. ${WATER}`,
    src: 'Ministère de la Santé',
  },
  pfas: {
    label: 'PFAS (polluants éternels) dans l’eau',
    f: traces('µg/L', 3),
    note: `Somme de vingt PFAS ; la limite est de 0,1 µg/L. Leur recherche est récente : il y a parfois une seule analyse. ${WATER}`,
    src: 'Ministère de la Santé',
  },
  dur: {
    label: 'Calcaire dans l’eau',
    f: (x) => `${n0(x)} °f`,
    note: 'Dureté en degrés français : douce jusqu’à 15, dure à partir de 30. Sans danger pour la santé, mais une eau dure entartre le chauffe-eau et la robinetterie.',
    src: 'Ministère de la Santé',
  },
  teom: {
    label: 'Taxe d’ordures ménagères',
    f: pc,
    note: 'S’ajoute à la taxe foncière et se calcule sur la même base. Le propriétaire peut la demander à son locataire.',
    src: 'DGFiP',
  },
  surtaxe: {
    label: 'Surtaxe des résidences secondaires',
    f: (x) => `${n0(x)} %`,
    solo: true,
    note: 'Ce que la commune ajoute à sa part de la taxe d’habitation des résidences secondaires.',
    src: 'DGFiP',
  },
};
// Zonage officiel « ABC » : l'écart entre les logements recherchés et ceux qui existent.
const ABC = {
  Abis: 'Il est très difficile de se loger ici : la demande dépasse de loin les logements disponibles (zone A bis de l’État).',
  A: 'Il est très difficile de se loger ici : la demande dépasse de loin les logements disponibles (zone A de l’État).',
  B1: 'Il est difficile de se loger ici : la demande dépasse les logements disponibles (zone B1 de l’État).',
  B2: 'En principe, la demande dépasse peu les logements disponibles ici (zone B2 de l’État).',
  C: 'En principe, les logements disponibles suffisent à la demande ici (zone C de l’État).',
};

export class Indicators {
  constructor(raw, stats) {
    Object.assign(this, raw);
    this.ix = Object.fromEntries(raw.fields.map((k, i) => [k, i]));
    this.stats = stats;
    this.com = raw.com || {};
    this.columns = {};
    this.wine = {};
    this.loaded = new Set();
    this.dep = raw.dep || {};
    this.scales = raw.scales || {};
    this.fr = raw.fr || {};
  }
  /** Ajoute un département. Ses colonnes sont relues par leur nom : le résumé en mémoire peut être plus ancien. */
  add(name, { fields, com, noms, vins }) {
    const from = Object.keys(this.ix).map((k) => fields.indexOf(k));
    for (const [c, row] of Object.entries(com)) this.com[c] = from.map((i) => row[i] ?? null);
    for (const [c, l] of Object.entries(vins)) this.wine[c] = l.map((i) => noms[i]);
    this.loaded.add(name);
  }
  value(key, code) {
    const row = this.com[code],
      i = this.ix[key];
    if (row && i !== undefined) return row[i] ?? null;
    if (this.columns[key]) return this.columns[key][code] ?? null;
    if (key === 'tend') return this.stats?.evo?.com?.[code] ?? null;
    if (key === 'rendement') {
      const s = this.stats?.com?.[code],
        l = this.value('loyA', code);
      return l && s && s[5] >= 30 ? (l * 12 * 100) / s[2] : null;
    }
    return null;
  }
  has(key) {
    return key in this.ix || (key === 'tend' ? !!this.stats?.evo : key === 'rendement' && 'loyA' in this.ix);
  }
  #weighted(key) {
    const out = [];
    for (const code of Object.keys(this.com)) {
      const v = this.value(key, code);
      if (v !== null) out.push([v, this.value('pop', code) || 1, code]);
    }
    return out;
  }
  /** Moyenne départementale pondérée par la population. */
  departments(key) {
    if (this.dep[key]) return this.dep[key];
    if (key === 'rendement') {
      const loy = this.departments('loyA');
      return (this.dep[key] = Object.fromEntries(
        Object.entries(this.stats?.dep || {})
          .filter(([d, s]) => loy[d] && s[5] >= 100)
          .map(([d, s]) => [d, (loy[d] * 1200) / s[2]]),
      ));
    }
    const sum = {};
    for (const [v, w, c] of this.#weighted(key)) {
      const d = c.startsWith('97') ? c.slice(0, 3) : c.slice(0, 2);
      const s = (sum[d] ??= [0, 0]);
      s[0] += v * w;
      s[1] += w;
    }
    return (this.dep[key] = Object.fromEntries(Object.entries(sum).map(([d, [a, b]]) => [d, a / b])));
  }
  scale(key) {
    // Pondération par la population, pour garder des nuances dans les villes.
    return (this.scales[key] ??= {
      dep: breaks(Object.values(this.departments(key))),
      com: breaks(this.#weighted(key).flatMap(([v, w]) => new Array(Math.ceil(w / 2000)).fill(v))),
    });
  }
  /** Commune où vit le Français médian, pour cet indicateur. */
  france(key) {
    if (key in this.fr) return this.fr[key];
    const l = this.#weighted(key)
      .flatMap(([v, w]) => new Array(Math.ceil(w / 1000)).fill(v))
      .sort((a, b) => a - b);
    return (this.fr[key] = quantile(l, 0.5));
  }
  profile(code) {
    const rows = Object.entries(PROFILE)
      .flatMap(([group, keys]) => keys.map((k) => [group, k]))
      .filter(([, k]) => this.has(k))
      .map(([group, k]) => {
        const t = THEMES[k] || EXTRA[k],
          v = this.value(k, code);
        return v === null
          ? null
          : {
              group,
              key: KEY.indexOf(k),
              label: t.label,
              value: k === 'tend' ? trendText(v) : t.f(v),
              france: t.solo ? '' : t.f(this.france(k)),
              note: t.note,
              src: t.src,
              year: this.years[k === 'rendement' ? 'loyA' : k],
            };
      })
      .filter(Boolean);
    const abc = this.value('abc', code);
    return {
      rows,
      page: !!this.value('page', code),
      wines: this.wine[code] || [],
      abc: ABC[abc],
      radon: this.value('radon', code),
      small: !!this.value('pvd', code),
      coast: !!this.value('cote', code),
    };
  }
}
/** Regroupe des lignes par rubrique, dans l'ordre : [[rubrique, lignes], …]. */
export const grouped = (rows) => [...new Set(rows.map((r) => r.group))].map((g) => [g, rows.filter((r) => r.group === g)]);
