// Rubriques de la fiche sur le logement et ses voisins : bâtiment, énergie, niveau de vie, réseau mobile.
import { distance, inPolygon, tilesIn } from './core.js';
import { coproText, coproTiles, DPE, latlon, managerText, ratings, tileLists, wfs, wfsBox } from './acces.js';
import { antennas, building, coownerships } from './immeuble.js';
import { day, eur, far, h, m2, n0, plural } from './ui.js';
import { uncovered } from './couverture.js';
import * as points from './points.js';

export const estate = async (at, id, mark) => {
  const [x, y] = at,
    box = (d) => [x - d * 1.4, y - d, x + d * 1.4, y + d];
  const [b, co] = await Promise.all([
    wfsBox(
      'BDTOPO_V3:batiment',
      box(0.0002),
      '',
      'geometrie',
      undefined,
      'geometrie,date_d_apparition,nombre_de_logements,nombre_d_etages,materiaux_des_murs,hauteur',
    ).then((f) => building(f, at)),
    coproTiles(box(0.0002))
      .then((l) => coownerships(l, id, at))
      .catch(() => null),
  ]);
  mark(points.building(b?.d === 0 && parseInt(b.year, 10), co?.list.length > 0), co !== null);
  const rows =
    b &&
    [
      ['Année de construction', b.year],
      ['Logements', b.homes && n0(b.homes)],
      ['Étages, rez-de-chaussée compris', b.floors],
      ['Hauteur', b.height && `${n0(b.height)} m`],
      ['Murs', b.walls.join(' et ')],
    ].filter(([, v]) => v);
  return [
    [b?.year && `vers ${b.year}`, co?.list.length > 0 && 'copropriété'].filter(Boolean).join(', ') ||
      (rows?.length ? 'logements' : 'non décrit'),
    rows?.length
      ? h(
          'table',
          {},
          h(
            'tbody',
            {},
            rows.map(([k, v]) => h('tr', {}, h('td', {}, k), h('td', {}, String(v)))),
          ),
        )
      : h('p', {}, 'Aucun logement décrit sur ce terrain.'),
    b && b.d > 0 && h('p', { class: 'note' }, 'Bâtiment le plus proche du point.'),
    co === null
      ? h('p', {}, 'Le registre des copropriétés ne répond pas.')
      : co.list.length
        ? h(
            'ul',
            { class: 'mini' },
            co.list
              .slice(0, 5)
              .map((c) =>
                h(
                  'li',
                  {},
                  h('i', { class: 'letter', style: 'background:#6b4a1f;color:#fff' }, 'C'),
                  h('span', {}, `Copropriété, ${c[2] || 'adresse non précisée'}`, h('small', {}, `${coproText(c)}. ${managerText(c)}`)),
                ),
              ),
          )
        : h('p', {}, 'Aucune copropriété trouvée ici dans le registre national.'),
    co?.list.length > 0 && !co.exact && h('p', { class: 'note' }, 'Rapprochée par la distance : le registre n’indique pas la parcelle.'),
    h('p', { class: 'note' }, 'L’année vient des fichiers fonciers ; elle est approximative pour les immeubles anciens.'),
  ].filter(Boolean);
};

export const energy = async (at, id, mark) => {
  const { results, total } = await ratings(`geo_distance=${at[0]},${at[1]},300`, { autour: `${at[0]},${at[1]},300` }, 500);
  const all = results.filter((r) => DPE[r.etiquette_dpe] && r._geopoint).map((r) => ({ ...r, d: distance(...at, ...latlon(r._geopoint)) }));
  const limit = uncovered('dpe', id);
  if (!all.length && limit) return ['non publié ici', h('p', {}, limit)];
  if (!all.length) return ['aucun diagnostic voisin', h('p', {}, 'Aucun diagnostic publié à moins de 300 m.')];
  const count = Object.keys(DPE).map((k) => [k, all.filter((r) => r.etiquette_dpe === k).length]);
  const fg = (count[5][1] + count[6][1]) / all.length;
  mark(points.energy(fg, all.length));
  return [
    `${Math.round(fg * 100)} % de passoires alentour`,
    h(
      'p',
      {},
      `${total > all.length ? `Les ${n0(all.length)} diagnostics les plus récents` : plural(all.length, 'diagnostic')} à moins de 300 m, dont ${Math.round(fg * 100)} % de passoires énergétiques, classées F ou G.`,
    ),
    h(
      'div',
      { class: 'dpebar', role: 'img', 'aria-label': count.map(([k, n]) => `${k} : ${n}`).join(', ') },
      count
        .filter(([, n]) => n)
        .map(([k, n]) =>
          h(
            'i',
            { style: `flex:${n};background:${DPE[k]};color:${'ABFG'.includes(k) ? '#fff' : '#1b2340'}`, title: `${k} : ${n}` },
            n / all.length > 0.06 ? k : '',
          ),
        ),
    ),
    h(
      'ul',
      { class: 'mini' },
      [
        ...new Map(
          all
            .slice()
            .reverse()
            .map((r) => [`${r.adresse_ban}|${r.surface_habitable_logement}`, r]),
        ).values(),
      ]
        .sort((a, b) => a.d - b.d)
        .slice(0, 4)
        .map((r) =>
          h(
            'li',
            {},
            h(
              'i',
              {
                class: 'letter',
                style: `background:${DPE[r.etiquette_dpe]};color:${'ABFG'.includes(r.etiquette_dpe) ? '#fff' : '#1b2340'}`,
              },
              r.etiquette_dpe,
            ),
            h(
              'span',
              {},
              `${r.adresse_ban || 'Adresse non précisée'}, ${[r.type_batiment, r.surface_habitable_logement ? m2(r.surface_habitable_logement) : ''].filter(Boolean).join(' de ')}`,
              h(
                'small',
                {},
                `${n0(r.d)} m, ${day(r.date_etablissement_dpe)}${r.cout_total_5_usages ? `, environ ${eur(r.cout_total_5_usages)} par an` : ''}`,
              ),
            ),
          ),
        ),
    ),
  ];
};

