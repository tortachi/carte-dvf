// Registre Sitadel des permis de construire : adresses et listes, communes au site et à la copie locale.
export const DIDO = 'https://data.statistiques.developpement-durable.gouv.fr/dido/api/v1/datafiles';
/** Les quatre listes du registre : suffixe des colonnes « numéro » et « état », et colonnes propres à chacune. */
export const LISTS = {
  logement: { rid: '8b35affb-55fc-4c1f-915b-7750f974446a', key: 'DAU', more: ['NB_LGT_TOT_CREES', 'NATURE_PROJET_COMPLETEE'] },
  local: { rid: 'f8f0700f-806c-40a7-83b1-f21cf507e7c4', key: 'DAU', more: ['SURF_LOC_CREEE'] },
  terrain: { rid: '96883f50-538b-41f9-a059-c6eb97e6a23a', key: 'PA', more: [] },
  demolition: { rid: '1a9a2f0c-56fe-4e69-84a7-fbbda2121f02', key: 'PD', more: [] },
};
export const PLOTS = [1, 2, 3];
/** Colonnes demandées : jamais le nom du demandeur, que le registre contient aussi. */
export const columns = ({ key, more }) => [
  `NUM_${key}`,
  `ETAT_${key}`,
  'DATE_REELLE_AUTORISATION',
  'ADR_NUM_TER',
  'ADR_LIBVOIE_TER',
  ...PLOTS.flatMap((i) => [`SEC_CADASTRE${i}`, `NUM_CADASTRE${i}`]),
  ...more,
];
/** Éditions à essayer : le registre paraît en fin de mois, et refuse les demandes jusque-là. */
export function editions(now = new Date()) {
  return [0, 1, 2, 3]
    .map((back) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1)).toISOString().slice(0, 7))
    .slice(now.getUTCDate() < 20 ? 1 : 0);
}
/** Section du cadastre écrite comme dans le registre : « 0D » → « D ». */
export const sectionOf = (s) => (s || '').replace(/^0/, '');
/** Commune du cadastre d'une ligne : le registre réunit les arrondissements de Paris, Lyon et Marseille. */
export function communeOf(comm, no, postcode) {
  if (comm === '75056' || comm === '69123') return no.slice(1, 6);
  if (comm === '13055') return /^130\d\d$/.test(postcode) ? `132${postcode.slice(3)}` : comm;
  return comm;
}
