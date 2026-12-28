// Permis de construire autour d'une parcelle : registre Sitadel du ministère, interrogé en direct.
import { h, day, plural } from './ui.js';

const DIDO = 'https://data.statistiques.developpement-durable.gouv.fr/dido/api/v1/datafiles';
/** Les quatre listes du registre : suffixe des colonnes « numéro » et « état », et colonnes propres à chacune. */
const LISTS = {
  logement: { rid: '8b35affb-55fc-4c1f-915b-7750f974446a', key: 'DAU', more: ['NB_LGT_TOT_CREES', 'NATURE_PROJET_COMPLETEE'] },
  local: { rid: 'f8f0700f-806c-40a7-83b1-f21cf507e7c4', key: 'DAU', more: ['SURF_LOC_CREEE'] },
  terrain: { rid: '96883f50-538b-41f9-a059-c6eb97e6a23a', key: 'PA', more: [] },
  demolition: { rid: '1a9a2f0c-56fe-4e69-84a7-fbbda2121f02', key: 'PD', more: [] },
};
const PLOTS = [1, 2, 3],
  STATE = { 2: 'chantier non déclaré ouvert', 4: 'annulé', 5: 'chantier ouvert', 6: 'travaux terminés' };

/** Filtres du registre pour la section d'une parcelle. Paris, Lyon et Marseille y figurent en une seule commune. */
export function sectionQuery(id, key = 'DAU') {
  const com = id.slice(0, 5),
    city = { 751: '75056', 693: '69123', 132: '13055' }[/^(751|6938|132)/.test(com) ? com.slice(0, 3) : ''];
  const q = { COMM: `eq:${city ?? com}`, SEC_CADASTRE1: `eq:${id.slice(8, 10).replace(/^0/, '')}` };
  if (city === '13055') q.ADR_CODPOST_TER = `eq:130${com.slice(3)}`;
  else if (city) q[`NUM_${key}`] = `startsWith:0${com}`; // l'arrondissement ne figure que dans le numéro du permis
  return q;
}
/** Une même section existe plusieurs fois dans les communes fusionnées et à Marseille : la référence n'y suffit pas. */
export const ambiguous = (id) => id.slice(5, 8) !== '000';

/** « 5 RUE DE LA MERCI » → « 5 Rue de la Merci ». */
const streetName = (s) =>
  s.toLowerCase().replace(/(?<![\p{L}\d])(?!(?:de|du|des|la|le|les|et|d|l|bis|ter)(?!\p{L}))\p{L}/gu, (c) => c.toUpperCase());
/** Autorisations dédoublonnées, celles de la parcelle d'abord, puis les plus récentes. */
export function permits(rows, id) {
  const section = id.slice(8, 10).replace(/^0/, ''),
    number = +id.slice(10),
    seen = new Map();
  for (const { kind, key, r } of rows) {
    const no = r[`NUM_${key}`];
    if (seen.has(no)) continue;
    const here = PLOTS.some((i) => r[`SEC_CADASTRE${i}`]?.replace(/^0/, '') === section && parseInt(r[`NUM_CADASTRE${i}`], 10) === number);
    const street = streetName([r.ADR_NUM_TER, r.ADR_LIBVOIE_TER].filter(Boolean).join(' '));
    seen.set(no, {
      kind,
      here,
      date: r.DATE_REELLE_AUTORISATION || '',
      state: r[`ETAT_${key}`],
      homes: r.NB_LGT_TOT_CREES || 0,
      nature: r.NATURE_PROJET_COMPLETEE,
      area: r.SURF_LOC_CREEE || 0,
      street,
    });
  }
  return [...seen.values()].sort((a, b) => b.here - a.here || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}
export function permitText(p) {
  if (p.kind === 'terrain') return 'Permis d’aménager';
  if (p.kind === 'demolition') return 'Permis de démolir';
  if (p.kind === 'local') return p.area ? `Local professionnel, ${plural(p.area, 'm²', 'm²')} créés` : 'Travaux sur un local professionnel';
  const work = p.nature === 1 ? ', construction neuve' : p.nature ? ', dans un bâtiment existant' : '';
  return (p.homes ? plural(p.homes, 'logement') : 'Logement') + work;
}

/** Éditions à essayer : le registre paraît en fin de mois, et refuse les demandes jusque-là. */
export function editions(now = new Date()) {
  return [0, 1, 2, 3]
    .map((back) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1)).toISOString().slice(0, 7))
    .slice(now.getUTCDate() < 20 ? 1 : 0);
}
async function ask({ rid, key, more }, id, edition) {
  const columns = [
    `NUM_${key}`,
    `ETAT_${key}`,
    'DATE_REELLE_AUTORISATION',
    'ADR_NUM_TER',
    'ADR_LIBVOIE_TER',
    ...PLOTS.flatMap((i) => [`SEC_CADASTRE${i}`, `NUM_CADASTRE${i}`]),
    ...more,
  ];
  const r = await fetch(`${DIDO}/${rid}/json?${new URLSearchParams({ millesime: edition, columns, ...sectionQuery(id, key) })}`, {
    signal: AbortSignal.timeout(40000),
  });
  if (r.ok) return r.json();
  const { message = '' } = await r.json().catch(() => ({}));
  if (/est vide/.test(message)) return [];
  if (/disponible avant|n'existe pas/.test(message)) return null; // édition pas encore parue
  throw new Error(`HTTP ${r.status}`);
}
let edition = null; // dernière édition parue, connue après la première réponse
async function section(id) {
  for (const e of edition ? [edition] : editions()) {
    const lists = await Promise.all(
      Object.entries(LISTS).map(async ([kind, l]) => (await ask(l, id, e))?.map((r) => ({ kind, key: l.key, r }))),
    );
    if (lists.every(Boolean)) {
      edition = e;
      return lists.flat();
    }
  }
  throw new Error('aucune édition parue');
}

/** Bloc « Permis de construire » de la fiche d'une parcelle. */
export async function permitsAround(at, id) {
  const list = permits(await section(id), id),
    here = list.filter((p) => p.here).length,
    SHOWN = 6;
  if (!list.length) return ['aucun depuis 2013', h('p', {}, 'Aucune autorisation depuis 2013 dans cette section du cadastre.')];
  return [
    here ? `${here} sur cette parcelle` : 'aucun sur cette parcelle',
    h(
      'p',
      {},
      h(
        'b',
        {},
        here ? `${plural(here, 'autorisation')} sur cette parcelle depuis 2013.` : 'Aucune autorisation sur cette parcelle depuis 2013.',
      ),
      list.length > here && ` ${plural(list.length - here, 'autre')} dans la même section du cadastre.`,
    ),
    h(
      'ul',
      { class: 'mini' },
      list
        .slice(0, Math.max(SHOWN, here))
        .map((p) =>
          h(
            'li',
            {},
            h(
              'span',
              {},
              h(p.here ? 'b' : 'span', {}, `${permitText(p)}${p.here ? ', sur cette parcelle' : ''}`),
              h('small', {}, [p.street, p.date && `accordé le ${day(p.date)}`, STATE[p.state]].filter(Boolean).join(', ')),
            ),
          ),
        ),
    ),
    ambiguous(id) &&
      here > 0 &&
      h('p', { class: 'note' }, 'Dans cette commune, plusieurs secteurs portent la même section : vérifiez l’adresse.'),
    h(
      'p',
      { class: 'note' },
      'Projets créant des logements ou des locaux, lotissements et démolitions. Une extension ou une piscine n’y figure pas. L’avancement dépend des déclarations du titulaire.',
    ),
  ].filter(Boolean);
}
