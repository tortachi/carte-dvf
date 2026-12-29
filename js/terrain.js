// Rubriques de la fiche sur le terrain : urbanisme, inondation et pente, champs et friches.
import { distance, tilesIn } from './core.js';
import { GEO, json, tileLists, wfs, wfsBox } from './acces.js';
import { around, crops, LIEUX, slope, slopeText } from './autour.js';
import { far, h, plural } from './ui.js';
import * as points from './points.js';

const ZONES = {
  U: 'Zone urbaine, constructible sous conditions',
  AUc: 'Zone à urbaniser, ouverte à la construction',
  AUs: 'Zone à urbaniser plus tard, fermée pour l’instant',
  A: 'Zone agricole, constructions très limitées',
  N: 'Zone naturelle, constructions très limitées',
  Ah: 'Zone agricole avec habitat',
  Nh: 'Zone naturelle avec habitat',
};
const SUP = {
  ac1: 'Abords d’un monument historique : travaux soumis à l’avis des Bâtiments de France',
  ac2: 'Site naturel classé ou inscrit',
  ac3: 'Réserve naturelle',
  ac4: 'Site patrimonial remarquable : travaux soumis à autorisation',
  as1: 'Captage d’eau potable à protéger : certains travaux limités',
  el7: 'Limite fixée entre la rue et les terrains',
  el9: 'Passage des piétons le long du littoral',
  i1: 'Canalisation de matières dangereuses',
  i3: 'Canalisation de gaz',
  i4: 'Ligne électrique',
  pm1: 'Plan de prévention des risques naturels',
  pm2: 'Installation classée ou site pollué',
  pm3: 'Plan de prévention des risques technologiques',
  pt1: 'Centre radio voisin : appareils qui brouillent limités',
  pt2: 'Liaison radio voisine : hauteur des constructions limitée',
  t1: 'Proximité d’une voie ferrée',
  t4: 'Aéroport voisin : obstacles à signaler',
  t5: 'Aéroport voisin : hauteur des constructions limitée',
  t7: 'Circulation aérienne : très grandes hauteurs soumises à autorisation',
  a4: 'Bord de cours d’eau',
  a5: 'Canalisation publique d’eau',
  ar3: 'Zone militaire',
  int1: 'Voisinage d’un cimetière',
};

const SECTORS = {
  '01': 'Secteur ouvert à la construction',
  '02': 'Secteur réservé aux activités',
  '03': 'Secteur fermé à la construction, sauf exceptions',
};
const PROTECTED = 'Les règles y sont plus strictes qu’ailleurs, parfois jusqu’à l’intérieur des bâtiments.';
const ASK = 'Avant tout projet, voyez la mairie et l’architecte des Bâtiments de France.';
/**
 * Règles d'urbanisme d'un terrain : [résumé, phrases]. « zones » : plan local d'urbanisme ; « sectors » : carte communale ;
 * « rnu » : commune sans plan ; « old » : site patrimonial remarquable, dont le plan de sauvegarde n'est pas toujours publié.
 */
