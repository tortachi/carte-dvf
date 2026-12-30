// Rubrique « Propriétaire » de la fiche : l'État, une collectivité, un bailleur social, une société… Jamais le nom d'un particulier.
import { readPacked } from './core.js';
import { h } from './ui.js';

const GROUPS = {
  1: 'État',
  2: 'Région',
  3: 'Département',
  4: 'Commune',
  5: 'Bailleur social',
  6: 'Société d’économie mixte',
  7: 'Copropriété',
  8: 'Société détenue par ses occupants',
  9: 'Établissement public',
};
const FORMS = {
  BND: 'Plusieurs propriétaires, sans limites tracées entre eux',
  SCI: 'Société civile immobilière (SCI)',
  GFA: 'Groupement foncier agricole',
  GFR: 'Groupement foncier rural',
  GFO: 'Groupement forestier',
  EARL: 'Exploitation agricole',
  GAEC: 'Exploitation agricole',
  SCEA: 'Exploitation agricole',
  SC: 'Société civile',
  ASS: 'Association',
  AUPM: 'Groupement ou association',
  AFR: 'Association foncière',
  CCOM: 'Communauté de communes',
  SYCO: 'Syndicat de copropriété',
};
/** Genre de propriétaire, en mots simples. */
export const kindOf = ([group, , form]) =>
  GROUPS[group] ?? FORMS[form] ?? (/^(SA|SAS|SARL|SNC|SCA|SCS|SE)$/.test(form) ? 'Société' : 'Société ou organisme');

/** Propriétaires connus d'une parcelle, d'après le fichier de sa commune ; le même genre sans nom n'est dit qu'une fois. */
export function ownersOf([, owners, sections], id) {
  const plot = parseInt(id.slice(10), 10),
    found = (sections[id.slice(5, 10)] ?? []).filter(([, ...gaps]) => {
      let n = 0;
      return gaps.some((g) => (n += g) === plot);
    });
  const list = found.map(([rank]) => ({ kind: kindOf(owners[rank]), name: owners[rank][1] }));
  return list.filter((o, i) => list.findIndex((x) => x.kind === o.kind && x.name === o.name) === i);
}

const lower = (s) => (/^État/.test(s) ? s : s[0].toLowerCase() + s.slice(1));
const NOTE =
  'L’État ne publie jamais le nom d’un particulier. Pour un cas précis, la mairie ou le service du cadastre peut vous renseigner.';
export const ownership = async (at, id) => {
  const code = id.slice(0, 5),
    r = await fetch(`data/proprios/${code.slice(0, code.startsWith('97') ? 3 : 2)}/${code}.json.gz`, {
      signal: AbortSignal.timeout(15000),
    });
  if (r.status === 404) return ['non publié ici', h('p', {}, 'Les propriétaires de cette commune ne sont pas disponibles pour le moment.')];
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const file = await readPacked(r),
    list = ownersOf(file, id),
    date = h('p', { class: 'note' }, `Situation au 1er janvier ${file[0]} : une vente plus récente n’y figure pas.`);
  if (!list.length)
    return [
      'particulier ou copropriété',
      h(
        'p',
        {},
        'Aucune collectivité ni société n’est déclarée ici : c’est sans doute un particulier, une copropriété ou une société à une seule personne.',
      ),
      h('p', {}, NOTE),
      date,
    ];
  return [
    list.length > 1 ? `${list.length} propriétaires connus` : lower(list[0].kind),
    h(
      'ul',
      {},
      list.map((o) => h('li', {}, h('b', {}, o.kind), o.name && ` : ${o.name}`)),
    ),
    list.some((o) => !o.name) && h('p', {}, 'Le nom n’est pas repris quand il peut être celui d’une famille ou d’habitants.'),
    date,
  ].filter(Boolean);
};