async function priority(at) {
  const [zones] = await tileLists('qpv', tilesIn([...at, ...at]));
  const inside = (rings) => inPolygon(at[0], at[1], rings[0]) && !rings.slice(1).some((r) => inPolygon(at[0], at[1], r));
  return zones.find(({ geometry: g }) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).some(inside))?.properties.nom ?? null;
}

export const area = async (at, id) => {
  const [[c], q] = await Promise.all([wfs('INSEE.FILOSOFI.INDICATORS:carreaux_200m', 'geom', at, 1), priority(at).catch(() => null)]);
  const qpv = q && h('p', {}, h('b', {}, `Quartier prioritaire : ${q}.`), ' Des aides et une TVA réduite peuvent s’y appliquer.');
  const limit = uncovered('revenus', id);
  if (!c && limit) return [q ? 'quartier prioritaire' : 'non publié ici', qpv || '', h('p', {}, limit)];
  if (!c)
    return [
      q ? 'quartier prioritaire' : 'inhabité',
      qpv || '',
      h('p', {}, 'Aucun habitant recensé dans un carré de 200 m de côté autour de ce terrain.'),
    ];
  const rows = [
    ['Niveau de vie moyen', `${eur(c.ind_snv_div_ind)} par an`],
    ['Ménages propriétaires', c.men_prop_div_men],
    ['Logements sociaux', c.part_log_soc_div_men],
    ['Ménages pauvres', c.men_pauv_div_men],
    ['65 ans et plus', c.part_ind_65p_div_ind],
    ['Logements d’avant 1945', c.part_log_av45_div_men],
  ];
  return [
    q ? 'quartier prioritaire' : `${eur(c.ind_snv_div_ind)} par an et par personne`,
    qpv || '',
    h(
      'table',
      {},
      h(
        'tbody',
        {},
        rows.map(([a, b]) => h('tr', {}, h('td', {}, a), h('td', {}, typeof b === 'number' ? `${Math.round(b)} %` : b))),
      ),
    ),
    h(
      'p',
      { class: 'note' },
      `Chiffres d’un carré de 200 m de côté, où vivent environ ${plural(Math.round(c.ind), 'habitant')}.${+c.i_car_est ? ' Trop peu peuplé : valeurs estimées par l’INSEE.' : ''}`,
    ),
  ];
};

export const phones = async (at) => {
  const list = antennas((await tileLists('mobile', tilesIn([at[0] - 0.2, at[1] - 0.14, at[0] + 0.2, at[1] + 0.14]))).flat(), at);
  if (!list.length) return ['aucune antenne proche', h('p', {}, 'Aucune antenne à moins de 15 km.')];
  const g5 = Math.min(...list.map((a) => a[2]));
  return [
    g5 < Infinity ? `5G à ${far(g5)}` : `4G à ${far(list[0][1])}`,
    h(
      'table',
      {},
      h(
        'tbody',
        {},
        list.map(([op, g4, g5]) =>
          h(
            'tr',
            {},
            h('td', {}, op),
            h('td', {}, g5 === g4 ? `5G à ${far(g5)}` : `4G à ${far(g4)}${g5 < Infinity ? `, 5G à ${far(g5)}` : ''}`),
          ),
        ),
      ),
    ),
    h(
      'p',
      { class: 'note' },
      'Antenne la plus proche de chaque opérateur, à vol d’oiseau. Le relief et les murs comptent aussi : la qualité réelle peut différer.',
    ),
  ];
};