export function planOf({ zones, sectors = [], rnu = false, old = false }) {
  const kept = (z) => /^PSMV/.test(z.partition || '') || /psmv/i.test(z.libelle || '');
  const plan = zones.find(kept);
  if (plan) return ['plan de sauvegarde', [['Quartier historique couvert par un plan de sauvegarde.', `${PROTECTED} ${ASK}`, plan]]];
  if (zones.length)
    return [`zone ${zones[0].libelle}`, zones.map((z) => [`Zone ${z.libelle}.`, `${ZONES[z.typezone] || z.libelong || ''}.`, z])];
  const known = sectors.filter((s) => SECTORS[s.typesect]);
  if (known.length)
    return [
      `carte communale, ${{ '01': 'constructible', '02': 'activités', '03': 'non constructible' }[known[0].typesect]}`,
      known.slice(0, 1).map((s) => ['Carte communale.', `${SECTORS[s.typesect]}. La commune n’a pas de plan local d’urbanisme.`]),
    ];
  if (rnu)
    return [
      'règles nationales',
      [
        [
          'La commune n’a pas de plan d’urbanisme.',
          'Les règles nationales s’appliquent : en principe, on ne construit que dans les parties déjà bâties.',
        ],
      ],
    ];
  if (old)
    return [
      'quartier historique protégé',
      [
        [
          'Aucun plan d’urbanisme publié en ligne ici.',
          `Le quartier est protégé pour son patrimoine : un plan de sauvegarde peut s’y appliquer. ${ASK}`,
        ],
      ],
    ];
  return ['plan absent des données', [['Aucun plan d’urbanisme publié en ligne ici.', 'Renseignez-vous en mairie.']]];
}
export const urbanism = async (at, id, mark) => {
  const [zones, sups] = await Promise.all([wfs('wfs_du:zone_urba', 'the_geom', at, 3), wfs('wfs_sup:assiette_sup_s', 'the_geom', at)]);
  // Sans zonage : carte communale, ou commune sans plan ? Demandé seulement là ; un échec se dit, plutôt qu'un faux « aucun zonage ».
  const [sectors, towns] = zones.length
    ? [[], []]
    : await Promise.all([wfs('wfs_du:secteur_cc', 'the_geom', at, 3), wfs('wfs_du:municipality', 'the_geom', at, 3)]);
  const seen = new Map(sups.map((s) => [String(s.suptype).toLowerCase(), s]));
  mark(points.planning(zones.length ? zones.map((z) => z.typezone || '') : sectors.map((s) => `secteur ${s.typesect}`), seen));
  const labels = [...new Set([...seen.keys()].map((k) => SUP[k] || `Autre contrainte officielle (${k.toUpperCase()})`))],
    [short, lines] = planOf({ zones, sectors, rnu: towns.some((t) => t.is_rnu && !t.is_deleted), old: seen.has('ac4') });
  return [
    `${short}${labels.length && zones.length ? `, ${plural(labels.length, 'contrainte')}` : ''}`,
    lines.map(([title, text, z]) =>
      h(
        'p',
        {},
        h('b', {}, title),
        ` ${text} `,
        z && /^[\w.\- ]+\.pdf$/i.test(z.nomfic || '') && /^\w+$/.test(z.gpu_doc_id)
          ? h(
              'a',
              {
                href: `${GEO}/annexes/gpu/documents/${encodeURIComponent(z.partition)}/${z.gpu_doc_id}/${encodeURIComponent(z.nomfic)}`,
                target: '_blank',
                rel: 'noopener noreferrer',
              },
              'Lire le règlement (PDF)',
            )
          : '',
      ),
    ),
    labels.length
      ? h(
          'ul',
          {},
          labels.map((l) => h('li', {}, l)),
        )
      : h('p', { class: 'sub' }, 'Aucune contrainte officielle publiée en ligne pour cette parcelle.'),
  ];
};

/** Zones d'inondation potentielles de Vigicrues : par station, la hauteur d'eau qui atteint le terrain. */
export function floodLevels(zones) {
  const low = new Map();
  for (const z of zones)
    if (z.hauteurstation > 0) {
      const k = z.lbstationhydro || 'la plus proche',
        v = z.hauteurstation / 1000;
      if (!low.has(k) || v < low.get(k)) low.set(k, v);
    }
  return [...low];
}

export const risks = async (at, id, mark) => {
  const four = around(at),
    rgealti = (l) =>
      json(
        `${GEO}/altimetrie/1.0/calcul/alti/rest/elevation.json?lon=${l.map((p) => p[0].toFixed(6)).join('|')}&lat=${l.map((p) => p[1].toFixed(6)).join('|')}&resource=ign_rge_alti_wld&zonly=true`,
      ).catch(() => null);
  const [flood, alt, sup] = await Promise.all([
    wfs('VIGINOND-DIFFUSION:zip', 'the_geom', at, 50, 'lbstationhydro,hauteurstation')
      .then(floodLevels)
      .catch(() => null),
    rgealti([at, ...four]),
    wfs('wfs_sup:assiette_sup_s', 'the_geom', at),
  ]);
  const z = alt?.elevations?.[0],
    tilt = alt?.elevations?.length === 5 ? slope(alt.elevations.slice(1)) : null,
    pm = new Set(sup.map((s) => String(s.suptype).toLowerCase()).filter((s) => /^pm[13]$/.test(s)));
  mark(points.water(flood?.length > 0, pm.size > 0), flood !== null);
  return [
    flood?.length
      ? 'zone inondable'
      : pm.size
        ? 'plan de prévention'
        : flood
          ? 'rien de cartographié ici'
          : 'cartes en partie indisponibles',
    z > -1000 &&
      h(
        'p',
        {},
        `Altitude du terrain : ${z.toFixed(0)} m.`,
        tilt !== null && ` ${slopeText(tilt)}, environ ${Math.round(tilt)}\u00a0% au milieu de la parcelle.`,
      ),
    flood === null
      ? h('p', {}, 'Les cartes d’inondation ne répondent pas.')
      : flood.length
        ? h(
            'p',
            {},
            h('b', {}, 'Zone inondable. '),
            `Selon les cartes de l’État, l’eau peut atteindre ce terrain quand le cours d’eau monte à ${flood.map(([st, v]) => `${v.toFixed(1).replace('.', ',')}\u00a0m à la station de mesure ${st}`).join(', ou à ')}.`,
          )
        : h('p', {}, 'Hors des zones d’inondation cartographiées par Vigicrues, qui ne couvrent qu’une partie des cours d’eau.'),
    h(
      'p',
      {},
      pm.size
        ? `Terrain couvert par un ${[...pm].map((s) => SUP[s].toLowerCase()).join(' et un ')}.`
        : 'Aucun plan de prévention des risques publié en ligne pour ce terrain. Cela ne prouve pas l’absence de risque.',
    ),
  ].filter(Boolean);
};

export const land = async (at, id, mark) => {
  const [x, y] = at,
    box = (d) => [x - d * 1.4, y - d, x + d * 1.4, y + d],
    ko = () => null;
  const [fields, wine, sites] = await Promise.all([
    wfsBox('RPG.LATEST:parcelles_graphiques', box(0.0014), '', 'geom', undefined, 'geom,code_group,surf_parc').catch(ko),
    wfs('AOC-VITICOLES:aire_parcellaire', 'geom', at).catch(ko),
    tileLists('lieux', tilesIn(box(0.01)))
      .then((l) => l.flat())
      .catch(ko),
  ]);
  const list = fields && crops(fields.map((f) => f.properties)),
    wasted = sites
      ?.filter((s) => s[0] === 'friche')
      .map((s) => [...s, distance(...at, s[1], s[2])])
      .filter((s) => s[5] <= 1000)
      .sort((a, b) => a[5] - b[5]);
  if (!list && !wasted) throw new Error('aucune réponse');
  mark(points.fields(list?.length > 0, wasted?.[0]?.[5]), !!list && !!wasted);
  const names = [...new Set((wine || []).map((p) => p.denom).filter(Boolean))];
  return [
    list?.length ? 'champs à moins de 150 m' : wasted?.length ? `${plural(wasted.length, 'friche')} à moins de 1 km` : 'aucun champ voisin',
    list &&
      h(
        'p',
        {},
        list.length
          ? h('b', {}, `Cultures à moins de 150 m environ : ${list.join(', ')}.`)
          : 'Aucun champ déclaré à moins de 150 m environ.',
        list.length ? ' Des traitements peuvent y être pratiqués.' : '',
      ),
    names.length > 0 &&
      h(
        'p',
        {},
        h('b', {}, 'Terrain classé en vignoble d’appellation : '),
        `${names.slice(0, 4).join(', ')}${names.length > 4 ? '…' : ''}.`,
      ),
    wasted &&
      (wasted.length
        ? h(
            'div',
            {},
            h('p', {}, `${plural(wasted.length, 'friche')} à moins de 1 km, où un projet peut voir le jour :`),
            h(
              'ul',
              { class: 'mini' },
              wasted
                .slice(0, 4)
                .map((s) =>
                  h(
                    'li',
                    {},
                    h('i', { class: 'letter', style: `background:${LIEUX.friche.color};color:#fff` }, 'F'),
                    h('span', {}, s[3], h('small', {}, `${far(s[5])}, ${s[4]}`)),
                  ),
                ),
            ),
          )
        : h('p', {}, 'Aucune friche recensée à moins de 1 km.')),
    h('p', { class: 'note' }, 'L’inventaire des friches est complété par les collectivités : il n’est pas complet partout.'),
  ].filter(Boolean);
};
